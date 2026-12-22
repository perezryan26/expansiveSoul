import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { getDb } from '../db';
import { rateLimits } from '../db/schema';
import { isRateLimited, rateLimitKey } from './guard';

const HOUR = 3_600_000;
const t0 = Date.UTC(2026, 0, 1, 10, 15);

describe('rate limiter', () => {
  it('allows 5 per IP per route per hour, then limits', async () => {
    const db = getDb(env.DB);
    const results = [];
    for (let i = 0; i < 6; i++)
      results.push(await isRateLimited(db, '203.0.113.7', 'newsletter', 1, t0));
    expect(results).toEqual([false, false, false, false, false, true]);
  });

  it('counts routes and IPs separately', async () => {
    const db = getDb(env.DB);
    for (let i = 0; i < 5; i++) await isRateLimited(db, '203.0.113.7', 'newsletter', 1, t0);
    expect(await isRateLimited(db, '203.0.113.7', 'session-request', 1, t0)).toBe(false);
    expect(await isRateLimited(db, '198.51.100.9', 'newsletter', 1, t0)).toBe(false);
  });

  it('resets in the next hour bucket', async () => {
    const db = getDb(env.DB);
    for (let i = 0; i < 6; i++) await isRateLimited(db, '203.0.113.7', 'newsletter', 1, t0);
    expect(await isRateLimited(db, '203.0.113.7', 'newsletter', 1, t0 + HOUR)).toBe(false);
  });

  it('never stores the raw IP', async () => {
    const db = getDb(env.DB);
    await isRateLimited(db, '203.0.113.7', 'newsletter', 1, t0);
    const rows = await db.select().from(rateLimits);
    expect(rows).toHaveLength(1);
    expect(rows[0].key).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(rows)).not.toContain('203.0.113.7');
    expect(rows[0].key).toBe(await rateLimitKey('203.0.113.7', 'newsletter', t0));
  });
});
