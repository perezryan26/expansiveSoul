import type { APIRoute } from 'astro';
import { eq } from 'drizzle-orm';
import { subscribers } from '../../../../db/schema';
import { subscriberPatch } from '../../../../lib/adminSchemas';
import { adminDb, notFound, readBody } from '../../../../server/admin';
import { json } from '../../../../server/guard';

export const PATCH: APIRoute = async ({ request, params }) => {
  const input = await readBody(request, subscriberPatch);
  if (input instanceof Response) return input;
  const [row] = await adminDb()
    .update(subscribers)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(subscribers.id, params.id ?? ''))
    .returning({ id: subscribers.id, status: subscribers.status });
  return row ? json({ ok: true, item: row }) : notFound();
};
