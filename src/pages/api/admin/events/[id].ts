import type { APIRoute } from 'astro';
import { eq } from 'drizzle-orm';
import { events } from '../../../../db/schema';
import { eventInput } from '../../../../lib/adminSchemas';
import { adminDb, notFound, readBody } from '../../../../server/admin';
import { json } from '../../../../server/guard';
import { purgePages } from '../../../../server/pageCache';

export const PUT: APIRoute = async ({ request, params, url }) => {
  const input = await readBody(request, eventInput);
  if (input instanceof Response) return input;
  const [row] = await adminDb()
    .update(events)
    .set({
      ...input,
      startsAt: new Date(input.startsAt),
      endsAt: new Date(input.endsAt),
      updatedAt: new Date(),
    })
    .where(eq(events.id, params.id ?? ''))
    .returning();
  if (!row) return notFound();
  await purgePages(url.origin, ['/']);
  return json({ ok: true, item: row });
};

export const DELETE: APIRoute = async ({ params, url }) => {
  const rows = await adminDb()
    .delete(events)
    .where(eq(events.id, params.id ?? ''))
    .returning({ id: events.id });
  if (!rows.length) return notFound();
  await purgePages(url.origin, ['/']);
  return json({ ok: true });
};
