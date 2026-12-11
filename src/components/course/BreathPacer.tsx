/** @jsxImportSource preact */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { PacerPattern } from '../../content/course/lessons';
import { track } from '../../lib/analytics';
import {
  breathAt,
  onFrame,
  periodOf,
  prefersReducedMotion,
  startGuided,
  stopGuided,
  syncCssBreath,
  type BreathPhase,
} from '../../lib/breath';
import { healthAcked, setHealthAcked } from '../../lib/course';
import HealthSheet from './HealthSheet';

interface Props {
  title: string;
  pattern: PacerPattern;
  rounds: number;
  /** From the server: has this user acknowledged the health note? */
  acked: boolean;
}

const CUES: Record<BreathPhase, string> = {
  inhale: 'Breathe in',
  holdTop: 'Hold',
  exhale: 'Breathe out',
  holdBottom: 'Rest',
};

/** Guided pacer on the shared breath engine: the page background breathes with it. */
export default function BreathPacer({ title, pattern, rounds, acked }: Props) {
  setHealthAcked(acked);
  const p = {
    inhaleMs: pattern.inhale * 1000,
    holdTopMs: pattern.holdTop * 1000,
    exhaleMs: pattern.exhale * 1000,
    holdBottomMs: pattern.holdBottom * 1000,
  };
  const total = periodOf(p) * rounds;
  const [state, setState] = useState<'idle' | 'asking' | 'breathing' | 'done'>('idle');
  const [cue, setCue] = useState('');
  const [round, setRound] = useState(1);
  const ring = useRef<SVGCircleElement>(null);
  const orb = useRef<SVGCircleElement>(null);
  const stop = useRef<(() => void) | null>(null);

  useEffect(() => () => stop.current?.(), []);
  // The .glow button (re)mounts with the state: keep it in the page's breath phase.
  useEffect(syncCssBreath, [state]);

  function run() {
    setState('breathing');
    setRound(1);
    // Reduced motion: text cues only; the background and ring stay still.
    const reduced = prefersReducedMotion();
    const start = reduced ? performance.now() : startGuided(p, performance.now(), rounds);
    const off = onFrame((now) => {
      const t = now - start;
      if (t >= total) {
        off();
        stop.current = null;
        setState('done');
        setCue('');
        track('breath_exercise_complete');
        return;
      }
      const b = breathAt(t, p);
      if (ring.current) ring.current.style.strokeDashoffset = String(1 - t / total);
      if (orb.current) orb.current.style.transform = `scale(${0.55 + 0.45 * b.value})`;
      setCue(CUES[b.phase]);
      setRound(Math.floor(t / periodOf(p)) + 1);
    });
    stop.current = () => {
      off();
      if (orb.current) orb.current.style.transform = '';
      if (!reduced) stopGuided();
    };
  }

  function begin() {
    if (healthAcked()) run();
    else setState('asking');
  }

  function end() {
    stop.current?.();
    stop.current = null;
    setState('idle');
    setCue('');
  }

  const parts = [
    `in ${pattern.inhale}s`,
    pattern.holdTop && `hold ${pattern.holdTop}s`,
    `out ${pattern.exhale}s`,
    pattern.holdBottom && `rest ${pattern.holdBottom}s`,
  ].filter(Boolean);

  return (
    <div class="pacer card" data-state={state}>
      <div class="pacer-head">
        <h3 class="h3">{title}</h3>
        <p class="caption">
          Breathe {parts.join(', ')} · {rounds} rounds
        </p>
      </div>
      <div class="pacer-stage" aria-hidden="true">
        <svg class="ring pacer-ring" viewBox="0 0 120 120">
          <circle ref={orb} class="pacer-orb" cx="60" cy="60" r="46" />
          <circle class="ring-track" cx="60" cy="60" r="56" />
          <circle
            ref={ring}
            class="ring-value"
            cx="60"
            cy="60"
            r="56"
            pathLength={1}
            stroke-dasharray="1"
            stroke-dashoffset="1"
          />
        </svg>
      </div>
      <p class="pacer-cue h3" aria-live="polite">
        {state === 'done' ? 'Well done. Breathe normally for a moment.' : cue}
      </p>
      {state === 'breathing' && (
        <p class="caption tabular">
          Round {round} of {rounds}
        </p>
      )}
      <div class="pacer-actions">
        {state === 'breathing' ? (
          <button type="button" class="btn btn-secondary" onClick={end}>
            Stop
          </button>
        ) : (
          <button type="button" class="btn btn-primary glow" onClick={begin}>
            {state === 'done' ? 'Breathe again' : 'Begin'}
          </button>
        )}
      </div>
      <p class="caption">Gentle and optional. Stop any time.</p>
      {state === 'asking' && (
        <HealthSheet
          onClose={(ok) => {
            if (ok) run();
            else setState('idle');
          }}
        />
      )}
    </div>
  );
}
