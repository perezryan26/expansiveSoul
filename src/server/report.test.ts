import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { getDb } from '../db';
import {
  analyticsEvents,
  lessonProgress,
  lessons,
  orders,
  sessionRequests,
  user,
} from '../db/schema';
import { analyticsReport } from './report';

const db = getDb(env.DB);
const DAY = 86_400_000;
const day0 = Date.UTC(2026, 10, 1);
const at = (d: number, h = 12) => new Date(day0 + d * DAY + h * 3_600_000);
const ev = (sessionId: string, type: string, d = 0, extra: object = {}) => ({
  sessionId,
  type,
  path: '/',
  device: 'desktop' as const,
  createdAt: at(d),
  ...extra,
});

describe('analyticsReport', () => {
  it('matches the raw rows: sessions, funnel, store, course, daily series', async () => {
    await db.insert(analyticsEvents).values([
      ev('s1', 'page_view'),
      ev('s1', 'breath_start'),
      ev('s1', 'session_form_start'),
      ev('s1', 'session_request_submit'),
      ev('s2', 'page_view'),
      ev('s2', 'shop_view', 1, { path: '/shop' }),
      ev('s2', 'add_to_cart', 1, { path: '/shop' }),
      ev('s2', 'add_to_cart', 1, { path: '/shop' }),
      ev('s3', 'shop_view', 1, { path: '/shop' }),
      ev('s3', 'lesson_start', 1, { meta: { lesson: 'lesson-1' } }),
      ev('s3', 'lesson_complete', 1, { meta: { lesson: 'lesson-1' } }),
      ev('s4', 'page_view', 9), // outside the range
    ]);
    await db.insert(sessionRequests).values({
      name: 'A',
      email: 'a@b.c',
      phone: '5555555',
      message: 'hi',
      createdAt: at(0),
    });
    const base = { email: 'x@y.z', subtotalCents: 0, shippingCents: 0, taxCents: 0 };
    await db.insert(orders).values([
      {
        ...base,
        stripeSessionId: 'cs1',
        discountCents: 300,
        totalCents: 3000,
        status: 'paid',
        createdAt: at(1),
      },
      {
        ...base,
        stripeSessionId: 'cs2',
        discountCents: 0,
        totalCents: 5000,
        status: 'fulfilled',
        createdAt: at(1),
      },
      {
        ...base,
        stripeSessionId: 'cs3',
        discountCents: 0,
        totalCents: 9999,
        status: 'refunded',
        createdAt: at(1),
      },
    ]);
    const t = new Date();
    await db
      .insert(user)
      .values({ id: 'u1', name: '', email: 'u@x.y', createdAt: t, updatedAt: t });
    await db.insert(lessons).values({
      id: 'lesson-2',
      slug: 'b',
      title: 'B',
      sortOrder: 1,
      durationMin: 1,
      isPreview: false,
    });
    await db
      .insert(lessonProgress)
      .values({ userId: 'u1', lessonId: 'lesson-2', lastBlock: 'l2-breath', updatedAt: at(1) });

    const r = await analyticsReport(db, day0, day0 + 3 * DAY);
    expect(r.funnel).toEqual({
      sessions: 3,
      requests: 1,
      conversion: 1 / 3,
      newsletter: 0,
      eventClicks: 0,
      breathRate: 1 / 2, // s1 of the two landing sessions
      formStarts: 1,
      formSubmits: 1,
    });
    expect(r.store.steps.map((s) => s.sessions)).toEqual([2, 0, 1, 0, 0]);
    expect(r.store).toMatchObject({
      orders: 2,
      revenueCents: 8000,
      aovCents: 4000,
      memberOrders: 1,
    });
    expect(r.course.lessons[0]).toMatchObject({ starts: 1, completes: 1, dropOff: null });
    expect(r.course.lessons[1]).toMatchObject({ starts: 0, dropOff: 'l2-breath' });
    expect(r.daily.days).toHaveLength(3);
    expect(r.daily.sessions).toEqual([2, 2, 0]);
    expect(r.daily.requests).toEqual([1, 0, 0]);
    expect(r.daily.orders).toEqual([0, 2, 0]);
  });
});
