// Lesson progress autosave (SPEC §8.3). Paid only; ids checked against content.
import type { APIRoute } from 'astro';
import { sql } from 'drizzle-orm';
import { LESSONS } from '../../../content/course/lessons';
import { lessonProgress } from '../../../db/schema';
import { progressSchema } from '../../../lib/schemas';
import { paidUser, upsertLesson } from '../../../server/course';
import { json } from '../../../server/guard';

export const POST: APIRoute = async ({ request }) => {
  const parsed = progressSchema.safeParse(await request.json().catch(() => null));
  const lesson = parsed.success && LESSONS.find((l) => l.id === parsed.data.lessonId);
  if (!parsed.success || !lesson) return json({ ok: false, error: 'bad_request' }, 400);
  const p = parsed.data;
  if (p.lastBlock && !lesson.blocks.some((b) => b.id === p.lastBlock))
    return json({ ok: false, error: 'bad_request' }, 400);

  const who = await paidUser(request);
  if (who instanceof Response) return who;
  const { db, userId } = who;
  const now = new Date();
  await db.batch([
    upsertLesson(db, lesson),
    db
      .insert(lessonProgress)
      .values({
        userId,
        lessonId: lesson.id,
        lastBlock: p.lastBlock ?? null,
        videoPositionS: p.videoPositionS ?? 0,
        completedAt: p.completed ? now : null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [lessonProgress.userId, lessonProgress.lessonId],
        set: {
          lastBlock: sql`coalesce(excluded.last_block, ${lessonProgress.lastBlock})`,
          videoPositionS: p.videoPositionS ?? sql`${lessonProgress.videoPositionS}`,
          // Completion sticks: replaying a lesson never un-completes it.
          completedAt: sql`coalesce(${lessonProgress.completedAt}, excluded.completed_at)`,
          updatedAt: now,
        },
      }),
  ]);
  return json({ ok: true });
};
