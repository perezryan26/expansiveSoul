// Health acknowledgement before the first breath exercise (SPEC §8.3). Stored once.
import type { APIRoute } from 'astro';
import { healthAck } from '../../../db/schema';
import { paidUser } from '../../../server/course';
import { json } from '../../../server/guard';

export const POST: APIRoute = async ({ request }) => {
  const who = await paidUser(request);
  if (who instanceof Response) return who;
  await who.db.insert(healthAck).values({ userId: who.userId }).onConflictDoNothing();
  return json({ ok: true });
};
