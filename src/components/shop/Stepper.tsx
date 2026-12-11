/** @jsxImportSource preact */
import { Minus, Plus } from 'lucide-preact';

/** − n + quantity control. `min` 0 lets the cart remove a line. */
export default function Stepper(p: {
  value: number;
  min: number;
  max: number;
  label: string;
  onChange: (n: number) => void;
}) {
  return (
    <div class="stepper" role="group" aria-label={p.label}>
      <button
        type="button"
        class="btn btn-icon"
        aria-label={p.value - 1 < 1 ? 'Remove' : 'Decrease quantity'}
        disabled={p.value <= p.min}
        onClick={() => p.onChange(p.value - 1)}
      >
        <Minus size={16} strokeWidth={1.5} aria-hidden="true" />
      </button>
      <output aria-live="polite" aria-label="Quantity">
        {p.value}
      </output>
      <button
        type="button"
        class="btn btn-icon"
        aria-label="Increase quantity"
        disabled={p.value >= p.max}
        onClick={() => p.onChange(p.value + 1)}
      >
        <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
      </button>
    </div>
  );
}
