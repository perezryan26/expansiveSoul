// Subscribers (SPEC §9.2 item 6): newsletter list, filter, manual unsubscribe, CSV.
import { Download } from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { api, downloadCsv, fmtDate, matches, optimistic, useList } from './api';
import type { SectionProps } from './sections';
import { Chips, Email, Empty, Loading, Pill, useConfirm } from './ui';
import './Tables.css';

type Status = 'subscribed' | 'unsubscribed';
interface Subscriber {
  id: string;
  email: string;
  status: Status;
  source: string;
  createdAt: string;
}

export default function Subscribers({ query, tools, clearQuery }: SectionProps) {
  const { items, setItems, error, reload } = useList<Subscriber>('/api/admin/subscribers');
  const [filter, setFilter] = useState<'all' | Status>('all');
  const [confirm, ask] = useConfirm();

  const found = (items ?? []).filter((s) => matches(query, s.email, s.source));
  const subscribed = found.filter((s) => s.status === 'subscribed');
  const shown = filter === 'all' ? found : found.filter((s) => s.status === filter);
  const count = (n: number) => (items ? n : undefined);

  const setStatus = (id: string, status: Status) =>
    setItems((l) => l && l.map((s) => (s.id === id ? { ...s, status } : s)));

  const unsubscribe = (s: Subscriber) =>
    ask({
      title: `Unsubscribe ${s.email}?`,
      body: 'They’ll stop getting the newsletter. This can’t be undone here: subscribing again has to be their own choice, through the signup form.',
      action: 'Unsubscribe',
      run: () =>
        void optimistic({
          apply: () => setStatus(s.id, 'unsubscribed'),
          revert: () => setStatus(s.id, 'subscribed'),
          send: () =>
            api(`/api/admin/subscribers/${s.id}`, {
              method: 'PATCH',
              body: { status: 'unsubscribed' },
            }),
          message: `Unsubscribed ${s.email}.`,
        }),
    });

  const exportCsv = () =>
    downloadCsv('subscribers', shown, [
      ['Email', (s) => s.email],
      ['Status', (s) => s.status],
      ['Source', (s) => s.source],
      ['Subscribed', (s) => s.createdAt],
    ]);

  let body;
  if (error)
    body = (
      <Empty
        title="Couldn’t load subscribers"
        body="Check your connection and try again."
        action={
          <button type="button" className="btn btn-secondary" onClick={reload}>
            Try again
          </button>
        }
      />
    );
  else if (!items) body = <Loading rows={8} height={52} />;
  else if (!items.length)
    body = (
      <Empty title="No subscribers yet" body="Newsletter signups from the site appear here." />
    );
  else if (!shown.length)
    body = (
      <Empty
        title="No matching subscribers"
        body="Try a different search or filter."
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
        <table className="table tbl" style={{ ['--tbl-min' as string]: '640px' }}>
          <caption className="visually-hidden">Newsletter subscribers, newest first</caption>
          <thead>
            <tr>
              <th scope="col">Email</th>
              <th scope="col">Status</th>
              <th scope="col">Source</th>
              <th scope="col">Date</th>
              <th scope="col">
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((s) => (
              <tr key={s.id}>
                <th scope="row" className="tbl-email">
                  <Email value={s.email} />
                </th>
                <td className="stack-status">
                  {s.status === 'subscribed' ? (
                    <Pill tone="good">Subscribed</Pill>
                  ) : (
                    <Pill tone="muted">Unsubscribed</Pill>
                  )}
                </td>
                <td data-label="Source">{s.source}</td>
                <td className="tbl-nowrap" data-label="Date">
                  <time dateTime={s.createdAt}>{fmtDate(s.createdAt)}</time>
                </td>
                <td>
                  <div className="tbl-actions">
                    {s.status === 'subscribed' && (
                      <button
                        type="button"
                        className="btn btn-secondary tbl-btn"
                        onClick={() => unsubscribe(s)}
                      >
                        Unsubscribe<span className="visually-hidden"> {s.email}</span>
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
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
                { value: 'subscribed', label: 'Subscribed', count: count(subscribed.length) },
                {
                  value: 'unsubscribed',
                  label: 'Unsubscribed',
                  count: count(found.length - subscribed.length),
                },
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
      {confirm}
    </>
  );
}
