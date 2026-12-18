// Admin analytics (SPEC §9.2, §10): aggregated in SQL; the client only draws.
// ponytail: days are UTC days; switch to the business timezone if reports need local days.
import { sql } from 'drizzle-orm';
import type { Db } from '../db';
import { LESSONS } from '../content/course/lessons';

const DAY = 86_400_000;

export const STORE_STEPS = [
  'shop_view',
  'product_quickview',
  'add_to_cart',
  'checkout_start',
  'purchase',
] as const;
export const COURSE_STEPS = [
  'course_preview_view',
  'course_checkout_start',
  'course_purchase',
] as const;

export async function analyticsReport(db: Db, from: number, to: number) {
  const inRange = (col: string) =>
    sql.raw(`${col} >= ${Math.floor(from)} AND ${col} < ${Math.floor(to)}`);

  const [
    types,
    [totals],
    [requests],
    [orders],
    [course],
    lessonRows,
    dropRows,
    daily,
    dailyRequests,
    dailyOrders,
  ] = await Promise.all([
    db.all<{ type: string; n: number; s: number }>(
      sql`SELECT type, count(*) n, count(DISTINCT session_id) s FROM analytics_events WHERE ${inRange('created_at')} GROUP BY type`,
    ),
    db.all<{ sessions: number; landing: number }>(
      sql`SELECT count(DISTINCT session_id) sessions,
                   count(DISTINCT CASE WHEN type = 'page_view' AND path = '/' THEN session_id END) landing
            FROM analytics_events WHERE ${inRange('created_at')}`,
    ),
    db.all<{ n: number }>(
      sql`SELECT count(*) n FROM session_requests WHERE ${inRange('created_at')}`,
    ),
    db.all<{ n: number; revenue: number; members: number }>(
      sql`SELECT count(*) n, coalesce(sum(total_cents), 0) revenue, coalesce(sum(discount_cents > 0), 0) members
            FROM orders WHERE status != 'refunded' AND ${inRange('created_at')}`,
    ),
    db.all<{ n: number }>(
      sql`SELECT count(*) n FROM entitlements WHERE source = 'stripe' AND revoked_at IS NULL AND ${inRange('granted_at')}`,
    ),
    db.all<{ lesson: string; type: string; s: number }>(
      sql`SELECT json_extract(meta, '$.lesson') lesson, type, count(DISTINCT session_id) s FROM analytics_events
            WHERE type IN ('lesson_start', 'lesson_complete') AND ${inRange('created_at')} GROUP BY 1, 2`,
    ),
    // Where unfinished learners stopped: the most common last block per lesson.
    db.all<{ lesson: string; block: string; n: number }>(
      sql`SELECT lesson_id lesson, last_block block, count(*) n FROM lesson_progress
            WHERE completed_at IS NULL AND last_block IS NOT NULL AND ${inRange('updated_at')}
            GROUP BY 1, 2 ORDER BY n DESC`,
    ),
    db.all<{ d: number; n: number }>(
      sql`SELECT CAST(created_at / 86400000 AS INTEGER) d, count(DISTINCT session_id) n FROM analytics_events WHERE ${inRange('created_at')} GROUP BY d`,
    ),
    db.all<{ d: number; n: number }>(
      sql`SELECT CAST(created_at / 86400000 AS INTEGER) d, count(*) n FROM session_requests WHERE ${inRange('created_at')} GROUP BY d`,
    ),
    db.all<{ d: number; n: number }>(
      sql`SELECT CAST(created_at / 86400000 AS INTEGER) d, count(*) n FROM orders WHERE status != 'refunded' AND ${inRange('created_at')} GROUP BY d`,
    ),
  ]);

  const sessionsOf = (t: string) => types.find((r) => r.type === t)?.s ?? 0;
  const countOf = (t: string) => types.find((r) => r.type === t)?.n ?? 0;
  const sessions = totals?.sessions ?? 0;
  const rate = (a: number, b: number) => (b ? a / b : 0);
  const days: number[] = [];
  for (let d = Math.floor(from / DAY); d * DAY < to; d++) days.push(d);
  const series = (rows: { d: number; n: number }[]) =>
    days.map((d) => rows.find((r) => r.d === d)?.n ?? 0);

  return {
    funnel: {
      sessions,
      requests: requests?.n ?? 0,
      conversion: rate(requests?.n ?? 0, sessions),
      newsletter: countOf('newsletter_submit'),
      eventClicks: countOf('event_link_click'),
      breathRate: rate(sessionsOf('breath_start'), totals?.landing ?? 0),
      formStarts: sessionsOf('session_form_start'),
      formSubmits: sessionsOf('session_request_submit'),
    },
    store: {
      steps: STORE_STEPS.map((t) => ({ type: t, sessions: sessionsOf(t) })),
      orders: orders?.n ?? 0,
      revenueCents: orders?.revenue ?? 0,
      aovCents: Math.round(rate(orders?.revenue ?? 0, orders?.n ?? 0)),
      memberOrders: orders?.members ?? 0,
    },
    course: {
      steps: COURSE_STEPS.map((t) => ({ type: t, sessions: sessionsOf(t) })),
      purchases: course?.n ?? 0,
      breathCompletions: countOf('breath_exercise_complete'),
      lessons: LESSONS.map((l) => ({
        id: l.id,
        title: l.title,
        starts: lessonRows.find((r) => r.lesson === l.id && r.type === 'lesson_start')?.s ?? 0,
        completes:
          lessonRows.find((r) => r.lesson === l.id && r.type === 'lesson_complete')?.s ?? 0,
        dropOff: dropRows.find((r) => r.lesson === l.id)?.block ?? null,
      })),
    },
    daily: {
      /** UTC midnight, unix seconds (uPlot's x unit). */
      days: days.map((d) => (d * DAY) / 1000),
      sessions: series(daily),
      requests: series(dailyRequests),
      orders: series(dailyOrders),
    },
  };
}

export type AnalyticsReport = Awaited<ReturnType<typeof analyticsReport>>;
