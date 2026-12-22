// Users (SPEC §9.2 item 5): sign-ups, paid access, course progress; grant/revoke comps.
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { MEMBER_DISCOUNT_PCT } from '../../config';
import { api, fmtDate, matches, optimistic } from './api';
import type { SectionProps } from './sections';
import { Chips, Email, Empty, Loading, Pill, useConfirm } from './ui';
import './Tables.css';

type Access = 'stripe' | 'comp' | null;
interface User {
  id: string;
  email: string;
  createdAt: string;
  access: Access;
  completed: number;
}
type Data = { lessons: number; items: User[] };
type Filter = 'all' | 'paid' | 'free';

export default function Users({ query, tools, clearQuery }: SectionProps) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [confirm, ask] = useConfirm();

  const load = useCallback(() => {
    setError(false);
    api<Data>('/api/admin/users').then(setData, () => setError(true));
  }, []);
  useEffect(load, [load]);

  const found = (data?.items ?? []).filter((u) => matches(query, u.email));
  const paid = found.filter((u) => u.access);
  const shown =
    filter === 'all' ? found : filter === 'paid' ? paid : found.filter((u) => !u.access);
  const count = (n: number) => (data ? n : undefined);

  const setAccess = (id: string, access: Access) =>
    setData((d) => d && { ...d, items: d.items.map((u) => (u.id === id ? { ...u, access } : u)) });
  const send = (id: string, paid: boolean) =>
    api(`/api/admin/users/${id}`, { method: 'PATCH', body: { paid } });

  const grant = (u: User) =>
    optimistic({
      apply: () => setAccess(u.id, 'comp'),
      revert: () => setAccess(u.id, u.access),
      send: () => send(u.id, true),
      message: `Access granted to ${u.email}.`,
      undo: () =>
        void optimistic({
          apply: () => setAccess(u.id, u.access),
          revert: () => setAccess(u.id, 'comp'),
          send: () => send(u.id, false),
          message: 'Access removed.',
        }),
    });

  const revoke = (u: User) =>
    ask({
      title: `Revoke access for ${u.email}?`,
      body: `They lose the course and the ${MEMBER_DISCOUNT_PCT}% member discount right away. If they bought access, refunding them in Stripe is usually better: the refund revokes access automatically.`,
      action: 'Revoke access',
      run: () =>
        void optimistic({
          apply: () => setAccess(u.id, null),
          revert: () => setAccess(u.id, u.access),
          send: () => send(u.id, false),
          message: 'Access revoked.',
        }),
    });

  let body;
  if (error)
    body = (
      <Empty
        title="Couldn’t load users"
        body="Check your connection and try again."
        action={
          <button type="button" className="btn btn-secondary" onClick={load}>
            Try again
          </button>
        }
      />
    );
  else if (!data) body = <Loading rows={8} height={52} />;
  else if (!data.items.length)
    body = <Empty title="No users yet" body="People appear here after they first sign in." />;
  else if (!shown.length)
    body = (
      <Empty
        title="No matching users"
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
        <table className="table tbl" style={{ ['--tbl-min' as string]: '720px' }}>
          <caption className="visually-hidden">Users, newest first</caption>
          <thead>
            <tr>
              <th scope="col">Email</th>
              <th scope="col">Signed up</th>
              <th scope="col">Access</th>
              <th scope="col">Course progress</th>
              <th scope="col">
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((u) => {
              const pct = data.lessons ? Math.round((u.completed / data.lessons) * 100) : 0;
              return (
                <tr key={u.id}>
                  <th scope="row" className="tbl-email">
                    <Email value={u.email} />
                  </th>
                  <td className="tbl-nowrap" data-label="Signed up">
                    <time dateTime={u.createdAt}>{fmtDate(u.createdAt)}</time>
                  </td>
                  <td className="stack-status">
                    {u.access ? (
                      <Pill tone="accent">Paid · {u.access === 'stripe' ? 'Stripe' : 'Comp'}</Pill>
                    ) : (
                      <Pill tone="muted">Free</Pill>
                    )}
                  </td>
                  <td data-label="Course progress">
                    <span className="tbl-progress">
                      <span className="tbl-bar" aria-hidden="true">
                        <span style={{ transform: `scaleX(${pct / 100})` }} />
                      </span>
                      <span className="tabular">
                        {pct}%
                        <span className="visually-hidden">
                          , {u.completed} of {data.lessons} lessons completed
                        </span>
                      </span>
                    </span>
                  </td>
                  <td>
                    <div className="tbl-actions">
                      {u.access ? (
                        <button
                          type="button"
                          className="btn btn-secondary tbl-btn"
                          onClick={() => revoke(u)}
                        >
                          Revoke access<span className="visually-hidden"> for {u.email}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-secondary tbl-btn"
                          onClick={() => void grant(u)}
                        >
                          Grant access<span className="visually-hidden"> to {u.email}</span>
                        </button>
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
          <Chips
            label="Filter by access"
            options={[
              { value: 'all', label: 'All', count: count(found.length) },
              { value: 'paid', label: 'Paid', count: count(paid.length) },
              { value: 'free', label: 'Free', count: count(found.length - paid.length) },
            ]}
            value={filter}
            onChange={setFilter}
          />,
          tools,
        )}
      {body}
      {confirm}
    </>
  );
}
