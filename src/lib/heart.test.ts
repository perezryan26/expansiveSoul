import { describe, expect, it } from 'vitest';
import { WAVES, waveAt } from './heart';

/** Half-width of a drawn wave. */
const reach = (d: string) =>
  Math.max(...[...d.matchAll(/[ML](-?[\d.]+)/g)].map((m) => Number(m[1])));

describe('heart waves', () => {
  it('travel outward and fade in and out without a jump', () => {
    let last = waveAt(0, 0, 1);
    expect(last.opacity).toBe(0);
    for (let t = 200; t < 22_000; t += 200) {
      const w = waveAt(0, t, 1);
      expect(reach(w.d)).toBeGreaterThan(reach(last.d));
      expect(Math.abs(w.opacity - last.opacity)).toBeLessThan(0.08);
      last = w;
    }
    expect(last.opacity).toBeLessThan(0.05);
  });

  it('reach further and show more on a full breath', () => {
    for (let i = 1; i < WAVES; i++) {
      expect(reach(waveAt(i, 0, 1).d)).toBeGreaterThan(reach(waveAt(i, 0, 0).d));
      expect(waveAt(i, 0, 1).opacity).toBeGreaterThan(waveAt(i, 0, 0).opacity);
    }
  });
});
