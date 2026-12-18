import type { APIRoute } from 'astro';
import { asc } from 'drizzle-orm';
import { products } from '../../../db/schema';
import { productInput } from '../../../lib/adminSchemas';
import { mediaUrl } from '../../../lib/site';
import { adminDb, readBody } from '../../../server/admin';
import { json } from '../../../server/guard';
import { purgePages } from '../../../server/pageCache';

export const GET: APIRoute = async () => {
  const rows = await adminDb()
    .select()
    .from(products)
    .orderBy(asc(products.sortOrder), asc(products.name));
  // Display URLs alongside the stored keys, so the client never needs the media domain.
  return json({ ok: true, items: rows.map((p) => ({ ...p, imageUrls: p.images.map(mediaUrl) })) });
};

export const POST: APIRoute = async ({ request, url }) => {
  const input = await readBody(request, productInput);
  if (input instanceof Response) return input;
  const [row] = await adminDb()
    .insert(products)
    .values(input)
    .onConflictDoNothing({ target: products.slug })
    .returning();
  if (!row)
    return json({ ok: false, error: 'invalid', fields: { slug: 'That slug is taken.' } }, 400);
  await purgePages(url.origin, ['/shop', `/shop/${row.slug}`]);
  return json({ ok: true, item: row }, 201);
};
