// Reflection and check answers (SPEC §8.3). Paid only; the shape must match the block.
import type { APIRoute } from 'astro';
import { lessonResponses } from '../../../db/schema';
import { responseSchema } from '../../../lib/schemas';
import { findBlock, paidUser, upsertLesson } from '../../../server/course';
import { json } from '../../../server/guard';

export const POST: APIRoute = async ({ request }) => {
  const parsed = responseSchema.safeParse(await request.json().catch(() => null));
  const found = parsed.success ? findBlock(parsed.data.blockId) : null;
  const r = parsed.data?.response;
  const fits =
    (found?.block.type === 'reflection' && r && 'text' in r) ||
    (found?.block.type === 'check' &&
      r &&
      'answers' in r &&
      r.answers.length <= found.block.questions.length);
  if (!parsed.success || !found || !fits) return json({ ok: false, error: 'bad_request' }, 400);

  const who = await paidUser(request);
  if (who instanceof Response) return who;
  const { db, userId } = who;
  const now = new Date();
  const row = { response: parsed.data.response, updatedAt: now };
  await db.batch([
    upsertLesson(db, found.lesson),
    db
      .insert(lessonResponses)
      .values({ userId, lessonId: found.lesson.id, blockId: found.block.id, ...row })
      .onConflictDoUpdate({
        target: [lessonResponses.userId, lessonResponses.lessonId, lessonResponses.blockId],
        set: row,
      }),
  ]);
  return json({ ok: true });
};
