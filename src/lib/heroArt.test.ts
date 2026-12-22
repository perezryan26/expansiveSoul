import { describe, expect, it } from 'vitest';
import { breathValue } from './breath';
import { GALLERY, type Frame } from './heroArt';

/** Line heights at every x, for one design. */
const heights = (id: string, f: Frame) =>
  (GALLERY.find((g) => g.id === id)?.draw(f) ?? []).map((l) =>
    (l.d.match(/-?[\d.]+/g) ?? []).filter((_, i) => i % 2).map(Number),
  );
/** Smallest gap between neighbouring lines (negative: they cross). */
const gap = (lines: number[][]) =>
  Math.min(...lines.slice(1).flatMap((l, i) => l.map((y, x) => y - (lines[i]?.[x] ?? 0))));

describe('hero art', () => {
  it('tide lines never cross', () => {
    for (let now = 0; now < 120_000; now += 250)
      expect(gap(heights('tide', { now, v: breathValue(now), out: 0 }))).toBeGreaterThan(2);
  });

  it('unfold is one line when empty and many when full', () => {
    const empty = heights('unfold', { now: 1000, v: 0, out: 0 });
    for (const line of empty) expect(line).toEqual(empty[0]);
    expect(gap(heights('unfold', { now: 5000, v: 1, out: 0 }))).toBeGreaterThan(5);
  });
});
