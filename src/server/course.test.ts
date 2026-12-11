import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { LESSONS } from '../content/course/lessons';
import { getDb } from '../db';
import { lessons } from '../db/schema';
import { bunnyEmbedUrl, findBlock, upsertLesson, visibleBlocks } from './course';

describe('content', () => {
  it('has unique block ids, and only lesson 1 has a preview', () => {
    const ids = LESSONS.flatMap((l) => l.blocks.map((b) => b.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(LESSONS.map((l) => l.blocks.some((b) => b.preview))).toEqual([true, false, false]);
  });

  it('ends every lesson with its takeaway; breath, reflection and check are members-only', () => {
    for (const l of LESSONS) {
      expect(l.blocks.at(-1)?.type).toBe('takeaway');
      for (const b of l.blocks)
        if (['breath', 'reflection', 'check', 'takeaway'].includes(b.type))
          expect(b.preview).toBeFalsy();
    }
  });
});

describe('visibleBlocks', () => {
  it('sends non-paid users the preview blocks only', () => {
    for (const l of LESSONS) {
      const free = visibleBlocks(l, false);
      expect(free.every((b) => b.preview)).toBe(true);
      expect(visibleBlocks(l, true)).toEqual(l.blocks);
    }
    expect(visibleBlocks(LESSONS[1]!, false)).toEqual([]);
  });

  it('finds blocks by id across lessons', () => {
    expect(findBlock('l2-breath')?.lesson.id).toBe('lesson-2');
    expect(findBlock('nope')).toBeNull();
  });
});

describe('bunnyEmbedUrl', () => {
  it('signs sha256(key + videoId + expires) with a short expiry', async () => {
    const url = new URL(
      await bunnyEmbedUrl({ libraryId: '42', tokenKey: 'key', videoId: 'vid' }, 900, 1000),
    );
    expect(url.origin + url.pathname).toBe('https://iframe.mediadelivery.net/embed/42/vid');
    expect(url.searchParams.get('expires')).toBe('1900');
    expect(url.searchParams.get('token')).toBe(
      '309d8552d9a17def97575be551cabbbddc361c6d4f12c0af31b75b6cef63bbc9',
    );
  });
});

describe('upsertLesson', () => {
  it('mirrors content metadata and stays in step on change', async () => {
    const db = getDb(env.DB);
    const l = LESSONS[0]!;
    await upsertLesson(db, l);
    await upsertLesson(db, { ...l, title: 'Renamed' });
    expect(await db.select().from(lessons)).toEqual([
      {
        id: l.id,
        slug: l.slug,
        title: 'Renamed',
        sortOrder: 0,
        durationMin: l.durationMin,
        isPreview: true,
        bunnyVideoId: 'TODO-bunny-l1-welcome',
      },
    ]);
  });
});
