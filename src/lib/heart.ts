// The hero's heart and the waves that leave it (landing/BreathHeart.astro). Pure geometry:
// one function draws the server's still frame and every live one.
export const WAVES = 7;
/** The heart's own radius, in the drawing's 200-wide box. */
export const CORE = 34;
/** One wave's journey, in ms: two breaths, so the flow stays slow. */
const TRAVEL = 22_000;
const POINTS = 180;

/** The heart outline and a circle, point for point: [heartX, heartY, circleX, circleY]. */
const OUTLINE = Array.from({ length: POINTS }, (_, i) => {
  const t = (i / POINTS) * 2 * Math.PI;
  const x = 16 * Math.sin(t) ** 3;
  const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
  return [x / 16, -(y + 2.5) / 16, Math.sin(t), -Math.cos(t)] as const;
});

/** A heart of radius `r`, rounded toward a circle by `round` (0..1). */
export function heartPath(r: number, round = 0): string {
  const at = ([hx, hy, cx, cy]: (typeof OUTLINE)[number]) =>
    `${(r * (hx + (cx - hx) * round)).toFixed(2)} ${(r * (hy + (cy - hy) * round)).toFixed(2)}`;
  return `M${OUTLINE.map(at).join('L')}Z`;
}

/**
 * Wave `i` at time `now` with lungs at `v` (0 empty, 1 full). Waves always travel outward; the
 * breath sets how far they reach and how strongly they show, so the whole field swells and settles.
 */
export function waveAt(i: number, now: number, v: number) {
  const k = (((now / TRAVEL + i / WAVES) % 1) + 1) % 1;
  return {
    d: heartPath(CORE * 1.14 + k * (20 + 50 * v), k ** 0.8 * 0.85),
    opacity: +(Math.min(1, k * 7) * (1 - k) ** 0.8 * (0.4 + 0.6 * v)).toFixed(3),
  };
}

/** The heart itself: a small swell. */
export const heartScale = (v: number) => 0.92 + 0.12 * v;
