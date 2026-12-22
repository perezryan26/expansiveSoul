// Server-side idle timeout for the admin. Access has no idle limit of its own, so a valid
// token alone isn't enough: it must also have been used recently.
import { and, eq, gt, lte } from 'drizzle-orm';
import { ADMIN_IDLE_MS, ADMIN_PING_MS } from '../config';
import type { Db } from '../db';
import { adminSessions } from '../db/schema';
import { issuedAt } from './access';
import { sha256Hex } from './guard';

/** Two pings of slack: the browser reports activity at most once per ADMIN_PING_MS. */
const LIMIT_MS = ADMIN_IDLE_MS + 2 * ADMIN_PING_MS;

/**
 * Record a request on this session, or return false if it has been idle too long.
 * `token` must already have passed `verifyAccessJwt`.
 *
 * A token with no row counts from when it was issued. So an idle token stays refused even
 * after its row is cleaned up, and a missing `iat` is refused.
 */
export async function touchAdminSession(db: Db, token: string, now = Date.now()) {
  const id = await sha256Hex(token);
  const cutoff = new Date(now - LIMIT_MS);
  const seen = await db
    .update(adminSessions)
    .set({ lastSeenAt: new Date(now) })
    .where(and(eq(adminSessions.id, id), gt(adminSessions.lastSeenAt, cutoff)))
    .returning({ id: adminSessions.id });
  if (seen.length) return true;
  if (issuedAt(token) <= cutoff.getTime()) return false;
  await db.batch([
    db.delete(adminSessions).where(lte(adminSessions.lastSeenAt, cutoff)),
    db
      .insert(adminSessions)
      .values({ id, lastSeenAt: new Date(now) })
      .onConflictDoNothing(),
  ]);
  return true;
}
