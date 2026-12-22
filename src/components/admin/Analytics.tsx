// Analytics (SPEC §9.2 item 7). The server aggregates in SQL; this only lays out and draws.
import './Analytics.css';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { formatMoney } from '../../lib/money';
import type { AnalyticsReport, COURSE_STEPS, STORE_STEPS } from '../../server/report';
import SegmentedControl from '../ui/SegmentedControl';
import { api, matches } from './api';
import DailyChart from './DailyChart';
import type { SectionProps } from './sections';
import { Empty } from './ui';

type Preset = '7' | '30' | '90' | 'custom';
const PRESETS = [
  { value: '7', label: '7d' },
  { value: '30', label: '30d' },
  { value: '90', label: '90d' },
  { value: 'custom', label: 'Custom' },
] as const satisfies readonly { value: Preset; label: string }[];

const STEP: Record<(typeof STORE_STEPS)[number] | (typeof COURSE_STEPS)[number], string> = {
  shop_view: 'Shop views',
  product_quickview: 'Quick-looks',
  add_to_cart: 'Added to bag',
  checkout_start: 'Checkouts',
  purchase: 'Purchases',
  course_preview_view: 'Preview views',
  course_checkout_start: 'Checkouts',
  course_purchase: 'Purchases',
};

const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
/** "7d" = today (UTC) and the n-1 days before. */
const lastDays = (n: number) => ({ from: iso(Date.now() - (n - 1) * DAY), to: iso(Date.now()) });
const int = new Intl.NumberFormat('en-US');
const pct = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
const span = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });

