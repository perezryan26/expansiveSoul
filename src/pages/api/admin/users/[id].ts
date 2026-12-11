// Grant or revoke paid access by hand (comps, SPEC §1.1).
import type { APIRoute } from 'astro';
import { and, eq, isNull } from 'drizzle-orm';
import { entitlements, user } from '../../../../db/schema';
import { compInput } from '../../../../lib/adminSchemas';
import { adminDb, notFound, readBody } from '../../../../server/admin';
import { isPaid } from '../../../../server/entitlements';
import { json } from '../../../../server/guard';

export const PATCH: APIRoute = async ({ request, params }) => {
  const input = await readBody(request, compInput);
  if (input instanceof Response) return input;
  const db = adminDb();
  const id = params.id ?? '';
  if (!(await db.select({ id: user.id }).from(user).where(eq(user.id, id)).get()))
    return notFound();
  if (input.paid) {
    if (!(await isPaid(db, id)))
      await db.insert(entitlements).values({ userId: id, type: 'course', source: 'comp' });
  } else {
    // Revokes any active access, bought or comped; a refund stays Stripe's job.
    await db
      .update(entitlements)
      .set({ revokedAt: new Date() })
      .where(and(eq(entitlements.userId, id), isNull(entitlements.revokedAt)));
  }
  return json({ ok: true, paid: await isPaid(db, id) });
};
