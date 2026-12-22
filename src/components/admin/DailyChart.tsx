// Daily sessions, requests and orders (SPEC §9.2). Two synced uPlot panels, not one dual-axis chart:
// sessions run ~40x the other two, which would flatten them on a shared scale.
import { useEffect, useRef } from 'react';
import type uPlot from 'uplot';
import type { AnalyticsReport } from '../../server/report';

type Daily = AnalyticsReport['daily'];
type Key = 'sessions' | 'requests' | 'orders';

/** Fixed slot per series (colors in Analytics.css, validated for both themes). */
const SERIES: Record<Key, { label: string; color: string }> = {
  sessions: { label: 'Sessions', color: '--series-1' },
  requests: { label: 'Session requests', color: '--series-2' },
  orders: { label: 'Orders', color: '--series-3' },
};
const TOP: Key[] = ['sessions'];
const BOTTOM: Key[] = ['requests', 'orders'];

const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const int = new Intl.NumberFormat('en-US');
const compact = new Intl.NumberFormat('en-US', { notation: 'compact' });
const fmtDay = (s: number) => day.format(s * 1000);
const D = 86_400;
const Y_INCRS = [
  1, 2, 5, 10, 20, 50, 100, 200, 500, 1e3, 2e3, 5e3, 1e4, 2e4, 5e4, 1e5, 2e5, 5e5, 1e6,
];

/** Text alternative: each series' range and peak. */
function summary(d: Daily, keys: Key[]) {
  const span = d.days.length ? `${fmtDay(d.days[0])} to ${fmtDay(d.days[d.days.length - 1])}` : '';
  return `Daily ${keys.map((k) => SERIES[k].label.toLowerCase()).join(' and ')}, ${span}. ${keys
    .map((k) => {
      const max = Math.max(0, ...d[k]);
      return `${SERIES[k].label} peak ${int.format(max)}${max ? ` on ${fmtDay(d.days[d[k].indexOf(max)])}` : ''}.`;
    })
    .join(' ')}`;
}

function Plot({ daily, keys, height }: { daily: Daily; keys: Key[]; height: number }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let U: typeof uPlot | undefined;
    let u: uPlot | undefined;
    let dead = false;

    // Colors are read at draw time, so a theme switch just redraws.
    const draw = () => {
      if (!U) return;
      const Plot = U;
      u?.destroy();
      const css = getComputedStyle(el);
      const v = (p: string) => css.getPropertyValue(p).trim();
      const axis = {
        stroke: v('--text-muted'),
        font: `12px ${css.fontFamily}`,
        grid: { stroke: v('--border-strong'), width: 1 },
        ticks: { show: false },
      };
      u = new Plot(
        {
          width: el.clientWidth,
          height,
          tzDate: (ts) => Plot.tzDate(new Date(ts * 1000), 'Etc/UTC'),
          cursor: {
            sync: { key: 'admin-daily' },
            y: false,
            drag: { x: false, y: false },
            points: { size: 8 },
          },
          scales: {
            x: { time: true, range: (_u, a, b) => (a === b ? [a - D / 2, b + D / 2] : [a, b]) },
            y: { range: (_u, _a, b) => [0, Math.max(4, Math.ceil(b * 1.1))] },
          },
          axes: [
            {
              ...axis,
              space: 64,
              incrs: [1, 2, 7, 14, 28, 56].map((n) => n * D),
              values: (_u, s) => s.map(fmtDay),
            },
            {
              ...axis,
              size: 48,
              incrs: Y_INCRS,
              values: (_u, s) => s.map((n) => compact.format(n)),
            },
          ],
          series: [
            { label: 'Day', value: (_u, s) => (s == null ? '—' : fmtDay(s)) },
            ...keys.map((k) => ({
              label: SERIES[k].label,
              stroke: v(SERIES[k].color),
              width: 2,
              points: { show: false },
              value: (_u: uPlot, n: number | null) => (n == null ? '—' : int.format(n)),
            })),
          ],
        },
        [daily.days, ...keys.map((k) => daily[k])],
        el,
      );
    };

    // Lazy: uPlot only downloads when this section renders.
    Promise.all([import('uplot'), import('uplot/dist/uPlot.min.css')]).then(([m]) => {
      if (dead) return;
      U = m.default;
      draw();
    });
    const ro = new ResizeObserver(() => u?.setSize({ width: el.clientWidth, height }));
    ro.observe(el);
    const mo = new MutationObserver(draw);
    mo.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    return () => {
      dead = true;
      ro.disconnect();
      mo.disconnect();
      u?.destroy();
    };
  }, [daily, keys, height]);

  return <div ref={ref} className="an-plot" role="img" aria-label={summary(daily, keys)} />;
}

export default function DailyChart({ daily }: { daily: Daily }) {
  return (
    <figure className="an-daily card">
      <figcaption className="an-card-title">Daily</figcaption>
      <Plot daily={daily} keys={TOP} height={170} />
      <Plot daily={daily} keys={BOTTOM} height={150} />
      <details className="an-data">
        <summary>Show daily numbers</summary>
        <div className="table-wrap" tabIndex={0} role="region" aria-label="Daily numbers">
          <table className="table an-days">
            <thead>
              <tr>
                <th scope="col">Day (UTC)</th>
                {[...TOP, ...BOTTOM].map((k) => (
                  <th key={k} scope="col" className="num">
                    {SERIES[k].label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {daily.days.map((d, i) => (
                <tr key={d}>
                  <th scope="row">{fmtDay(d)}</th>
                  {[...TOP, ...BOTTOM].map((k) => (
                    <td key={k} className="num">
                      {int.format(daily[k][i] ?? 0)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
