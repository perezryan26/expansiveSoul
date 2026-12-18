import type { APIRoute } from 'astro';
import { desc } from 'drizzle-orm';
import { subscribers } from '../../../db/schema';
import { adminDb } from '../../../server/admin';
import { json } from '../../../server/guard';

export const GET: APIRoute = async () =>
  json({
    ok: true,
    items: await adminDb()
      .select({
        id: subscribers.id,
        email: subscribers.email,
        status: subscribers.status,
        source: subscribers.source,
        createdAt: subscribers.createdAt,
      })
      .from(subscribers)
      .orderBy(desc(subscribers.createdAt)),
  });
