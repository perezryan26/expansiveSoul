// Mark fulfilled with carrier + tracking; sends the "Shipped" email (SPEC §9.2, §11).
import { waitUntil } from 'cloudflare:workers';
import type { APIRoute } from 'astro';
import { and, eq, inArray } from 'drizzle-orm';
import { orders } from '../../../../db/schema';
import { fulfillInput } from '../../../../lib/adminSchemas';
import { adminDb, notFound, readBody } from '../../../../server/admin';
import { json } from '../../../../server/guard';
import { shippedEmail } from '../../../../server/shippedEmail';

export const PATCH: APIRoute = async ({ request, params }) => {
  const input = await readBody(request, fulfillInput);
  if (input instanceof Response) return input;
  const db = adminDb();
  const id = params.id ?? '';
  const [row] = await db
    .update(orders)
    .set({ ...input, status: 'fulfilled', fulfilledAt: new Date() })
    .where(and(eq(orders.id, id), inArray(orders.status, ['paid', 'attention'])))
    .returning();
  if (!row) {
    const exists = await db
      .select({ status: orders.status })
      .from(orders)
      .where(eq(orders.id, id))
      .get();
    return exists
      ? json({ ok: false, error: 'wrong_status', status: exists.status }, 409)
      : notFound();
  }
  waitUntil(shippedEmail(db, row.id));
  return json({ ok: true, item: row });
};
