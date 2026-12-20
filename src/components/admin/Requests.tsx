// Requests (SPEC §9.2.1): private-session requests as a card grid, plus Focus Mode,
// where the chosen card morphs to center (View Transitions) over a dimmed grid.
import { Copy, Download, Mail, Phone, Star, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { prefersReducedMotion, startGuided } from '../../lib/breath';
import SegmentedControl from '../ui/SegmentedControl';
import { toast } from '../ui/toast';
import { api, downloadCsv, matches, optimistic, relTime, toDate, useList } from './api';
import type { SectionProps } from './sections';
import { Chips, Empty, Pill } from './ui';
import './Requests.css';

type Status = 'new' | 'contacted' | 'scheduled' | 'closed';
interface Req {
  id: string;
  createdAt: string;
  name: string;
  email: string;
  phone: string;
  message: string;
  status: Status;
  starred: boolean;
  notes: string | null;
  sessionId: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  referrer: string | null;
}
type Sort = 'newest' | 'oldest' | 'status' | 'name' | 'starred';

const STATUSES = [
  { value: 'new', label: 'New' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'closed', label: 'Closed' },
] as const;
const LABEL = Object.fromEntries(STATUSES.map((s) => [s.value, s.label])) as Record<Status, string>;
const TONE = { new: 'accent', contacted: 'neutral', scheduled: 'good', closed: 'muted' } as const;
const RANK: Record<Status, number> = { new: 0, contacted: 1, scheduled: 2, closed: 3 };
const SORTS: { value: Sort; label: string }[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'status', label: 'Status' },
  { value: 'name', label: 'Name A–Z' },
  { value: 'starred', label: 'Starred first' },
];
const ms = (r: Req) => toDate(r.createdAt).getTime();
const COMPARE: Record<Sort, (a: Req, b: Req) => number> = {
  newest: (a, b) => ms(b) - ms(a),
  oldest: (a, b) => ms(a) - ms(b),
  status: (a, b) => RANK[a.status] - RANK[b.status] || ms(b) - ms(a),
  name: (a, b) => a.name.localeCompare(b.name),
  starred: (a, b) => Number(b.starred) - Number(a.starred) || ms(b) - ms(a),
};
const NAV: Record<string, number> = { ArrowLeft: -1, k: -1, K: -1, ArrowRight: 1, j: 1, J: 1 };
const received = new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeStyle: 'short' });
const url = (id: string) => `/api/admin/requests/${id}`;
const vtName = (id: string): CSSProperties =>
  ({ viewTransitionName: `req-${id}`, viewTransitionClass: 'req-morph' }) as CSSProperties;

