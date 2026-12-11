import type { APIRoute } from 'astro';
import { eq } from 'drizzle-orm';
import { sessionRequests } from '../../../../db/schema';
import { requestPatch } from '../../../../lib/adminSchemas';
import { adminDb, notFound, readBody } from '../../../../server/admin';
import { json } from '../../../../server/guard';

export const PATCH: APIRoute = async ({ request, params }) => {
  const patch = await readBody(request, requestPatch);
  if (patch instanceof Response) return patch;
  const [row] = await adminDb()
    .update(sessionRequests)
    .set(patch)
    .where(eq(sessionRequests.id, params.id ?? ''))
    .returning();
  return row ? json({ ok: true, item: row }) : notFound();
};
