import type { APIRoute } from 'astro';
import { desc, eq, sql } from 'drizzle-orm';
import { LESSONS } from '../../../content/course/lessons';
import { user } from '../../../db/schema';
import { adminDb } from '../../../server/admin';
import { json } from '../../../server/guard';

export const GET: APIRoute = async () => {
  const items = await adminDb()
    .select({
      id: user.id,
      email: user.email,
      createdAt: user.createdAt,
      /** 'stripe' | 'comp' for the active entitlement, null when not paid. */
      // Explicit table names: drizzle drops them inside sql``, which breaks correlated subqueries.
      access: sql<
        string | null
      >`(SELECT e.source FROM entitlements e WHERE e.user_id = "user".id AND e.revoked_at IS NULL ORDER BY e.source = 'stripe' DESC LIMIT 1)`,
      completed: sql<number>`(SELECT count(*) FROM lesson_progress p WHERE p.user_id = "user".id AND p.completed_at IS NOT NULL)`,
    })
    .from(user)
    // An unconfirmed sign-up may be someone else's address.
    .where(eq(user.emailVerified, true))
    .orderBy(desc(user.createdAt));
  return json({ ok: true, lessons: LESSONS.length, items });
};
