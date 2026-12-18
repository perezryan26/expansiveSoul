// First-party analytics (SPEC §10): no cookies, no third parties.
import type { Db } from '../db';
import { analyticsEvents } from '../db/schema';
import type { AnalyticsEventType, Attribution } from '../lib/schemas';
import { errorFields, log } from './log';

const BOT_UA =
  /bot|crawl|spider|slurp|archiver|headless|lighthouse|pagespeed|puppeteer|playwright|phantom|selenium|webdriver|python-|curl\/|wget|httpclient|okhttp|go-http|java\/|axios|node-fetch|facebookexternalhit|embedly|preview|monitor|uptime/i;

/** Obvious bots and headless browsers; keeps funnel numbers honest. */
export const isBot = (ua: string | null) => !ua || BOT_UA.test(ua);

/** Admin traffic carries the Cloudflare Access cookie; don't log it. */
export const isAdminTraffic = (req: Request) =>
  /(?:^|;\s*)CF_Authorization=/.test(req.headers.get('cookie') ?? '');

export function deviceOf(ua: string | null): 'mobile' | 'tablet' | 'desktop' {
  if (!ua) return 'desktop';
  if (/iPad|Tablet|PlayBook|Silk|Android(?!.*Mobile)/i.test(ua)) return 'tablet';
  if (/Mobi|iPhone|iPod|Android/i.test(ua)) return 'mobile';
  return 'desktop';
}

export const shouldRecord = (req: Request) =>
  !isBot(req.headers.get('user-agent')) && !isAdminTraffic(req);

interface EventInput extends Attribution {
  type: AnalyticsEventType;
  path: string;
  meta?: Record<string, string | number | boolean>;
}

/** Insert one event if the request is from a real visitor. Never throws. */
export async function recordEvent(db: Db, req: Request, e: EventInput) {
  if (!shouldRecord(req)) return;
  try {
    await db.insert(analyticsEvents).values({
      sessionId: e.sessionId ?? 'unknown',
      type: e.type,
      path: e.path,
      meta: e.meta ?? null,
      referrer: e.referrer ?? null,
      utmSource: e.utmSource ?? null,
      utmMedium: e.utmMedium ?? null,
      utmCampaign: e.utmCampaign ?? null,
      device: deviceOf(req.headers.get('user-agent')),
    });
  } catch (err) {
    log('error', 'analytics.insert_failed', { type: e.type, ...errorFields(err) });
  }
}
