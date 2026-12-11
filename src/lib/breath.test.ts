import { describe, expect, it } from 'vitest';
import {
  AMBIENT,
  blendGuided,
  breathAt,
  breathKeyframesCss,
  GUIDE_BLEND_MS,
  GUIDED,
  periodOf,
} from './breath';

describe('breathAt', () => {
  const P = periodOf(AMBIENT); // 5000 + 500 + 5000 + 500

  it('uses the spec cycle', () => expect(P).toBe(11_000));

  it('walks inhale → hold → exhale → hold', () => {
    expect(breathAt(0)).toEqual({ value: 0, phase: 'inhale', progress: 0 });
    expect(breathAt(2500).value).toBeCloseTo(0.5);
    expect(breathAt(5000)).toMatchObject({ value: 1, phase: 'holdTop' });
    expect(breathAt(5499).phase).toBe('holdTop');
    expect(breathAt(5500)).toMatchObject({ value: 1, phase: 'exhale' });
    expect(breathAt(8000).value).toBeCloseTo(0.5);
    expect(breathAt(10_500)).toMatchObject({ value: 0, phase: 'holdBottom' });
  });

  it('is eased: slow at the ends, fastest mid-inhale', () => {
    const d = (t: number) => breathAt(t + 50).value - breathAt(t).value;
    expect(d(0)).toBeLessThan(d(2475) / 10);
  });

  it('repeats, including negative time', () => {
    expect(breathAt(P + 1234)).toEqual(breathAt(1234));
    expect(breathAt(-P + 1234)).toEqual(breathAt(1234));
  });

  it('stays continuous at every phase boundary', () => {
    for (const t of [5000, 5500, 10_500, P]) {
      expect(Math.abs(breathAt(t).value - breathAt(t - 1).value)).toBeLessThan(0.001);
    }
  });

  it('handles zero-length holds and a degenerate pattern', () => {
    const p = { inhaleMs: 4000, holdTopMs: 0, exhaleMs: 6000, holdBottomMs: 0 };
    expect(breathAt(4000, p).phase).toBe('exhale');
    expect(breathAt(0, { inhaleMs: 0, holdTopMs: 0, exhaleMs: 0, holdBottomMs: 0 }).value).toBe(0);
  });
});

describe('breathKeyframesCss', () => {
  it('derives keyframe stops from the same constants', () => {
    const css = breathKeyframesCss();
    expect(css).toContain('--breath-period:11000ms');
    expect(css).toContain('45.455%'); // end of inhale
    expect(css).toContain('50.000%'); // end of top hold
    expect(css).toContain('95.455%'); // end of exhale
  });
});

describe('blendGuided', () => {
  const g = { start: 1000, pattern: GUIDED };
  const d = periodOf(GUIDED);

  it('is ambient outside the guided window', () => {
    expect(blendGuided(0, 0.7, null)).toBe(0.7);
    expect(blendGuided(999, 0.7, g)).toBe(0.7);
    expect(blendGuided(1000 + d + GUIDE_BLEND_MS, 0.7, g)).toBe(0.7);
  });

  it('follows the guided cycle in the middle', () => {
    const mid = 1000 + GUIDED.inhaleMs + 100; // top hold
    expect(blendGuided(mid, 0.2, g)).toBeCloseTo(1);
  });

  it('blends smoothly in and out (no jumps)', () => {
    let prev = blendGuided(990, 0.6, g);
    for (let t = 1000; t <= 1000 + d + GUIDE_BLEND_MS + 10; t += 10) {
      const v = blendGuided(t, 0.6, g);
      expect(Math.abs(v - prev)).toBeLessThan(0.03);
      prev = v;
    }
  });

  it('runs several rounds, and an early stop blends back without a jump', () => {
    const r = { ...g, rounds: 3 };
    // Top hold of the third round is still guided.
    expect(blendGuided(1000 + 2 * d + GUIDED.inhaleMs + 100, 0.2, r)).toBeCloseTo(1);
    const stopped = { ...r, stoppedAt: 1000 + d + GUIDED.inhaleMs / 2 };
    let prev = blendGuided(stopped.stoppedAt - 10, 0.6, stopped);
    for (let t = stopped.stoppedAt; t <= stopped.stoppedAt + GUIDE_BLEND_MS + 10; t += 10) {
      const v = blendGuided(t, 0.6, stopped);
      expect(Math.abs(v - prev)).toBeLessThan(0.03);
      prev = v;
    }
    expect(prev).toBe(0.6);
  });
});
