// Admin → Events (SPEC §9.2 item 2): upcoming/past lists, publish toggle, duplicate,
// delete, and a sheet editor with a live landing-card preview.
import { Copy, ImagePlus, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type SubmitEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { eventInput, type EventInput } from '../../lib/adminSchemas';
import { fieldErrors } from '../../lib/schemas';
import { utcToZoned, zonedToUtc } from '../../lib/time';
import ProgressRing from '../ui/ProgressRing';
import SegmentedControl from '../ui/SegmentedControl';
import Sheet from '../ui/Sheet';
import { toast } from '../ui/toast';
import { api, ApiError, matches, optimistic, toDate, useList } from './api';
import DateTimeField from './DateTimeField';
import { uploadImage } from './imageUpload';
import type { SectionProps } from './sections';
import { Empty, Loading, Pill, useConfirm } from './ui';
import './Events.css';

interface Ev {
  id: string;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  venueName: string;
  address: string;
  city: string;
  priceText: string | null;
  linkUrl: string | null;
  imageUrl: string | null;
  status: 'draft' | 'published';
}
type Form = Omit<EventInput, 'startsAt' | 'endsAt' | 'priceText' | 'linkUrl' | 'imageUrl'> & {
  start: string;
  end: string;
  priceText: string;
  linkUrl: string;
  imageUrl: string;
};

type TextKey = Exclude<keyof Form & keyof EventInput, 'status'>;

const ms = (v: string) => toDate(v).getTime();
const LOCAL_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const ZONES = Intl.supportedValuesOf('timeZone');

const toInput = (e: Ev): EventInput => ({ ...e, startsAt: ms(e.startsAt), endsAt: ms(e.endsAt) });
const toForm = (e: Ev): Form => ({
  ...e,
  start: utcToZoned(ms(e.startsAt), e.timezone),
  end: utcToZoned(ms(e.endsAt), e.timezone),
  priceText: e.priceText ?? '',
  linkUrl: e.linkUrl ?? '',
  imageUrl: e.imageUrl ?? '',
});
const fromForm = (f: Form): EventInput => ({
  title: f.title,
  description: f.description,
  startsAt: f.start ? zonedToUtc(f.start, f.timezone) : NaN,
  endsAt: f.end ? zonedToUtc(f.end, f.timezone) : NaN,
  timezone: f.timezone,
  venueName: f.venueName,
  address: f.address,
  city: f.city,
  priceText: f.priceText.trim() || null,
  linkUrl: f.linkUrl.trim() || null,
  imageUrl: f.imageUrl || null,
  status: f.status,
});
const BLANK: Form = {
  title: '',
  description: '',
  start: '',
  end: '',
  timezone: LOCAL_ZONE,
  venueName: '',
  address: '',
  city: '',
  priceText: '',
  linkUrl: '',
  imageUrl: '',
  status: 'draft',
};

/** Day and time range in the event's own zone (same format as the landing card). */
function when(start: number, end: number, timeZone: string, year = false) {
  if (Number.isNaN(start)) return { day: 'Date', time: 'Time', month: '', date: '' };
  const d = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone, ...o });
  const t = d({ hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  return {
    day: d({
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      ...(year && { year: 'numeric' }),
    }).format(start),
    time: end > start ? t.formatRange(start, end) : t.format(start),
    month: d({ month: 'short' }).format(start),
    date: d({ day: 'numeric' }).format(start),
  };
}

export default function Events({ query, tools }: SectionProps) {
  const { items, setItems, error, reload } = useList<Ev>('/api/admin/events');
  const [editing, setEditing] = useState<{ ev?: Ev; n: number } | null>(null);
  const [open, setOpen] = useState(false);
  const [confirmEl, ask] = useConfirm();
  // The open editor reports whether its form changed; closing then asks before discarding.
  const dirty = useRef(false);
  const close = () =>
    dirty.current
      ? ask({
          title: 'Discard changes?',
          body: `Your changes to this event haven’t been saved.`,
          action: 'Discard',
          run: () => setOpen(false),
        })
      : setOpen(false);

  const edit = (ev?: Ev) => {
    setEditing({ ev, n: Date.now() });
    setOpen(true);
  };
  const upsert = (ev: Ev) =>
    setItems(
      (xs) =>
        xs &&
        (xs.some((x) => x.id === ev.id) ? xs.map((x) => (x.id === ev.id ? ev : x)) : [ev, ...xs]),
    );
  const setStatus = (id: string, status: Ev['status']) =>
    setItems((xs) => xs && xs.map((x) => (x.id === id ? { ...x, status } : x)));

  const togglePublish = (e: Ev) => {
    const next = e.status === 'published' ? 'draft' : 'published';
    const send = (status: Ev['status']) =>
      api(`/api/admin/events/${e.id}`, { method: 'PUT', body: { ...toInput(e), status } });
    optimistic({
      apply: () => setStatus(e.id, next),
      revert: () => setStatus(e.id, e.status),
      send: () => send(next),
      message: next === 'published' ? `Published “${e.title}”.` : `Moved “${e.title}” to drafts.`,
      undo: () =>
        optimistic({
          apply: () => setStatus(e.id, e.status),
          revert: () => setStatus(e.id, next),
          send: () => send(e.status),
        }),
    });
  };

  const duplicate = async (e: Ev) => {
    try {
      const { item } = await api<{ item: Ev }>('/api/admin/events', {
        body: { ...toInput(e), title: `${e.title} (copy)`, status: 'draft' },
      });
      upsert(item);
      toast('Duplicated as a draft.', { label: 'Edit', onClick: () => edit(item) });
    } catch {
      toast('That didn’t duplicate. Please try again.');
    }
  };

  const remove = (e: Ev) =>
    ask({
      title: `Delete “${e.title}”?`,
      body: 'It leaves the site right away. This can’t be undone.',
      action: 'Delete',
      run: () => {
        const before = items;
        optimistic({
          apply: () => setItems((xs) => xs && xs.filter((x) => x.id !== e.id)),
          revert: () => setItems(before),
          send: () => api(`/api/admin/events/${e.id}`, { method: 'DELETE' }),
          message: 'Event deleted.',
        });
      },
    });

  const now = Date.now();
  const shown = (items ?? []).filter((e) => matches(query, e.title, e.venueName, e.city));
  const upcoming = shown
    .filter((e) => ms(e.endsAt) > now)
    .sort((a, b) => ms(a.startsAt) - ms(b.startsAt));
  const past = shown
    .filter((e) => ms(e.endsAt) <= now)
    .sort((a, b) => ms(b.startsAt) - ms(a.startsAt));

  const newButton = (
    <button type="button" className="btn btn-primary" onClick={() => edit()}>
      <Plus size={18} strokeWidth={1.5} aria-hidden="true" />
      New event
    </button>
  );

  const group = (title: string, list: Ev[]) =>
    list.length > 0 && (
      <section className="ev-group" aria-labelledby={`ev-${title}`}>
        <h2 className="ev-group-title" id={`ev-${title}`}>
          {title} <span className="caption muted tabular">{list.length}</span>
        </h2>
        <ul className="ev-list card">
          {list.map((e) => {
            const w = when(ms(e.startsAt), ms(e.endsAt), e.timezone, true);
            const published = e.status === 'published';
            return (
              <li key={e.id} className="ev-row">
                <span className="ev-tile" aria-hidden="true">
                  <span>{w.month}</span>
                  <span className="ev-tile-date tabular">{w.date}</span>
                </span>
                <div className="ev-main">
                  <p className="ev-title">{e.title}</p>
                  <p className="small muted tabular">
                    {w.day} · {w.time}
                  </p>
                  <p className="small muted">
                    {e.venueName} · {e.city}
                  </p>
                </div>
                <Pill tone={published ? 'good' : 'muted'}>{published ? 'Published' : 'Draft'}</Pill>
                <div className="ev-actions">
                  <label className="switch" title={published ? 'Unpublish' : 'Publish'}>
                    <input
                      type="checkbox"
                      role="switch"
                      checked={published}
                      onChange={() => togglePublish(e)}
                    />
                    <span className="visually-hidden">Published: {e.title}</span>
                  </label>
                  <button
                    type="button"
                    className="btn btn-icon"
                    aria-label={`Edit ${e.title}`}
                    onClick={() => edit(e)}
                  >
                    <Pencil size={18} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="btn btn-icon"
                    aria-label={`Duplicate ${e.title}`}
                    onClick={() => duplicate(e)}
                  >
                    <Copy size={18} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="btn btn-icon ev-delete"
                    aria-label={`Delete ${e.title}`}
                    onClick={() => remove(e)}
                  >
                    <Trash2 size={18} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    );

  return (
    <>
      {tools && createPortal(newButton, tools)}
      {error ? (
        <Empty
          title="Events didn’t load"
          body="Check your connection and try again."
          action={
            <button type="button" className="btn btn-secondary" onClick={reload}>
              Retry
            </button>
          }
        />
      ) : !items ? (
        <Loading rows={4} height={96} />
      ) : !items.length ? (
        <Empty
          title="No events yet"
          body="Create one; it stays a draft until you publish it."
          action={newButton}
        />
      ) : !shown.length ? (
        <Empty title="No matches" body={`Nothing matches “${query.trim()}”.`} />
      ) : (
        <div className="ev-groups">
          {group('Upcoming', upcoming)}
          {group('Past', past)}
        </div>
      )}

      <Sheet
        open={open}
        onClose={close}
        label={editing?.ev ? 'Edit event' : 'New event'}
        className="editor-sheet"
      >
        {editing && (
          <EventEditor
            key={editing.n}
            ev={editing.ev}
            dirty={dirty}
            onCancel={close}
            onSaved={(ev) => {
              upsert(ev);
              setOpen(false);
              toast('Event saved.');
            }}
          />
        )}
      </Sheet>
      {confirmEl}
    </>
  );
}

function Field(p: {
  id: string;
  label: string;
  error?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`field ${p.className ?? ''}`}>
      <label htmlFor={p.id}>{p.label}</label>
      {p.children}
      {p.error && (
        <p className="field-error" id={`${p.id}-err`}>
          {p.error}
        </p>
      )}
    </div>
  );
}

function EventEditor({
  ev,
  dirty,
  onSaved,
  onCancel,
}: {
  ev?: Ev;
  dirty: { current: boolean };
  onSaved: (ev: Ev) => void;
  onCancel: () => void;
}) {
  const [f, setF] = useState<Form>(() => (ev ? toForm(ev) : BLANK));
  const [initial] = useState(f);
  dirty.current = f !== initial; // ponytail: any edit counts, even one typed back to the original
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const input = fromForm(f);

  // After a failed save, move focus to the first field that needs attention.
  useEffect(() => {
    if (attempt) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [attempt]);

  const set = <K extends keyof Form>(k: K, v: Form[K], errKey: string = k) => {
    setF((p) => ({ ...p, [k]: v }));
    setErrors((p) => ({ ...p, [errKey]: '' }));
  };
  const bind = (k: string) => ({
    id: `ev-${k}`,
    'aria-invalid': errors[k] ? true : undefined,
    'aria-describedby': errors[k] ? `ev-${k}-err` : undefined,
  });
  const text = (k: TextKey) => ({
    ...bind(k),
    className: 'input',
    value: f[k],
    onChange: (e: { target: { value: string } }) => set(k, e.target.value),
  });

  const fail = (errs: Record<string, string>) => {
    setErrors(errs);
    setAttempt((n) => n + 1);
  };

  async function save(e: SubmitEvent) {
    e.preventDefault();
    const parsed = eventInput.safeParse(input);
    if (!parsed.success) {
      const errs = fieldErrors(parsed.error);
      if (Number.isNaN(input.startsAt)) errs.startsAt = 'Pick a start date and time.';
      if (Number.isNaN(input.endsAt)) errs.endsAt = 'Pick an end date and time.';
      return fail(errs);
    }
    setSaving(true);
    try {
      const { item } = await api<{ item: Ev }>(
        ev ? `/api/admin/events/${ev.id}` : '/api/admin/events',
        {
          method: ev ? 'PUT' : 'POST',
          body: parsed.data,
        },
      );
      onSaved(item);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) fail(err.fields);
      else toast('That didn’t save. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  async function pick(files: FileList | null) {
    const picked = files?.[0];
    if (!picked) return;
    setProgress(0);
    try {
      set('imageUrl', (await uploadImage(picked, setProgress)).url);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'That image didn’t upload.');
    } finally {
      setProgress(null);
    }
  }

  const zones = ZONES.includes(f.timezone) ? ZONES : [f.timezone, ...ZONES];

  return (
    <form ref={form} className="editor" onSubmit={save} noValidate>
      <div className="editor-form stack" style={{ ['--stack' as string]: 'var(--s-5)' }}>
        <h2 className="h3">{ev ? 'Edit event' : 'New event'}</h2>
        <Field id="ev-title" label="Title" error={errors.title}>
          <input {...text('title')} autoComplete="off" />
        </Field>
        <Field id="ev-description" label="Description" error={errors.description}>
          <textarea {...text('description')} rows={4} />
        </Field>
        <Field id="ev-startsAt" label="Starts" error={errors.startsAt}>
          <DateTimeField
            id="ev-startsAt"
            label="Starts"
            value={f.start}
            invalid={!!errors.startsAt}
            describedBy={errors.startsAt ? 'ev-startsAt-err' : undefined}
            onChange={(v) => {
              // A new start with no end yet suggests 90 minutes.
              if (!f.end)
                set(
                  'end',
                  utcToZoned(zonedToUtc(v, f.timezone) + 90 * 60_000, f.timezone),
                  'endsAt',
                );
              set('start', v, 'startsAt');
            }}
          />
        </Field>
        <Field id="ev-endsAt" label="Ends" error={errors.endsAt}>
          <DateTimeField
            id="ev-endsAt"
            label="Ends"
            value={f.end}
            min={f.start.slice(0, 10) || undefined}
            invalid={!!errors.endsAt}
            describedBy={errors.endsAt ? 'ev-endsAt-err' : undefined}
            onChange={(v) => set('end', v, 'endsAt')}
          />
        </Field>
        <Field id="ev-timezone" label="Time zone" error={errors.timezone}>
          <select {...text('timezone')} className="input select ev-zone">
            {zones.map((z) => (
              <option key={z} value={z}>
                {z.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
        </Field>
        <div className="form-row">
          <Field id="ev-venueName" label="Venue" error={errors.venueName}>
            <input {...text('venueName')} />
          </Field>
          <Field id="ev-city" label="City" error={errors.city}>
            <input {...text('city')} placeholder="Austin, TX" />
          </Field>
        </div>
        <Field id="ev-address" label="Address" error={errors.address}>
          <input {...text('address')} />
        </Field>
        <div className="form-row">
          <Field id="ev-priceText" label="Price (optional)" error={errors.priceText}>
            <input {...text('priceText')} placeholder="Free, $25, Pay what you can" />
          </Field>
          <Field id="ev-linkUrl" label="Link (optional)" error={errors.linkUrl}>
            <input {...text('linkUrl')} type="url" inputMode="url" placeholder="https://" />
          </Field>
        </div>

        <div className="field" role="group" aria-labelledby="ev-image-label">
          <span className="field-label" id="ev-image-label">
            Image (optional)
          </span>
          <div className="ev-image">
            {f.imageUrl && <img src={f.imageUrl} alt="Current event image" />}
            {progress !== null && <ProgressRing value={progress} label="Uploading image" />}
            <button
              type="button"
              className="btn btn-secondary"
              disabled={progress !== null}
              onClick={() => file.current?.click()}
            >
              <ImagePlus size={18} strokeWidth={1.5} aria-hidden="true" />
              {f.imageUrl ? 'Replace' : 'Choose image'}
            </button>
            {f.imageUrl && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => set('imageUrl', '')}
              >
                Remove
              </button>
            )}
            <input
              ref={file}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                pick(e.target.files);
                e.target.value = '';
              }}
            />
          </div>
          <p className="caption muted">Used in search results and link previews.</p>
          {errors.imageUrl && (
            <p className="field-error" id="ev-imageUrl-err">
              {errors.imageUrl}
            </p>
          )}
        </div>

        <div className="field" role="group" aria-labelledby="ev-status-label">
          <span className="field-label" id="ev-status-label">
            Status
          </span>
          <SegmentedControl
            label="Status"
            options={[
              { value: 'draft', label: 'Draft' },
              { value: 'published', label: 'Published' },
            ]}
            value={f.status}
            onChange={(v) => set('status', v)}
          />
        </div>

        <div className="sheet-actions">
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || progress !== null}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>

      <aside className="editor-preview" aria-label="Preview">
        <p className="eyebrow">Preview</p>
        <EventCard e={input} />
        <p className="caption muted">
          {input.status === 'published'
            ? 'Shown on the home page until it ends.'
            : 'Drafts aren’t shown on the site.'}
        </p>
      </aside>
    </form>
  );
}

/** The landing card (src/components/landing/EventsSection.astro), recreated for the preview. */
function EventCard({ e }: { e: EventInput }) {
  const w = when(e.startsAt, e.endsAt, e.timezone);
  return (
    <div className="card ev-card">
      <p className="ev-card-when">
        <span className="ev-card-day">{w.day}</span>
        <span className="caption tabular">{w.time}</span>
      </p>
      <div className="ev-card-body">
        <h3 className="h3">{e.title || 'Event title'}</h3>
        <p className="muted small ev-card-where">
          <MapPin size={15} strokeWidth={1.5} aria-hidden="true" />
          {e.venueName || 'Venue'} · {e.city || 'City'}
        </p>
        <p className="ev-card-desc">{e.description || 'Description'}</p>
      </div>
      {(e.priceText || e.linkUrl) && (
        <div className="ev-card-foot">
          {e.priceText && <span className="small tabular">{e.priceText}</span>}
          {e.linkUrl && <span className="btn btn-secondary">Reserve</span>}
        </div>
      )}
    </div>
  );
}
