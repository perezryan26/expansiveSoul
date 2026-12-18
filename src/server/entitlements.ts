import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '../db';
import { entitlements } from '../db/schema';

/** Paid = holds an unrevoked course entitlement (SPEC §1.1). */
export async function isPaid(db: Db, userId: string): Promise<boolean> {
  const row = await db
    .select({ id: entitlements.id })
    .from(entitlements)
    .where(
      and(
        eq(entitlements.userId, userId),
        eq(entitlements.type, 'course'),
        isNull(entitlements.revokedAt),
      ),
    )
    .get();
  return !!row;
}
