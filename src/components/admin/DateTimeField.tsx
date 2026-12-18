// Date + time for the event editor: a Cally calendar (12.6 KB gz web components, styled with
// ::part in Events.css) in a native popover, which sits in the top layer above the sheet,
// unclipped by its scroll, with Esc / outside-click dismissal for free.
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState, type HTMLAttributes } from 'react';

type CallyProps = HTMLAttributes<HTMLElement> & { value?: string; min?: string; locale?: string };
declare module 'react' {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      'calendar-date': CallyProps & { ref?: React.Ref<HTMLElement> };
      'calendar-month': HTMLAttributes<HTMLElement>;
    }
  }
}

const show = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});
const monthYear = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** `value` is a zoned "YYYY-MM-DDTHH:mm" (or ''), like the datetime-local it replaces. */
export default function DateTimeField(p: {
  id: string;
  label: string;
  value: string;
  min?: string;
  invalid?: boolean;
  describedBy?: string;
  onChange: (v: string) => void;
}) {
  const date = p.value.slice(0, 10);
  const time = p.value.slice(11, 16);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const cal = useRef<HTMLElement>(null);
  const change = useRef(p.onChange);
  change.current = p.onChange;
  const timeRef = useRef(time);
  timeRef.current = time;
  // Cally heads the calendar with the year alone; show the visible month and year instead.
  const [page, setPage] = useState(
    () => new Date(`${date || new Date().toISOString().slice(0, 10)}T00:00Z`),
  );

  useEffect(() => {
    void import('cally'); // browser only: it registers custom elements (needs `document`)
    const c = cal.current;
    const el = pop.current;
    if (!c || !el) return;
    const picked = () => {
      const v = (c as HTMLElement & { value: string }).value;
      change.current(`${v}T${timeRef.current || '18:00'}`);
      el.hidePopover();
      btn.current?.focus();
    };
    // Open: keep it on screen, then hand focus to the selected (or today's) day.
    const toggled = (e: Event) => {
      if ((e as ToggleEvent).newState !== 'open' || !btn.current) return;
      const v = (c as HTMLElement & { value: string }).value;
      setPage(new Date(`${v || new Date().toISOString().slice(0, 10)}T00:00Z`));
      const r = btn.current.getBoundingClientRect();
      const h = el.offsetHeight;
      const below = r.bottom + 8 + h <= innerHeight;
      el.style.top = `${below ? r.bottom + 8 : Math.max(8, r.top - 8 - h)}px`;
      el.style.left = `${Math.min(r.left, innerWidth - el.offsetWidth - 8)}px`;
      (c as HTMLElement & { focus: () => void }).focus();
    };
    const focused = (e: Event) => setPage((e as CustomEvent<Date>).detail);
    c.addEventListener('change', picked);
    c.addEventListener('focusday', focused);
    el.addEventListener('toggle', toggled);
    return () => {
      c.removeEventListener('change', picked);
      c.removeEventListener('focusday', focused);
      el.removeEventListener('toggle', toggled);
    };
  }, []);

  return (
    <div className="dt">
      <button
        ref={btn}
        type="button"
        id={p.id}
        className="input dt-date"
        popoverTarget={`${p.id}-cal`}
        aria-label={`${p.label} date: ${date ? show.format(new Date(`${date}T00:00`)) : 'not set'}`}
        aria-invalid={p.invalid || undefined}
        aria-describedby={p.describedBy}
      >
        <CalendarDays size={18} strokeWidth={1.5} aria-hidden="true" />
        <span className={date ? undefined : 'muted'}>
          {date ? show.format(new Date(`${date}T00:00`)) : 'Pick a date'}
        </span>
      </button>
      <input
        type="time"
        className="input dt-time"
        step={900}
        value={time}
        disabled={!date}
        aria-label={`${p.label} time`}
        aria-invalid={p.invalid || undefined}
        onChange={(e) => e.target.value && p.onChange(`${date}T${e.target.value}`)}
      />
      <div ref={pop} id={`${p.id}-cal`} popover="auto" className="dt-pop">
        <calendar-date ref={cal} value={date} min={p.min} locale="en-US">
          <ChevronLeft slot="previous" size={18} strokeWidth={1.5} aria-label="Previous month" />
          <ChevronRight slot="next" size={18} strokeWidth={1.5} aria-label="Next month" />
          <span slot="heading" aria-hidden="true">
            {monthYear.format(page)}
          </span>
          <calendar-month />
        </calendar-date>
      </div>
    </div>
  );
}
