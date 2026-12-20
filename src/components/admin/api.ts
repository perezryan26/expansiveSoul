// Admin client helpers: JSON fetch, list loading, CSV, formatting.
import { useCallback, useEffect, useState } from 'react';
import { toast } from '../ui/toast';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    /** Per-field messages from the server's zod check. */
    public fields: Record<string, string> = {},
  ) {
    super(code);
  }
}

/** JSON in, JSON out. Throws ApiError on a non-2xx answer. */
export async function api<T = { ok: true }>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const res = await fetch(path, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: init.body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    credentials: 'same-origin',
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    fields?: Record<string, string>;
  };
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'server_error', data.fields);
  return data as T;
}

/** Load `{ items }` from a GET endpoint. Dates arrive as ISO strings or epoch ms. */
export function useList<T>(path: string) {
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState(false);
  const reload = useCallback(() => {
    setError(false);
    api<{ items: T[] }>(path).then(
      (d) => setItems(d.items),
      () => setError(true),
    );
  }, [path]);
  useEffect(reload, [reload]);
  return { items, setItems, error, reload };
}

/**
 * Optimistic edit: apply locally, send, roll back (with a toast) if it fails.
 * Pass `undo` to offer Undo in the confirmation toast.
 */
export async function optimistic(o: {
  apply: () => void;
  revert: () => void;
  send: () => Promise<unknown>;
  message?: string;
  undo?: () => void;
}) {
  o.apply();
  try {
    await o.send();
    if (o.message) toast(o.message, o.undo && { label: 'Undo', onClick: o.undo });
  } catch {
    o.revert();
    toast('That didn’t save. Please try again.');
  }
}

/** Download rows as CSV (RFC 4180 quoting; formula-leading cells defused for spreadsheets). */
export function downloadCsv<T>(
  name: string,
  rows: T[],
  columns: [header: string, value: (r: T) => unknown][],
) {
  const cell = (v: unknown) => {
    let s = v instanceof Date ? v.toISOString() : String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [
    columns.map(([h]) => cell(h)),
    ...rows.map((r) => columns.map(([, f]) => cell(f(r)))),
  ]
    .map((line) => line.join(','))
    .join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `${name}-${new Date().toLocaleDateString('en-CA')}.csv`; // local YYYY-MM-DD
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export const toDate = (v: string | number | Date) => (v instanceof Date ? v : new Date(v));

const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
/** "3 hours ago", "yesterday", then a date. */
export function relTime(v: string | number | Date, now = Date.now()) {
  const s = Math.round((toDate(v).getTime() - now) / 1000);
  const a = Math.abs(s);
  if (a < 60) return 'just now';
  if (a < 3600) return rtf.format(Math.round(s / 60), 'minute');
  if (a < 86_400) return rtf.format(Math.round(s / 3600), 'hour');
  if (a < 7 * 86_400) return rtf.format(Math.round(s / 86_400), 'day');
  return fmtDate(v);
}

export const fmtDate = (v: string | number | Date) =>
  new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' }).format(toDate(v));

/** Case-insensitive match of `query` against any of the given fields. */
export const matches = (query: string, ...fields: (string | null | undefined)[]) => {
  const q = query.trim().toLowerCase();
  return !q || fields.some((f) => f?.toLowerCase().includes(q));
};
