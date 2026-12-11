import { describe, expect, it } from 'vitest';
import { CACHED } from './pageCache';

describe('page cache rule', () => {
  it('caches only anonymous public pages', () => {
    for (const p of ['/', '/shop', '/shop/amethyst-cluster']) expect(CACHED.test(p), p).toBe(true);
    for (const p of [
      '/shop/success',
      '/account',
      '/course',
      '/course/x',
      '/admin',
      '/api/me',
      '/signin',
      '/shop/a/b',
    ])
      expect(CACHED.test(p), p).toBe(false);
  });
});
