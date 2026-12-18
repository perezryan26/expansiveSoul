// Small shared admin pieces. Plain CSS classes from admin.css / global.css.
import { useState, type ReactNode } from 'react';
import Sheet from '../ui/Sheet';

/** Filter chips: a single-choice group (aria-pressed buttons). */
export function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string; count?: number }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className="chip"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
          {o.count !== undefined && <span className="chip-count tabular">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Status pill. `tone` picks a color; text always says the status (never color alone). */
/** An address that may wrap after the `@`, never mid-word (pair with `.tbl-email`). */
export function Email({ value }: { value: string }) {
  const at = value.lastIndexOf('@');
  if (at < 0) return <>{value}</>;
  return (
    <>
      {value.slice(0, at + 1)}
      <wbr />
      {value.slice(at + 1)}
    </>
  );
}

export function Pill({
  tone = 'neutral',
  children,
}: {
  tone?: 'neutral' | 'accent' | 'good' | 'warn' | 'muted';
  children: ReactNode;
}) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}

/** Designed empty state: calm copy and at most one action (SPEC §5.5). */
export function Empty({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <div className="admin-empty">
      <p className="h3">{title}</p>
      {body && <p className="muted">{body}</p>}
      {action}
    </div>
  );
}

/** Skeleton rows matching a list's height while it loads (zero layout shift). */
export function Loading({ rows = 6, height = 56 }: { rows?: number; height?: number }) {
  return (
    <div className="admin-loading" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton" style={{ height }} />
      ))}
    </div>
  );
}

/** Ask before a destructive action. Returns [element, ask]. */
export function useConfirm() {
  const [state, setState] = useState<{
    title: string;
    body?: string;
    action: string;
    run: () => void;
  } | null>(null);
  const el = (
    <Sheet
      open={!!state}
      onClose={() => setState(null)}
      label={state?.title ?? 'Confirm'}
      className="confirm-sheet"
    >
      {state && (
        <div className="stack" style={{ ['--stack' as string]: 'var(--s-5)' }}>
          <h2 className="h3">{state.title}</h2>
          {state.body && <p className="muted">{state.body}</p>}
          <div className="sheet-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setState(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                state.run();
                setState(null);
              }}
            >
              {state.action}
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
  return [el, (o: NonNullable<typeof state>) => setState(o)] as const;
}
