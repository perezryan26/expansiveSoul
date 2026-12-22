// Orders (SPEC §9.2 item 4): table, status filter, fulfil with tracking, Stripe links, CSV.
import { Download, ExternalLink, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useState, type SubmitEvent } from 'react';
import { createPortal } from 'react-dom';
import { CARRIERS, fulfillInput, trackingUrl } from '../../lib/adminSchemas';
import { formatMoney } from '../../lib/money';
import { fieldErrors } from '../../lib/schemas';
import Sheet from '../ui/Sheet';
import { toast } from '../ui/toast';
import { api, ApiError, downloadCsv, fmtDate, matches } from './api';
import type { SectionProps } from './sections';
import { Chips, Email, Empty, Loading, Pill } from './ui';
import './Tables.css';

type Status = 'paid' | 'fulfilled' | 'refunded' | 'attention';
interface Order {
  id: string;
  stripePaymentIntentId: string | null;
  email: string;
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  status: Status;
  receiptUrl: string | null;
  carrier: string | null;
  tracking: string | null;
  createdAt: string;
  fulfilledAt: string | null;
  items: { id: string; nameSnapshot: string; quantity: number }[];
}
type Data = { stripeTest: boolean; items: Order[] };

const STATUSES = ['attention', 'paid', 'fulfilled', 'refunded'] as const;
const STATUS = {
  attention: { label: 'Needs attention', tone: 'warn' },
  paid: { label: 'Paid', tone: 'accent' },
  fulfilled: { label: 'Fulfilled', tone: 'good' },
  refunded: { label: 'Refunded', tone: 'muted' },
} as const;

const orderNo = (id: string) => `#${id.slice(0, 8).toUpperCase()}`;
const dollars = (c: number) => (c / 100).toFixed(2);