export default function Requests({ query, tools }: SectionProps) {
  const { items, setItems, error, reload } = useList<Req>('/api/admin/requests');
  const [sort, setSort] = useState<Sort>('newest');
  const [filter, setFilter] = useState<'all' | Status>('all');
  // Focus Mode: the open request, the order J/K walks (frozen at open), and which id is mid-morph.
  const [openId, setOpenId] = useState<string | null>(null);
  const [order, setOrder] = useState<string[]>([]);
  const [morph, setMorph] = useState<string | null>(null);
  const [fade, setFade] = useState(false);
  const [saveState, setSaveState] = useState<'' | 'saving' | 'saved' | 'error'>('');
  const pending = useRef<{ id: string; notes: string } | null>(null);
  const timer = useRef(0);
  const overlay = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const downOnScrim = useRef(false);

  const found = useMemo(
    () => (items ?? []).filter((r) => matches(query, r.name, r.email, r.phone, r.message)),
    [items, query],
  );
  const list = useMemo(
    () => found.filter((r) => filter === 'all' || r.status === filter).sort(COMPARE[sort]),
    [found, filter, sort],
  );
  const current = items?.find((r) => r.id === openId) ?? null;

  const patchLocal = (id: string, patch: Partial<Req>) =>
    setItems((xs) => xs && xs.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  /** Optimistic PATCH with toast; `message` also offers Undo. */
  const update = (r: Req, patch: Partial<Req>, message?: string) => {
    const before = Object.fromEntries(
      Object.keys(patch).map((k) => [k, r[k as keyof Req]]),
    ) as Partial<Req>;
    void optimistic({
      apply: () => patchLocal(r.id, patch),
      revert: () => patchLocal(r.id, before),
      send: () => api(url(r.id), { method: 'PATCH', body: patch }),
      message,
      undo: message ? () => update({ ...r, ...patch }, before) : undefined,
    });
  };
  const star = (r: Req) => update(r, { starred: !r.starred }, r.starred ? 'Unstarred' : 'Starred');
  const setStatus = (r: Req, status: Status) =>
    status !== r.status && update(r, { status }, `Marked ${LABEL[status].toLowerCase()}`);

  // Notes autosave: debounce, and flush before moving, closing or unmounting.
  const saveNotes = async () => {
    clearTimeout(timer.current);
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    setSaveState('saving');
    try {
      await api(url(p.id), { method: 'PATCH', body: { notes: p.notes } });
      setSaveState('saved');
    } catch {
      pending.current ??= p;
      setSaveState('error');
      toast('Notes didn’t save.', { label: 'Retry', onClick: () => void saveNotes() });
    }
  };
  const saveRef = useRef(saveNotes);
  saveRef.current = saveNotes;
  const onNotes = (r: Req, notes: string) => {
    patchLocal(r.id, { notes });
    pending.current = { id: r.id, notes };
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void saveRef.current(), 800);
  };
  useEffect(() => {
    // Leaving the page: a keepalive request survives unload; the debounced one may not.
    const onHide = () => {
      const p = pending.current;
      if (!p) return;
      pending.current = null;
      void fetch(url(p.id), {
        method: 'PATCH',
        keepalive: true,
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes: p.notes }),
      });
    };
    addEventListener('pagehide', onHide);
    return () => {
      removeEventListener('pagehide', onHide);
      void saveRef.current(); // section switch
    };
  }, []);

  // Morph with View Transitions; crossfade the overlay instead when unsupported or reduced motion.
  const canMorph = () => 'startViewTransition' in document && !prefersReducedMotion();
  const endMorph = () => setMorph(null);

  const open = (id: string) => {
    setOrder(list.map((r) => r.id));
    setSaveState('');
    const g = grid.current;
    if (g) g.style.transformOrigin = `50% ${innerHeight / 2 - g.getBoundingClientRect().top}px`;
    if (!canMorph()) {
      setOpenId(id);
      setFade(true);
      return;
    }
    flushSync(() => setMorph(id)); // the card carries the shared name in the "before" snapshot
    document
      .startViewTransition(() => flushSync(() => setOpenId(id)))
      .finished.then(endMorph, endMorph);
  };

  const close = () => {
    if (!openId) return;
    const id = openId;
    void saveNotes();
    const done = () => {
      flushSync(() => {
        setOpenId(null);
        setFade(false);
      });
      const card = document.getElementById(`req-open-${id}`);
      card?.scrollIntoView({ block: 'nearest' });
      (card ?? document.querySelector<HTMLElement>('.req-open'))?.focus({ preventScroll: true });
    };
    if (fade || !canMorph()) {
      const a = overlay.current?.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 400, // --dur-1
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)', // --ease
      });
      void (a?.finished ?? Promise.resolve()).then(done);
      return;
    }
    flushSync(() => setMorph(id)); // now the panel carries it, and the card takes it back
    document.startViewTransition(done).finished.then(endMorph, endMorph);
  };

  const step = (d: number) => {
    const next = order[order.indexOf(openId ?? '') + d];
    if (!next) return;
    void saveNotes();
    setSaveState('');
    if (canMorph()) document.startViewTransition(() => flushSync(() => setOpenId(next)));
    else setOpenId(next);
  };

  // While Focus Mode is open: background breath, focus trap (inert), keys, scroll lock.
  const isOpen = openId !== null;
  // Layout effect: inert must lift inside the close transition's flushSync, before focus moves back.
  useLayoutEffect(() => {
    if (!isOpen) return;
    const shell = document.querySelectorAll<HTMLElement>('.admin-sidebar, .admin-main');
    shell.forEach((el) => (el.inert = true));
    document.documentElement.style.overflow = 'hidden';
    document.body.dataset.breath = 'calm';
    startGuided();
    panel.current?.focus();
    return () => {
      shell.forEach((el) => (el.inert = false));
      document.documentElement.style.overflow = '';
      document.body.dataset.breath = 'static';
    };
  }, [isOpen]);

  const keys = useRef({ close, step });
  keys.current = { close, step };
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        keys.current.close();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as Element).closest('input, textarea, select')) return;
      const d = NAV[e.key];
      if (!d) return;
      e.preventDefault();
      keys.current.step(d);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [isOpen]);

  const toolbar = tools
    ? createPortal(
        <>
          <label className="req-sort">
            <span className="visually-hidden">Sort requests</span>
            <select
              className="input select"
              value={sort}
              onChange={(e) => setSort(e.target.value as Sort)}
            >
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <Chips
            label="Filter by status"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: 'All', count: found.length },
              ...STATUSES.map((s) => ({
                ...s,
                count: found.filter((r) => r.status === s.value).length,
              })),
            ]}
          />
          <button
            type="button"
            className="btn btn-secondary tbl-btn"
            disabled={!list.length}
            onClick={() =>
              downloadCsv('requests', list, [
                ['Received', (r) => toDate(r.createdAt)],
                ['Name', (r) => r.name],
                ['Email', (r) => r.email],
                ['Phone', (r) => r.phone],
                ['Message', (r) => r.message],
                ['Status', (r) => r.status],
                ['Starred', (r) => (r.starred ? 'yes' : 'no')],
                ['Notes', (r) => r.notes],
                ['Session ID', (r) => r.sessionId],
                ['UTM source', (r) => r.utmSource],
                ['UTM medium', (r) => r.utmMedium],
                ['UTM campaign', (r) => r.utmCampaign],
                ['Referrer', (r) => r.referrer],
              ])
            }
          >
            <Download size={16} strokeWidth={1.5} aria-hidden="true" />
            Export CSV
          </button>
        </>,
        tools,
      )
    : null;

  if (error)
    return (
      <Empty
        title="Requests didn’t load"
        body="Check your connection and try again."
        action={
          <button type="button" className="btn btn-secondary" onClick={reload}>
            Try again
          </button>
        }
      />
    );

  if (!items)
    return (
      <div className="req-grid" aria-busy="true" aria-label="Loading requests">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="skeleton req-skeleton" />
        ))}
      </div>
    );

  const pos = order.indexOf(openId ?? '');

  return (
    <>
      {toolbar}
      {!items.length ? (
        <Empty
          title="No requests yet"
          body="Private-session requests from the site will appear here."
        />
      ) : !list.length ? (
        <Empty title="No matches" body="Try another search or status." />
      ) : (
        <div ref={grid} className="req-grid" data-dim={isOpen || undefined}>
          {list.map((r) => (
            <article
              key={r.id}
              className="req-card card"
              data-open={(r.id === openId && !fade) || undefined}
              style={morph === r.id && openId !== r.id ? vtName(r.id) : undefined}
            >
              <div className="req-card-head">
                <h2 className="req-name">
                  <button
                    type="button"
                    id={`req-open-${r.id}`}
                    className="req-open"
                    onClick={() => open(r.id)}
                  >
                    {r.name}
                  </button>
                </h2>
                <StarButton r={r} onClick={() => star(r)} />
              </div>
              <p className="req-meta">
                <Pill tone={TONE[r.status]}>{LABEL[r.status]}</Pill>
                <time className="caption" dateTime={r.createdAt}>
                  {relTime(r.createdAt)}
                </time>
              </p>
              <p className="req-preview">{r.message}</p>
            </article>
          ))}
        </div>
      )}

      {current &&
        createPortal(
          <div
            ref={overlay}
            className="req-overlay"
            data-fade={fade || undefined}
            onPointerDown={(e) => (downOnScrim.current = e.target === e.currentTarget)}
            onClick={(e) => downOnScrim.current && e.target === e.currentTarget && close()}
          >
            <div
              ref={panel}
              role="dialog"
              aria-modal="true"
              aria-labelledby="req-focus-name"
              tabIndex={-1}
              className="req-focus card"
              style={morph === current.id ? vtName(current.id) : undefined}
            >
              <header className="req-focus-head">
                <div>
                  <p className="caption">
                    Received{' '}
                    <time dateTime={current.createdAt}>
                      {received.format(toDate(current.createdAt))}
                    </time>
                  </p>
                  <h2 id="req-focus-name" className="req-focus-name">
                    {current.name}
                  </h2>
                </div>
                <StarButton r={current} onClick={() => star(current)} />
                <button type="button" className="btn btn-icon" aria-label="Close" onClick={close}>
                  <X size={20} strokeWidth={1.5} aria-hidden="true" />
                </button>
              </header>

              <dl className="req-contact">
                <div>
                  <dt className="caption">Email</dt>
                  <dd>
                    <a className="link" href={`mailto:${current.email}`}>
                      {current.email}
                    </a>
                  </dd>
                </div>
                <div>
                  <dt className="caption">Phone</dt>
                  <dd>
                    <a className="link tabular" href={`tel:${current.phone}`}>
                      {current.phone}
                    </a>
                  </dd>
                </div>
              </dl>

              <p className="req-message">{current.message}</p>

              <SegmentedControl
                label="Status"
                options={STATUSES}
                value={current.status}
                onChange={(s) => setStatus(current, s)}
              />

              <div className="field req-notes">
                <label htmlFor="req-notes">Notes</label>
                <textarea
                  id="req-notes"
                  className="input"
                  rows={3}
                  maxLength={5000}
                  placeholder="Only you can see these."
                  value={current.notes ?? ''}
                  onChange={(e) => onNotes(current, e.target.value)}
                />
                <p className="caption req-save" aria-live="polite">
                  {{ '': '', saving: 'Saving…', saved: 'Saved', error: 'Not saved' }[saveState]}
                </p>
              </div>

              <div className="req-actions">
                <a
                  className="btn btn-primary"
                  href={`mailto:${current.email}?subject=${encodeURIComponent('Your private session request')}`}
                >
                  <Mail size={18} strokeWidth={1.5} aria-hidden="true" />
                  Reply
                </a>
                <a className="btn btn-secondary" href={`tel:${current.phone}`}>
                  <Phone size={18} strokeWidth={1.5} aria-hidden="true" />
                  Call
                </a>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() =>
                    navigator.clipboard.writeText(current.email).then(
                      () => toast('Email copied'),
                      () => toast('Couldn’t copy. Select the address instead.'),
                    )
                  }
                >
                  <Copy size={18} strokeWidth={1.5} aria-hidden="true" />
                  Copy email
                </button>
              </div>

              <p className="caption req-hint">
                <span className="tabular">
                  {pos + 1} of {order.length}
                </span>
                <span aria-hidden="true">
                  <kbd>←</kbd> <kbd>K</kbd> previous · <kbd>→</kbd> <kbd>J</kbd> next ·{' '}
                  <kbd>Esc</kbd> close
                </span>
                <span className="visually-hidden">
                  Left arrow or K for the previous request, right arrow or J for the next. Escape
                  closes.
                </span>
              </p>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

function StarButton({ r, onClick }: { r: Req; onClick: () => void }) {
  return (
    <button
      type="button"
      className="btn btn-icon req-star"
      aria-pressed={r.starred}
      aria-label={`Star ${r.name}`}
      onClick={onClick}
    >
      <Star
        size={20}
        strokeWidth={1.5}
        aria-hidden="true"
        fill={r.starred ? 'currentColor' : 'none'}
      />
    </button>
  );
}
