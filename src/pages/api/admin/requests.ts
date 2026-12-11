import type { APIRoute } from 'astro';
import { desc } from 'drizzle-orm';
import { sessionRequests } from '../../../db/schema';
import { adminDb } from '../../../server/admin';
import { json } from '../../../server/guard';

// ponytail: whole table to the client (sort/filter/search there); paginate past a few thousand.
export const GET: APIRoute = async () =>
  json({
    ok: true,
    items: await adminDb().select().from(sessionRequests).orderBy(desc(sessionRequests.createdAt)),
  });