export default function Orders({ query, tools, clearQuery }: SectionProps) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState<'all' | Status>('all');
  const [fulfilling, setFulfilling] = useState<Order | null>(null);

  const load = useCallback(() => {
    setError(false);
    api<Data>('/api/admin/orders').then(setData, () => setError(true));
  }, []);
  useEffect(load, [load]);

  const q = query.replace(/^\s*#/, '');
  const found = (data?.items ?? []).filter((o) =>
    matches(q, o.email, o.id.slice(0, 8), o.tracking, ...o.items.map((i) => i.nameSnapshot)),
  );
  const shown = filter === 'all' ? found : found.filter((o) => o.status === filter);
  const count = (n: number) => (data ? n : undefined);

  const saved = (item: Partial<Order> & { id: string }) => {
    setData(
      (d) => d && { ...d, items: d.items.map((o) => (o.id === item.id ? { ...o, ...item } : o)) },
    );
    setFulfilling(null);
    toast('Marked fulfilled. Shipping email sent.');
  };

  const exportCsv = () =>
    downloadCsv('orders', shown, [
      ['Order', (o) => orderNo(o.id)],
      ['Date', (o) => o.createdAt],
      ['Email', (o) => o.email],
      ['Items', (o) => o.items.map((i) => `${i.quantity} × ${i.nameSnapshot}`).join('; ')],
      ['Subtotal', (o) => dollars(o.subtotalCents)],
      ['Member discount', (o) => dollars(o.discountCents)],
      ['Shipping', (o) => dollars(o.shippingCents)],
      ['Tax', (o) => dollars(o.taxCents)],
      ['Total', (o) => dollars(o.totalCents)],
      ['Status', (o) => STATUS[o.status].label],
      ['Carrier', (o) => o.carrier],
      ['Tracking', (o) => o.tracking],
      ['Fulfilled', (o) => o.fulfilledAt],
    ]);

  let body;
  if (error)
    body = (
      <Empty
        title="Couldn’t load orders"
        body="Check your connection and try again."
        action={
          <button type="button" className="btn btn-secondary" onClick={load}>
            Try again
          </button>
        }
      />
    );
  else if (!data) body = <Loading rows={6} height={72} />;
  else if (!data.items.length)
    body = <Empty title="No orders yet" body="Orders appear here as soon as someone checks out." />;
  else if (!shown.length)
    body = (
      <Empty
        title="No matching orders"
        body="Try a different search or status."
        action={
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setFilter('all');
              clearQuery();
            }}
          >
            Clear filters
          </button>
        }
      />
    );
  else
    body = (
      <div className="table-wrap stack-rows">
        <table className="table tbl" style={{ ['--tbl-min' as string]: '920px' }}>
          <caption className="visually-hidden">Orders, newest first</caption>
          <thead>
            <tr>
              <th scope="col">Order</th>
              <th scope="col">Date</th>
              <th scope="col">Email</th>
              <th scope="col">Items</th>
              <th scope="col" className="num">
                Total
              </th>
              <th scope="col">Status</th>
              <th scope="col">
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((o) => {
              const no = orderNo(o.id);
              const track = o.carrier && o.tracking ? trackingUrl(o.carrier, o.tracking) : null;
              return (
                <tr key={o.id} data-attention={o.status === 'attention' || undefined}>
                  <th scope="row" className="tbl-mono">
                    {no}
                  </th>
                  <td className="tbl-nowrap" data-label="Date">
                    <time dateTime={o.createdAt}>{fmtDate(o.createdAt)}</time>
                  </td>
                  <td className="tbl-email" data-label="Email">
                    <Email value={o.email} />
                  </td>
                  <td data-label="Items">
                    <ul className="tbl-lines">
                      {o.items.map((i) => (
                        <li key={i.id}>
                          <span className="tabular">{i.quantity}</span> × {i.nameSnapshot}
                        </li>
                      ))}
                    </ul>
                  </td>
                  <td className="num" data-label="Total">
                    <strong>{formatMoney(o.totalCents)}</strong>
                    <span className="caption tbl-sub">
                      <span>Subtotal {formatMoney(o.subtotalCents)}</span>
                      {o.discountCents > 0 && <span>Member −{formatMoney(o.discountCents)}</span>}
                      <span>
                        Shipping {o.shippingCents ? formatMoney(o.shippingCents) : 'free'}
                      </span>
                      <span>Tax {formatMoney(o.taxCents)}</span>
                    </span>
                  </td>
                  <td className="stack-status">
                    <Pill tone={STATUS[o.status].tone}>
                      {o.status === 'attention' && (
                        <TriangleAlert size={12} strokeWidth={2} aria-hidden="true" />
                      )}
                      {STATUS[o.status].label}
                    </Pill>
                    {o.carrier && o.tracking && (
                      <span className="caption tbl-sub">
                        <span>
                          {o.carrier}{' '}
                          {track ? (
                            <a
                              className="link tabular"
                              href={track}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              {o.tracking}
                              <span className="visually-hidden"> (opens in a new tab)</span>
                            </a>
                          ) : (
                            <span className="tabular">{o.tracking}</span>
                          )}
                        </span>
                      </span>
                    )}
                  </td>
                  <td>
                    <div className="tbl-actions">
                      {(o.status === 'paid' || o.status === 'attention') && (
                        <button
                          type="button"
                          className="btn btn-secondary tbl-btn"
                          onClick={() => setFulfilling(o)}
                        >
                          Mark fulfilled<span className="visually-hidden"> {no}</span>
                        </button>
                      )}
                      {o.stripePaymentIntentId && (
                        <a
                          className="btn tbl-btn tbl-quiet"
                          href={`https://dashboard.stripe.com/${data.stripeTest ? 'test/' : ''}payments/${o.stripePaymentIntentId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Open in Stripe
                          <span className="visually-hidden"> {no} (opens in a new tab)</span>
                          <ExternalLink size={14} strokeWidth={1.5} aria-hidden="true" />
                        </a>
                      )}
                      {o.receiptUrl && (
                        <a
                          className="btn tbl-btn tbl-quiet"
                          href={o.receiptUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Receipt<span className="visually-hidden"> {no} (opens in a new tab)</span>
                        </a>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );

  return (
    <>
      {tools &&
        createPortal(
          <>
            <Chips
              label="Filter by status"
              options={[
                { value: 'all', label: 'All', count: count(found.length) },
                ...STATUSES.map((s) => ({
                  value: s,
                  label: STATUS[s].label,
                  count: count(found.filter((o) => o.status === s).length),
                })),
              ]}
              value={filter}
              onChange={setFilter}
            />
            <button
              type="button"
              className="btn btn-secondary tbl-btn"
              disabled={!shown.length}
              onClick={exportCsv}
            >
              <Download size={16} strokeWidth={1.5} aria-hidden="true" />
              Export CSV
            </button>
          </>,
          tools,
        )}
      {body}
      <Sheet open={!!fulfilling} onClose={() => setFulfilling(null)} label="Mark fulfilled">
        {fulfilling && (
          <FulfillForm
            key={fulfilling.id}
            order={fulfilling}
            onCancel={() => setFulfilling(null)}
            onSaved={saved}
            onStale={load}
          />
        )}
      </Sheet>
    </>
  );
}

function FulfillForm({
  order,
  onCancel,
  onSaved,
  onStale,
}: {
  order: Order;
  onCancel: () => void;
  onSaved: (item: Partial<Order> & { id: string }) => void;
  onStale: () => void;
}) {
  const [carrier, setCarrier] = useState<(typeof CARRIERS)[number]>(CARRIERS[0]);
  const [tracking, setTracking] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    const r = fulfillInput.safeParse({ carrier, tracking });
    if (!r.success) return setErrors(fieldErrors(r.error));
    setErrors({});
    setProblem('');
    setBusy(true);
    try {
      const { item } = await api<{ item: Partial<Order> & { id: string } }>(
        `/api/admin/orders/${order.id}`,
        {
          method: 'PATCH',
          body: r.data,
        },
      );
      onSaved(item);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'wrong_status') {
        setProblem(
          'This order is already fulfilled or refunded, so there’s nothing to ship. The list is refreshed.',
        );
        onStale();
      } else if (err instanceof ApiError && err.status === 400) setErrors(err.fields);
      else setProblem('That didn’t save. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="stack"
      style={{ ['--stack' as string]: 'var(--s-5)' }}
      onSubmit={submit}
      noValidate
    >
      <div>
        <h2 className="h3">Mark {orderNo(order.id)} fulfilled</h2>
        <p className="muted">We’ll email {order.email} that it shipped, with the tracking link.</p>
      </div>
      <div className="field">
        <label htmlFor="fulfill-carrier">Carrier</label>
        <select
          id="fulfill-carrier"
          className="input select"
          value={carrier}
          onChange={(e) => setCarrier(e.target.value as typeof carrier)}
        >
          {CARRIERS.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="fulfill-tracking">Tracking number</label>
        <input
          id="fulfill-tracking"
          className="input tabular"
          autoComplete="off"
          spellCheck={false}
          value={tracking}
          onChange={(e) => setTracking(e.target.value)}
          aria-invalid={!!errors.tracking || undefined}
          aria-describedby={errors.tracking ? 'fulfill-tracking-error' : undefined}
        />
        {errors.tracking && (
          <p id="fulfill-tracking-error" className="field-error">
            {errors.tracking}
          </p>
        )}
      </div>
      {problem && (
        <p className="small" role="alert">
          {problem}
        </p>
      )}
      <div className="sheet-actions">
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving…' : 'Mark fulfilled'}
        </button>
      </div>
    </form>
  );
}
