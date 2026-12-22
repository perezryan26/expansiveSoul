// Admin → Products (SPEC §9.2 item 3): grid/list, status filter, sheet editor with
// browser-resized image uploads, drag/keyboard reordering and a live card + quick-look preview.
import { ArrowLeft, ArrowRight, Gem, ImagePlus, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState, type SubmitEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { productInput, slugify, type ProductInput } from '../../lib/adminSchemas';
import { formatMoney } from '../../lib/money';
import { fieldErrors } from '../../lib/schemas';
import ProgressRing from '../ui/ProgressRing';
import SegmentedControl from '../ui/SegmentedControl';
import Sheet from '../ui/Sheet';
import { toast } from '../ui/toast';
import { api, ApiError, matches, useList } from './api';
import { uploadImage } from './imageUpload';
import type { SectionProps } from './sections';
import { Chips, Empty, Pill, useConfirm } from './ui';
import './Events.css'; // shared editor sheet layout
import './Products.css';

type Status = ProductInput['status'];
interface Product extends ProductInput {
  id: string;
  currency: string;
  imageUrls: string[];
}
type Details = ProductInput['details'];
type Img = { key: string; url: string };
interface Form {
  name: string;
  slug: string;
  shortDesc: string;
  description: string;
  price: string;
  details: Required<{ [K in keyof Details]: string }>;
  images: Img[];
  stock: string;
  status: Status;
  sortOrder: string;
}

const STATUS: Record<Status, { label: string; tone: 'good' | 'muted' | 'neutral' }> = {
  active: { label: 'Active', tone: 'good' },
  draft: { label: 'Draft', tone: 'muted' },
  archived: { label: 'Archived', tone: 'neutral' },
};
const DETAILS = [
  ['origin', 'Origin'],
  ['size', 'Size'],
  ['weight', 'Weight'],
  ['notes', 'Notes'],
] as const;
const MAX_IMAGES = 12;
// zod's own messages for these number fields are developer-speak.
const NUMBER_MSG: Record<string, string> = {
  priceCents: 'Enter a price, like 38 or 38.50.',
  stock: 'Enter a whole number, 0 or more.',
  sortOrder: 'Enter a whole number.',
};

const toInput = (p: Product): ProductInput => p;
const toForm = (p: Product): Form => ({
  ...p,
  price: (p.priceCents / 100).toFixed(2),
  details: {
    origin: p.details.origin ?? '',
    size: p.details.size ?? '',
    weight: p.details.weight ?? '',
    notes: p.details.notes ?? '',
  },
  images: p.images.map((key, i) => ({ key, url: p.imageUrls[i] ?? key })),
  stock: String(p.stock),
  sortOrder: String(p.sortOrder),
});
const num = (s: string) => (s.trim() ? Number(s) : NaN);
const fromForm = (f: Form): ProductInput => ({
  name: f.name,
  slug: f.slug,
  shortDesc: f.shortDesc,
  description: f.description,
  priceCents: Math.round(num(f.price.replace(/[$,\s]/g, '')) * 100),
  details: Object.fromEntries(Object.entries(f.details).filter(([, v]) => v.trim())),
  images: f.images.map((i) => i.key),
  stock: num(f.stock),
  status: f.status,
  sortOrder: num(f.sortOrder),
});
const BLANK: Form = {
  name: '',
  slug: '',
  shortDesc: '',
  description: '',
  price: '',
  details: { origin: '', size: '', weight: '', notes: '' },
  images: [],
  stock: '0',
  status: 'draft',
  sortOrder: '0',
};
const stockText = (n: number) => (Number.isFinite(n) && n > 0 ? `${n} in stock` : 'Sold out');

export default function Products({ query, tools }: SectionProps) {
  const { items, setItems, error, reload } = useList<Product>('/api/admin/products');
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [filter, setFilter] = useState<Status | 'all'>('all');
  const [editing, setEditing] = useState<{ p?: Product; n: number } | null>(null);
  const [open, setOpen] = useState(false);
  const [confirmEl, ask] = useConfirm();
  // The open editor reports whether its form changed; closing then asks before discarding.
  const dirty = useRef(false);
  const close = () =>
    dirty.current
      ? ask({
          title: 'Discard changes?',
          body: `Your changes to this product haven’t been saved.`,
          action: 'Discard',
          run: () => setOpen(false),
        })
      : setOpen(false);

  const edit = (p?: Product) => {
    setEditing({ p, n: Date.now() });
    setOpen(true);
  };
  const upsert = (p: Product) =>
    setItems(
      (xs) =>
        xs && (xs.some((x) => x.id === p.id) ? xs.map((x) => (x.id === p.id ? p : x)) : [...xs, p]),
    );

  const archive = async (p: Product) => {
    try {
      const { item } = await api<{ item: Product }>(`/api/admin/products/${p.id}`, {
        method: 'PUT',
        body: { ...toInput(p), status: 'archived' },
      });
      upsert({ ...item, imageUrls: p.imageUrls });
      setOpen(false);
      toast(`Archived “${p.name}”.`);
    } catch {
      toast('That didn’t archive. Please try again.');
    }
  };

  const remove = (p: Product) =>
    ask({
      title: `Delete “${p.name}”?`,
      body: 'It leaves the shop right away. This can’t be undone.',
      action: 'Delete',
      run: async () => {
        try {
          await api(`/api/admin/products/${p.id}`, { method: 'DELETE' });
          setItems((xs) => xs && xs.filter((x) => x.id !== p.id));
          setOpen(false);
          toast('Product deleted.');
        } catch (err) {
          if (err instanceof ApiError && err.code === 'has_orders')
            ask({
              title: 'This product has orders',
              body: 'Products in past orders are kept so order history stays complete. Archive it instead: it leaves the shop but stays in your records.',
              action: 'Archive',
              run: () => archive(p),
            });
          else toast('That didn’t delete. Please try again.');
        }
      },
    });

  const all = items ?? [];
  const searched = all.filter((p) => matches(query, p.name, p.slug));
  const shown = searched.filter((p) => filter === 'all' || p.status === filter);
  const count = (s: Status) => searched.filter((p) => p.status === s).length;

  const newButton = (
    <button type="button" className="btn btn-primary" onClick={() => edit()}>
      <Plus size={18} strokeWidth={1.5} aria-hidden="true" />
      New product
    </button>
  );

  const thumb = (p: Product) =>
    p.imageUrls[0] ? (
      <img src={p.imageUrls[0]} alt="" loading="lazy" />
    ) : (
      <Gem size={24} strokeWidth={1.5} aria-hidden="true" />
    );

  return (
    <>
      {tools &&
        createPortal(
          <div className="pr-tools">
            <SegmentedControl
              label="View"
              options={[
                { value: 'grid', label: 'Grid' },
                { value: 'list', label: 'List' },
              ]}
              value={view}
              onChange={setView}
            />
            <Chips
              label="Status"
              options={[
                { value: 'all', label: 'All', count: searched.length },
                { value: 'active', label: 'Active', count: count('active') },
                { value: 'draft', label: 'Draft', count: count('draft') },
                { value: 'archived', label: 'Archived', count: count('archived') },
              ]}
              value={filter}
              onChange={setFilter}
            />
            {newButton}
          </div>,
          tools,
        )}

      {error ? (
        <Empty
          title="Products didn’t load"
          body="Check your connection and try again."
          action={
            <button type="button" className="btn btn-secondary" onClick={reload}>
              Retry
            </button>
          }
        />
      ) : !items ? (
        <ul className="pr-grid" aria-busy="true" aria-label="Loading">
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i} className="skeleton pr-skeleton" />
          ))}
        </ul>
      ) : !all.length ? (
        <Empty
          title="No products yet"
          body="Add your first piece; it stays a draft until you make it active."
          action={newButton}
        />
      ) : !shown.length ? (
        <Empty
          title="No matches"
          body={
            query.trim()
              ? `Nothing matches “${query.trim()}”.`
              : `No ${STATUS[filter as Status].label.toLowerCase()} products.`
          }
        />
      ) : view === 'grid' ? (
        <ul className="pr-grid">
          {shown.map((p) => (
            <li key={p.id}>
              <button type="button" className="pr-card card" onClick={() => edit(p)}>
                <span className="pr-media">{thumb(p)}</span>
                <span className="pr-body">
                  <span className="pr-name">{p.name}</span>
                  <span className="pr-meta">
                    <span className="tabular">{formatMoney(p.priceCents, p.currency)}</span>
                    <span className="muted small tabular">{stockText(p.stock)}</span>
                    <Pill tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Pill>
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="table-wrap stack-rows">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">
                  <span className="visually-hidden">Image</span>
                </th>
                <th scope="col">Name</th>
                <th scope="col">Status</th>
                <th scope="col" className="num">
                  Price
                </th>
                <th scope="col" className="num">
                  Stock
                </th>
                <th scope="col" className="num">
                  Sort
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id}>
                  <td className="pr-cell-thumb">
                    <span className="pr-media">{thumb(p)}</span>
                  </td>
                  <td className="stack-title">
                    <button type="button" className="pr-link" onClick={() => edit(p)}>
                      {p.name}
                    </button>
                    <p className="caption muted">/shop/{p.slug}</p>
                  </td>
                  <td className="stack-status">
                    <Pill tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Pill>
                  </td>
                  <td className="num" data-label="Price">
                    {formatMoney(p.priceCents, p.currency)}
                  </td>
                  <td className="num" data-label="Stock">
                    {p.stock}
                  </td>
                  <td className="num" data-label="Sort">
                    {p.sortOrder}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Sheet
        open={open}
        onClose={close}
        label={editing?.p ? 'Edit product' : 'New product'}
        className="editor-sheet"
      >
        {editing && (
          <ProductEditor
            key={editing.n}
            p={editing.p}
            nextSort={Math.max(0, ...all.map((x) => x.sortOrder)) + 1}
            dirty={dirty}
            onCancel={close}
            onDelete={remove}
            onSaved={(p) => {
              upsert(p);
              setOpen(false);
              toast('Product saved.');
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

function ProductEditor(props: {
  p?: Product;
  dirty: { current: boolean };
  nextSort: number;
  onSaved: (p: Product) => void;
  onCancel: () => void;
  onDelete: (p: Product) => void;
}) {
  const { p } = props;
  const [f, setF] = useState<Form>(() =>
    p ? toForm(p) : { ...BLANK, sortOrder: String(props.nextSort) },
  );
  const [initial] = useState(f);
  props.dirty.current = f !== initial; // ponytail: any edit counts, even one typed back to the original
  const [slugEdited, setSlugEdited] = useState(!!p);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [uploads, setUploads] = useState<{ id: number; name: string; progress: number }[]>([]);
  const [announce, setAnnounce] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const dragFrom = useRef<number | null>(null);
  const input = fromForm(f);

  useEffect(() => {
    if (attempt) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [attempt]);

  const set = (patch: Partial<Form>, errKey: string) => {
    setF((prev) => ({ ...prev, ...patch }));
    setErrors((prev) => ({ ...prev, [errKey]: '' }));
  };
  const bind = (k: string) => ({
    id: `pr-${k}`,
    className: 'input',
    'aria-invalid': errors[k] ? true : undefined,
    'aria-describedby': errors[k] ? `pr-${k}-err` : undefined,
  });

  const fail = (errs: Record<string, string>) => {
    for (const k in NUMBER_MSG) if (errs[k]) errs[k] = NUMBER_MSG[k] ?? '';
    setErrors(errs);
    setAttempt((n) => n + 1);
  };

  async function save(e: SubmitEvent) {
    e.preventDefault();
    const parsed = productInput.safeParse(input);
    if (!parsed.success) return fail(fieldErrors(parsed.error));
    setSaving(true);
    try {
      const { item } = await api<{ item: Product }>(
        p ? `/api/admin/products/${p.id}` : '/api/admin/products',
        {
          method: p ? 'PUT' : 'POST',
          body: parsed.data,
        },
      );
      props.onSaved({ ...item, imageUrls: f.images.map((i) => i.url) });
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) fail(err.fields);
      else toast('That didn’t save. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  async function add(files: File[]) {
    // ponytail: sequential so big photos don't all decode at once; parallelize if it feels slow.
    for (const picked of files.slice(0, MAX_IMAGES - f.images.length)) {
      const id = Math.random();
      setUploads((u) => [...u, { id, name: picked.name, progress: 0 }]);
      try {
        const img = await uploadImage(picked, (progress) =>
          setUploads((u) => u.map((x) => (x.id === id ? { ...x, progress } : x))),
        );
        setF((prev) =>
          prev.images.some((i) => i.key === img.key)
            ? prev
            : { ...prev, images: [...prev.images, img] },
        );
        setErrors((prev) => ({ ...prev, images: '' }));
        setAnnounce(`Added ${picked.name}.`);
      } catch (err) {
        toast(err instanceof Error ? err.message : 'That image didn’t upload.');
      } finally {
        setUploads((u) => u.filter((x) => x.id !== id));
      }
    }
  }

  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= f.images.length) return;
    const images = [...f.images];
    images.splice(to, 0, ...images.splice(from, 1));
    setF((prev) => ({ ...prev, images }));
    setAnnounce(`Moved image to position ${to + 1} of ${images.length}.`);
  };

  const full = f.images.length + uploads.length >= MAX_IMAGES;

  return (
    <form ref={form} className="editor" onSubmit={save} noValidate>
      <div className="editor-form stack" style={{ ['--stack' as string]: 'var(--s-5)' }}>
        <h2 className="h3">{p ? 'Edit product' : 'New product'}</h2>
        <div className="form-row">
          <Field id="pr-name" label="Name" error={errors.name}>
            <input
              {...bind('name')}
              autoComplete="off"
              value={f.name}
              onChange={(e) => {
                const name = e.target.value;
                set(slugEdited ? { name } : { name, slug: slugify(name) }, 'name');
              }}
            />
          </Field>
          <Field id="pr-slug" label="Slug" error={errors.slug}>
            <input
              {...bind('slug')}
              autoComplete="off"
              spellCheck={false}
              value={f.slug}
              onChange={(e) => {
                setSlugEdited(e.target.value !== '');
                set({ slug: e.target.value }, 'slug');
              }}
            />
          </Field>
        </div>
        <Field id="pr-shortDesc" label="Short description" error={errors.shortDesc}>
          <input
            {...bind('shortDesc')}
            value={f.shortDesc}
            onChange={(e) => set({ shortDesc: e.target.value }, 'shortDesc')}
          />
        </Field>
        <Field id="pr-description" label="Description" error={errors.description}>
          <textarea
            {...bind('description')}
            rows={5}
            value={f.description}
            onChange={(e) => set({ description: e.target.value }, 'description')}
          />
        </Field>
        <div className="form-row pr-numbers">
          <Field id="pr-priceCents" label="Price (USD)" error={errors.priceCents}>
            <input
              {...bind('priceCents')}
              inputMode="decimal"
              placeholder="0.00"
              value={f.price}
              onChange={(e) => set({ price: e.target.value }, 'priceCents')}
            />
          </Field>
          <Field id="pr-stock" label="Stock" error={errors.stock}>
            <input
              {...bind('stock')}
              type="number"
              min={0}
              step={1}
              value={f.stock}
              onChange={(e) => set({ stock: e.target.value }, 'stock')}
            />
          </Field>
          <Field id="pr-sortOrder" label="Sort order" error={errors.sortOrder}>
            <input
              {...bind('sortOrder')}
              type="number"
              step={1}
              value={f.sortOrder}
              onChange={(e) => set({ sortOrder: e.target.value }, 'sortOrder')}
            />
          </Field>
        </div>

        <fieldset
          className="pr-fieldset"
          aria-describedby={errors.details ? 'pr-details-err' : undefined}
        >
          <legend className="field-label">Details (optional)</legend>
          <div className="form-row">
            {DETAILS.map(([k, label]) => (
              <Field key={k} id={`pr-${k}`} label={label}>
                <input
                  id={`pr-${k}`}
                  className="input"
                  value={f.details[k]}
                  onChange={(e) =>
                    set({ details: { ...f.details, [k]: e.target.value } }, 'details')
                  }
                />
              </Field>
            ))}
          </div>
          {errors.details && (
            <p className="field-error" id="pr-details-err">
              {errors.details}
            </p>
          )}
        </fieldset>

        <fieldset
          className="pr-fieldset"
          aria-describedby={errors.images ? 'pr-images-err' : 'pr-images-hint'}
        >
          <legend className="field-label">Images</legend>
          <p className="caption muted" id="pr-images-hint">
            The first image is the cover. Drag to reorder, or use the arrows.
          </p>
          <ul className="pr-thumbs">
            {f.images.map((img, i) => (
              <li
                key={img.key}
                className="pr-thumb"
                draggable
                onDragStart={(e) => {
                  dragFrom.current = i;
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragFrom.current !== null) move(dragFrom.current, i);
                  dragFrom.current = null;
                }}
              >
                <img
                  src={img.url}
                  alt={`Image ${i + 1}${i === 0 ? ' (cover)' : ''}`}
                  draggable={false}
                />
                <div className="pr-thumb-actions">
                  <button
                    type="button"
                    className="btn btn-icon"
                    aria-label={`Move image ${i + 1} earlier`}
                    disabled={i === 0}
                    onClick={() => move(i, i - 1)}
                  >
                    <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="btn btn-icon"
                    aria-label={`Move image ${i + 1} later`}
                    disabled={i === f.images.length - 1}
                    onClick={() => move(i, i + 1)}
                  >
                    <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="btn btn-icon"
                    aria-label={`Remove image ${i + 1}`}
                    onClick={() => {
                      set({ images: f.images.filter((_, j) => j !== i) }, 'images');
                      setAnnounce(`Removed image ${i + 1}.`);
                    }}
                  >
                    <X size={16} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
            {uploads.map((u) => (
              <li key={u.id} className="pr-thumb pr-uploading">
                <ProgressRing value={u.progress} label={`Uploading ${u.name}`} />
                <span className="caption muted">{u.name}</span>
              </li>
            ))}
            {!full && (
              <li>
                <button type="button" className="pr-add" onClick={() => file.current?.click()}>
                  <ImagePlus size={20} strokeWidth={1.5} aria-hidden="true" />
                  <span className="small">Add images</span>
                </button>
              </li>
            )}
          </ul>
          <input
            ref={file}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              add([...(e.target.files ?? [])]);
              e.target.value = '';
            }}
          />
          {errors.images && (
            <p className="field-error" id="pr-images-err">
              {errors.images}
            </p>
          )}
          <p className="visually-hidden" role="status">
            {announce}
          </p>
        </fieldset>

        <fieldset className="pr-fieldset">
          <legend className="field-label">Status</legend>
          <SegmentedControl
            label="Status"
            options={[
              { value: 'draft', label: 'Draft' },
              { value: 'active', label: 'Active' },
              { value: 'archived', label: 'Archived' },
            ]}
            value={f.status}
            onChange={(status) => set({ status }, 'status')}
          />
        </fieldset>

        <div className="sheet-actions">
          {p && (
            <button
              type="button"
              className="btn btn-danger pr-delete"
              onClick={() => props.onDelete(p)}
            >
              Delete
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={props.onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || uploads.length > 0}>
            {saving ? 'Saving…' : uploads.length ? 'Uploading…' : 'Save'}
          </button>
        </div>
      </div>

      <aside className="editor-preview" aria-label="Preview">
        <p className="eyebrow">Shop card</p>
        <Preview f={f} input={input} />
      </aside>
    </form>
  );
}

/** The /shop card and quick-look panel, using the public Store classes from global.css. */
function Preview({ f, input }: { f: Form; input: ProductInput }) {
  const img = f.images[0]?.url;
  const price = Number.isFinite(input.priceCents) ? formatMoney(input.priceCents) : '$—';
  const details = DETAILS.filter(([k]) => f.details[k].trim());
  const media = (
    <span className="product-media">
      {img ? (
        <img src={img} alt="" />
      ) : (
        <Gem className="pr-placeholder" size={32} strokeWidth={1.5} aria-hidden="true" />
      )}
    </span>
  );
  return (
    <>
      <div className="product-card pr-preview-card">
        {media}
        <span className="product-name">{f.name || 'Product name'}</span>
        <div className="product-meta">
          <span className="tabular">{price}</span>
          {!(input.stock > 0) && <span className="badge">Sold out</span>}
        </div>
      </div>
      <p className="eyebrow">Quick look</p>
      <div className="ql-grid pr-preview-ql card">
        {media}
        <div className="stack" style={{ ['--stack' as string]: 'var(--s-3)' }}>
          <h3 className="h3">{f.name || 'Product name'}</h3>
          <span className="tabular">{price}</span>
          <p className="muted small">{f.description || 'Description'}</p>
          {details.length > 0 && (
            <dl className="details">
              {details.map(([k, label]) => (
                <div key={k}>
                  <dt className="caption">{label}</dt>
                  <dd className="small">{f.details[k]}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>
      <p className="caption muted">
        {input.status === 'active' ? 'Listed in the shop.' : 'Not listed in the shop.'}
      </p>
    </>
  );
}
