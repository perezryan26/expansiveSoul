/** @jsxImportSource preact */
import { X } from 'lucide-preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { ackHealth } from '../../lib/course';

/** Shown before a user's first breath exercise (SPEC §8.3), then stored once. */
export default function HealthSheet({ onClose }: { onClose: (accepted: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const accepted = useRef(false);
  const [error, setError] = useState(false);
  useLayoutEffect(() => ref.current?.showModal(), []);
  // Close natively either way, so the browser restores focus to the Start button.
  const accept = () =>
    ackHealth().then(
      () => {
        accepted.current = true;
        ref.current?.close();
      },
      () => setError(true),
    );
  return (
    <dialog
      ref={ref}
      class="sheet health-sheet"
      aria-labelledby="health-title"
      onClose={() => onClose(accepted.current)}
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
    >
      <form method="dialog">
        <button class="btn btn-icon sheet-close" aria-label="Close">
          <X size={22} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </form>
      <div class="stack" style="--stack: var(--s-4)">
        <h2 class="h3" id="health-title">
          Before you breathe
        </h2>
        <ul class="health-list">
          <li>Breathe gently and never strain. Every exercise is optional.</li>
          <li>Stop and breathe normally if you feel dizzy, lightheaded, tingly or unwell.</li>
          <li>
            If you’re pregnant, or have a heart, lung or blood-pressure condition, epilepsy, or a
            history of panic attacks, check with your doctor before you begin.
          </li>
          <li>Never practise while driving, in water, or anywhere fainting could hurt you.</li>
          <li>This course is not medical advice or treatment.</li>
        </ul>
        <p class="caption">
          <a class="link" href="/legal/health" target="_blank" rel="noopener">
            Read the full health note
          </a>
        </p>
        {error && (
          <p class="field-error" role="alert">
            We couldn’t save that. Please try again.
          </p>
        )}
        <div class="health-actions">
          <button type="button" class="btn btn-primary" onClick={accept}>
            I understand, begin
          </button>
          <button type="button" class="btn btn-secondary" onClick={() => ref.current?.close()}>
            Not now
          </button>
        </div>
      </div>
    </dialog>
  );
}
