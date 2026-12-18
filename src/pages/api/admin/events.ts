import type { APIRoute } from 'astro';
import { desc } from 'drizzle-orm';
import { events } from '../../../db/schema';
import { eventInput } from '../../../lib/adminSchemas';
import { adminDb, readBody } from '../../../server/admin';
import { json } from '../../../server/guard';
import { purgePages } from '../../../server/pageCache';

export const GET: APIRoute = async () =>
  json({ ok: true, items: await adminDb().select().from(events).orderBy(desc(events.startsAt)) });

export const POST: APIRoute = async ({ request, url }) => {
  const input = await readBody(request, eventInput);
  if (input instanceof Response) return input;
  const [row] = await adminDb()
    .insert(events)
    .values({ ...input, startsAt: new Date(input.startsAt), endsAt: new Date(input.endsAt) })
    .returning();
  await purgePages(url.origin, ['/']);
  return json({ ok: true, item: row }, 201);
};
