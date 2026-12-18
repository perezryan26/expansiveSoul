import { and, eq } from 'drizzle-orm';
import type { Db } from '../db';
import { subscribers } from '../db/schema';

export const newToken = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
};

/**
 * Subscribe `email` (lowercased). New → insert; unsubscribed → resubscribe;
 * already subscribed → no-op. Returns the row when a welcome email is due.
 */
export async function subscribe(db: Db, rawEmail: string, source: string) {
  const email = rawEmail.trim().toLowerCase();
  const [inserted] = await db
    .insert(subscribers)
    .values({ email, source, unsubscribeToken: newToken() })
    .onConflictDoNothing({ target: subscribers.email })
    .returning();
  if (inserted) return inserted;

  // Already there: resubscribe only if they had left; otherwise a silent no-op.
  const [resubscribed] = await db
    .update(subscribers)
    .set({ status: 'subscribed', updatedAt: new Date() })
    .where(and(eq(subscribers.email, email), eq(subscribers.status, 'unsubscribed')))
    .returning();
  return resubscribed ?? null;
}

/** One-click unsubscribe. Returns false when the token matches nobody. */
export async function unsubscribe(db: Db, token: string) {
  const rows = await db
    .update(subscribers)
    .set({ status: 'unsubscribed', updatedAt: new Date() })
    .where(eq(subscribers.unsubscribeToken, token))
    .returning({ id: subscribers.id });
  return rows.length > 0;
}
