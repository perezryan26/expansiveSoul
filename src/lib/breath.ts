// Shared breath engine (SPEC §5.1). Drives the background, the hero "one breath",
// course pacer blocks and the CTA glow. Pure timing math + one shared rAF ticker.
import { EXHALE_MS, GUIDED_HOLD_MS, HOLD_BOTTOM_MS, HOLD_TOP_MS, INHALE_MS } from '../config';

export type BreathPhase = 'inhale' | 'holdTop' | 'exhale' | 'holdBottom';

export interface BreathPattern {
  inhaleMs: number;
  holdTopMs: number;
  exhaleMs: number;
  holdBottomMs: number;
}

export interface BreathState {
  /** 0 = empty lungs, 1 = full. Eased. */
  value: number;
  phase: BreathPhase;
  /** 0→1 progress through the current phase (linear). */
  progress: number;
}

export const AMBIENT: BreathPattern = {
  inhaleMs: INHALE_MS,
  holdTopMs: HOLD_TOP_MS,
  exhaleMs: EXHALE_MS,
  holdBottomMs: HOLD_BOTTOM_MS,
};

export const periodOf = (p: BreathPattern) =>
  p.inhaleMs + p.holdTopMs + p.exhaleMs + p.holdBottomMs;

/** Eased sine: 0→1 with zero velocity at both ends. Matches CSS cubic-bezier(.37,0,.63,1). */
export const easeSine = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * x);

/** Breath state at time `t` ms into a repeating cycle of `p`. */
export function breathAt(t: number, p: BreathPattern = AMBIENT): BreathState {
  const period = periodOf(p);
  if (!(period > 0)) return { value: 0, phase: 'holdBottom', progress: 0 };
  let x = ((t % period) + period) % period;

  if (x < p.inhaleMs) {
    const progress = x / p.inhaleMs;
    return { value: easeSine(progress), phase: 'inhale', progress };
  }
  x -= p.inhaleMs;
  if (x < p.holdTopMs) return { value: 1, phase: 'holdTop', progress: x / p.holdTopMs };
  x -= p.holdTopMs;
  if (x < p.exhaleMs) {
    const progress = x / p.exhaleMs;
    return { value: 1 - easeSine(progress), phase: 'exhale', progress };
  }
  x -= p.exhaleMs;
  return { value: 0, phase: 'holdBottom', progress: x / p.holdBottomMs };
}

/** CSS keyframes for the breath glow, generated from the same constants as the shader. */
export function breathKeyframesCss(p: BreathPattern = AMBIENT): string {
  const period = periodOf(p);
  const pct = (ms: number) => `${((ms / period) * 100).toFixed(3)}%`;
  const ease = 'animation-timing-function:cubic-bezier(.37,0,.63,1)';
  const low = 'opacity:var(--breath-low,.3);transform:scale(.97)';
  const high = 'opacity:var(--breath-high,.85);transform:scale(1.04)';
  const a = p.inhaleMs;
  const b = a + p.holdTopMs;
  const c = b + p.exhaleMs;
  return (
    `:root{--breath-period:${period}ms}` +
    `@keyframes breath{0%{${low};${ease}}${pct(a)}{${high}}${pct(b)}{${high};${ease}}${pct(c)}{${low}}100%{${low}}}`
  );
}

// ---------------------------------------------------------------- guided

/** One guided cycle (hero "one breath", SPEC §6): inhale → hold → exhale. */
export const GUIDED: BreathPattern = {
  inhaleMs: INHALE_MS,
  holdTopMs: GUIDED_HOLD_MS,
  exhaleMs: EXHALE_MS,
  holdBottomMs: 0,
};
/** Crossfade between ambient and guided breathing at both ends of a guided cycle. */
export const GUIDE_BLEND_MS = 900;

export interface Guide {
  start: number;
  pattern: BreathPattern;
  /** Cycles in a row (course pacers); the hero runs one. */
  rounds?: number;
  /** Set when stopped early: the breath holds there and blends back to ambient. */
  stoppedAt?: number;
}

const guideLength = (g: Guide) =>
  g.stoppedAt === undefined ? periodOf(g.pattern) * (g.rounds ?? 1) : g.stoppedAt - g.start;

/** Pure: lungs value at `now`, given the ambient value and an optional guided cycle. */
export function blendGuided(now: number, ambient: number, guide: Guide | null): number {
  if (!guide) return ambient;
  const t = now - guide.start;
  const d = guideLength(guide);
  if (t <= 0 || t >= d + GUIDE_BLEND_MS) return ambient;
  const guided = breathAt(Math.min(t, d), guide.pattern).value;
  const w = easeSine(Math.min(1, t / GUIDE_BLEND_MS, (d + GUIDE_BLEND_MS - t) / GUIDE_BLEND_MS));
  return ambient + (guided - ambient) * w;
}

let guide: Guide | null = null;

/** Start a guided cycle (or `rounds` of them); the background follows. Returns its start time. */
export function startGuided(pattern = GUIDED, now = performance.now(), rounds = 1) {
  guide = { start: now, pattern, rounds };
  return now;
}

/** End a guided run early (pacer stopped); the background blends back from here. */
export function stopGuided(now = performance.now()) {
  if (guide && now < guide.start + guideLength(guide)) guide.stoppedAt = now;
}

/** What every breathing surface should show at `now` (ambient, or the guided cycle). */
export function breathValue(now: number, speed = 1): number {
  if (guide && now - guide.start >= guideLength(guide) + GUIDE_BLEND_MS) guide = null;
  return blendGuided(now, breathAt(now * speed).value, guide);
}

// ---------------------------------------------------------------- ticker
// Time origin is performance.now() = document.timeline zero, so CSS animations
// whose startTime is pinned to 0 (syncCssBreath) stay in phase with the canvas.

type Tick = (now: number) => void;
const ticks = new Set<Tick>();
let raf = 0;

const loop = (now: number) => {
  for (const fn of ticks) fn(now);
  raf = requestAnimationFrame(loop);
};
const start = () => {
  if (!raf && ticks.size && document.visibilityState === 'visible')
    raf = requestAnimationFrame(loop);
};
const stop = () => {
  cancelAnimationFrame(raf);
  raf = 0;
};

let visibilityBound = false;

/** Run `fn` every frame while the page is visible. Returns an unsubscribe. */
export function onFrame(fn: Tick): () => void {
  if (!visibilityBound) {
    visibilityBound = true;
    document.addEventListener('visibilitychange', () =>
      document.visibilityState === 'visible' ? start() : stop(),
    );
  }
  ticks.add(fn);
  start();
  return () => {
    ticks.delete(fn);
    if (!ticks.size) stop();
  };
}

/** Pin every CSS `breath` animation to the document timeline origin. Call after adding glow elements. */
export function syncCssBreath() {
  for (const a of document.getAnimations()) {
    if (a instanceof CSSAnimation && a.animationName === 'breath') a.startTime = 0;
  }
}

export const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
