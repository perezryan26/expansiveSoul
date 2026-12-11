import type { APIRoute } from 'astro';
import { and, eq, ne } from 'drizzle-orm';
import { orderItems, products } from '../../../../db/schema';
import { productInput } from '../../../../lib/adminSchemas';
import { adminDb, notFound, readBody } from '../../../../server/admin';
import { json } from '../../../../server/guard';
import { purgePages } from '../../../../server/pageCache';

export const PUT: APIRoute = async ({ request, params, url }) => {
  const input = await readBody(request, productInput);
  if (input instanceof Response) return input;
  const db = adminDb();
  const id = params.id ?? '';
  const before = await db
    .select({ slug: products.slug })
    .from(products)
    .where(eq(products.id, id))
    .get();
  if (!before) return notFound();
  const taken = await db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.slug, input.slug), ne(products.id, id)))
    .get();
  if (taken)
    return json({ ok: false, error: 'invalid', fields: { slug: 'That slug is taken.' } }, 400);
  const [row] = await db
    .update(products)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(products.id, id))
    .returning();
  await purgePages(url.origin, ['/shop', `/shop/${before.slug}`, `/shop/${input.slug}`]);
  return json({ ok: true, item: row });
};

/** Delete only if no order references it; otherwise the admin archives it (SPEC §9.2). */
export const DELETE: APIRoute = async ({ params, url }) => {
  const db = adminDb();
  const id = params.id ?? '';
  const used = await db
    .select({ id: orderItems.id })
    .from(orderItems)
    .where(eq(orderItems.productId, id))
    .get();
  if (used) return json({ ok: false, error: 'has_orders' }, 409);
  const [row] = await db
    .delete(products)
    .where(eq(products.id, id))
    .returning({ slug: products.slug });
  if (!row) return notFound();
  await purgePages(url.origin, ['/shop', `/shop/${row.slug}`]);
  return json({ ok: true });
};
