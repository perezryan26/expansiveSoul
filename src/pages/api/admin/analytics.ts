import type { APIRoute } from 'astro';
import { adminDb } from '../../../server/admin';
import { json } from '../../../server/guard';
import { analyticsReport } from '../../../server/report';

const DAY = 86_400_000;
const day = (s: string | null) =>
  s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(`${s}T00:00:00Z`) : NaN;

/** ?from=YYYY-MM-DD&to=YYYY-MM-DD, both inclusive UTC days, at most a year. */
export const GET: APIRoute = async ({ url }) => {
  const from = day(url.searchParams.get('from'));
  const to = day(url.searchParams.get('to')) + DAY;
  if (!(from < to) || to - from > 366 * DAY) return json({ ok: false, error: 'bad_range' }, 400);
  return json({ ok: true, report: await analyticsReport(adminDb(), from, to) });
};