export default function Analytics({ query, tools }: SectionProps) {
  const [preset, setPreset] = useState<Preset>('30');
  const [custom, setCustom] = useState(() => lastDays(30));
  const { from, to } = preset === 'custom' ? custom : lastDays(Number(preset));
  const days = (Date.parse(to) - Date.parse(from)) / DAY + 1;
  const bad = !(days >= 1 && days <= 366);

  const [report, setReport] = useState<AnalyticsReport | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [shown, setShown] = useState('');
  const [attempt, setAttempt] = useState(0);
  const range = bad ? '' : span.formatRange(Date.parse(from), Date.parse(to));
  useEffect(() => {
    if (bad) return;
    let live = true;
    setStatus('loading');
    api<{ report: AnalyticsReport }>(`/api/admin/analytics?from=${from}&to=${to}`).then(
      (d) => {
        if (!live) return;
        setReport(d.report);
        setShown(range);
        setStatus('ready');
      },
      () => live && setStatus('error'),
    );
    return () => {
      live = false;
    };
  }, [from, to, bad, range, attempt]);
  const retry = () => setAttempt((n) => n + 1);
  // An invalid custom range skips the fetch, so it never counts as loading.
  const loading = status === 'loading' && !bad;

  const toolbar =
    tools &&
    createPortal(
      <div className="an-range">
        <SegmentedControl
          label="Date range"
          options={PRESETS}
          value={preset}
          onChange={(v) => {
            if (v === 'custom') setCustom({ from, to });
            setPreset(v);
          }}
        />
        {preset === 'custom' && (
          <>
            <label className="an-date">
              From
              <input
                type="date"
                className="input"
                value={custom.from}
                max={custom.to}
                onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))}
              />
            </label>
            <label className="an-date">
              To
              <input
                type="date"
                className="input"
                value={custom.to}
                min={custom.from}
                onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))}
              />
            </label>
            {bad && (
              <span className="field-error" role="alert">
                Choose up to 366 days, start before end.
              </span>
            )}
          </>
        )}
      </div>,
      tools,
    );

  if (!report) {
    return (
      <>
        {toolbar}
        {status === 'error' ? (
          <Empty
            title="Analytics didn’t load"
            body="Check your connection and try again."
            action={
              <button type="button" className="btn btn-secondary" onClick={retry}>
                Try again
              </button>
            }
          />
        ) : (
          <Skeleton />
        )}
      </>
    );
  }

  const { funnel: f, store: s, course: c } = report;
  const lessons = c.lessons.filter((l) => matches(query, l.title, l.id));
  return (
    <div className="analytics" data-stale={loading || undefined} aria-busy={loading}>
      {toolbar}
      <p className="visually-hidden" role="status">
        {loading ? 'Loading analytics…' : status === 'ready' ? `Showing ${shown}` : ''}
      </p>
      <div className="an-head">
        <p className="caption">{shown} · UTC days</p>
        {status === 'error' && (
          <p className="an-error" role="alert">
            <span className="field-error">Couldn’t refresh. Showing the last range.</span>
            <button type="button" className="btn btn-secondary" onClick={retry}>
              Try again
            </button>
          </p>
        )}
      </div>

      <section className="an-section" aria-labelledby="an-funnel">
        <h2 className="an-h" id="an-funnel">
          Funnel
        </h2>
        <dl className="an-tiles">
          <Tile label="Unique sessions" value={int.format(f.sessions)} />
          <Tile label="Session requests" value={int.format(f.requests)} />
          <Tile
            label="Conversion rate"
            value={pct.format(f.conversion)}
            note="requests per session"
          />
          <Tile label="Newsletter signups" value={int.format(f.newsletter)} />
          <Tile label="Event link clicks" value={int.format(f.eventClicks)} />
          <Tile
            label="Breath interaction"
            value={pct.format(f.breathRate)}
            note="of landing sessions"
          />
          <Tile label="Form starts" value={int.format(f.formStarts)} note="sessions" />
          <Tile label="Form submits" value={int.format(f.formSubmits)} note="sessions" />
        </dl>
        <DailyChart daily={report.daily} />
      </section>

      <section className="an-section" aria-labelledby="an-store">
        <h2 className="an-h" id="an-store">
          Store
        </h2>
        <dl className="an-tiles">
          <Tile label="Orders" value={int.format(s.orders)} />
          <Tile label="Revenue" value={formatMoney(s.revenueCents)} />
          <Tile label="Average order" value={formatMoney(s.aovCents)} />
          <Tile
            label="Member orders"
            value={int.format(s.memberOrders)}
            note={`${int.format(s.orders - s.memberOrders)} non-member`}
          />
        </dl>
        <Steps title="Store funnel" steps={s.steps} />
      </section>

      <section className="an-section" aria-labelledby="an-course">
        <h2 className="an-h" id="an-course">
          Course
        </h2>
        <dl className="an-tiles">
          <Tile label="Course purchases" value={int.format(c.purchases)} />
          <Tile label="Breath exercises completed" value={int.format(c.breathCompletions)} />
        </dl>
        <Steps title="Course funnel" steps={c.steps} />
        {/* Focusable so keyboard users can scroll it sideways on small screens. */}
        <div className="table-wrap stack-rows" tabIndex={0} role="region" aria-label="Lessons">
          <table className="table">
            <caption className="an-card-title">Lessons</caption>
            <thead>
              <tr>
                <th scope="col">Lesson</th>
                <th scope="col" className="num">
                  Starts
                </th>
                <th scope="col" className="num">
                  Completions
                </th>
                <th scope="col" className="num">
                  Completion
                </th>
                <th scope="col">Most common drop-off</th>
              </tr>
            </thead>
            <tbody>
              {lessons.map((l) => (
                <tr key={l.id}>
                  <th scope="row">{l.title}</th>
                  <td className="num" data-label="Starts">
                    {int.format(l.starts)}
                  </td>
                  <td className="num" data-label="Completions">
                    {int.format(l.completes)}
                  </td>
                  <td className="num" data-label="Completion">
                    {l.starts ? pct.format(l.completes / l.starts) : '—'}
                  </td>
                  <td data-label="Most common drop-off">
                    {l.dropOff ? (
                      <code className="an-block">{l.dropOff}</code>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
              {!lessons.length && (
                <tr>
                  <td colSpan={5} className="muted">
                    No lessons match “{query}”.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="an-tile card">
      <dt>{label}</dt>
      <dd className="an-value tabular">{value}</dd>
      {note && <dd className="caption">{note}</dd>}
    </div>
  );
}

/** Funnel steps as horizontal bars: sessions per step and share of the first step. */
function Steps({
  title,
  steps,
}: {
  title: string;
  steps: { type: keyof typeof STEP; sessions: number }[];
}) {
  const first = steps[0]?.sessions ?? 0;
  const max = Math.max(1, ...steps.map((x) => x.sessions));
  return (
    <div className="table-wrap" tabIndex={0} role="region" aria-label={title}>
      <table className="table an-steps">
        <caption className="an-card-title">{title}</caption>
        <thead>
          <tr>
            <th scope="col">Step</th>
            <th scope="col" className="num">
              Sessions
            </th>
            <th scope="col" className="num">
              Of first step
            </th>
          </tr>
        </thead>
        <tbody>
          {steps.map((x) => (
            <tr key={x.type}>
              <th scope="row">{STEP[x.type]}</th>
              <td className="num">
                <span className="an-bar-cell">
                  <span className="an-track" aria-hidden="true">
                    <span className="an-bar" style={{ width: `${(x.sessions / max) * 100}%` }} />
                  </span>
                  {int.format(x.sessions)}
                </span>
              </td>
              <td className="num">{first ? pct.format(x.sessions / first) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** First load: the same blocks as the report, so nothing shifts when it arrives. */
function Skeleton() {
  return (
    <div className="analytics">
      <p className="visually-hidden" role="status">
        Loading analytics…
      </p>
      <div className="an-head">
        <div className="skeleton" style={{ height: 18, width: 200 }} />
      </div>
      <div className="an-section">
        <div className="skeleton" style={{ height: 24, width: 96 }} />
        <div className="an-tiles">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="skeleton an-tile-sk" />
          ))}
        </div>
        <div className="skeleton" style={{ height: 440, borderRadius: 'var(--radius-card)' }} />
      </div>
    </div>
  );
}
