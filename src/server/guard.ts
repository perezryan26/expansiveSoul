// Public form protection (SPEC §6): honeypot, Turnstile, per-IP rate limit.
import { env, waitUntil } from 'cloudflare:workers';
import { sql } from 'drizzle-orm';
import type { Db } from '../db';
import { rateLimits } from '../db/schema';
import { errorFields, log } from './log';

const HOUR = 3_600_000;

export const json = (body: unknown, status = 200) => Response.json(body, { status });

/** Honeypot hit: pretend success, store nothing. */
export const fakeOk = () => json({ ok: true });

export async function verifyTurnstile(token: string | undefined, route: string): Promise<boolean> {
  if (!token) return false;
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token }),
    });
    const data = (await res.json()) as { success: boolean; 'error-codes'?: string[] };
    if (!data.success) log('info', 'turnstile.rejected', { route, codes: data['error-codes'] });
    return data.success;
  } catch (e) {
    log('error', 'turnstile.error', { route, ...errorFields(e) });
    return false;
  }
}

export async function sha256Hex(input: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Salted hash of ip + route + hour bucket. The raw IP is never stored. */
export const rateLimitKey = (ip: string, route: string, now = Date.now()) =>
  sha256Hex(`${env.IP_HASH_SALT}|${ip}|${route}|${Math.floor(now / HOUR)}`);

/**
 * Count this request against the hourly budget of `who` (an IP or an email, only ever stored
 * hashed) for `route`: RATE_LIMIT_PER_HOUR × `times`.
 * One atomic upsert in D1 (not KV: its free tier caps daily writes).
 * Returns true when the caller is over the limit.
 */
export async function isRateLimited(
  db: Db,
  who: string,
  route: string,
  times = 1,
  now = Date.now(),
) {
  const limit = (Number(env.RATE_LIMIT_PER_HOUR) || 5) * times;
  const key = await rateLimitKey(who, route, now);
  const expiresAt = new Date((Math.floor(now / HOUR) + 1) * HOUR);
  const [row] = await db
    .insert(rateLimits)
    .values({ key, count: 1, expiresAt })
    .onConflictDoUpdate({ target: rateLimits.key, set: { count: sql`${rateLimits.count} + 1` } })
    .returning({ count: rateLimits.count });
  // Sweep expired buckets off the request path.
  waitUntil(
    db
      .delete(rateLimits)
      .where(sql`${rateLimits.expiresAt} < ${now}`)
      .run()
      .catch((e) => log('warn', 'rate_limit.sweep_failed', errorFields(e))),
  );
  return (row?.count ?? 1) > limit;
}

export const clientIp = (req: Request) => req.headers.get('cf-connecting-ip') ?? '0.0.0.0';
