/** @jsxImportSource preact */
import { srcSet } from '../../lib/images';
import { X } from 'lucide-preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { track } from '../../lib/analytics';
import Gallery from './Gallery';
import { useMe } from './hooks';
import PriceTag from './PriceTag';
import ProductInfo from './ProductInfo';
import type { ShopProduct } from './types';

const HOVER_INTENT_MS = 250;
type Open = {
  product: ShopProduct;
  card: HTMLElement;
  mode: 'anchored' | 'sheet';
  byHover: boolean;
};

/**
 * Product grid + quick-look (SPEC §7.1). Desktop: hover-intent or the "Quick look" button
 * opens an overlay grown from the card. Touch: tapping a card opens a bottom sheet.
 */
export default function ShopGrid({ products }: { products: ShopProduct[] }) {
  const me = useMe();
  const member = !!me?.isPaid;
  const [open, setOpen] = useState<Open | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const hover = useRef<number | undefined>(undefined);
  const lastPointer = useRef('mouse');
  // After closing, the pointer may still be over the card: don't reopen until it leaves.
  const suppressed = useRef<Element | null>(null);

  const show = (o: Open) => {
    clearTimeout(hover.current);
    setOpen(o);
    track('product_quickview', { product: o.product.slug });
  };

  // Open, then anchor the overlay over its card (clamped to the viewport), growing from the card's center.
  useLayoutEffect(() => {
    const d = dialog.current;
    if (!open || !d) return;
    if (!d.open) d.showModal();
    if (open.mode !== 'anchored' || innerWidth < 768) return;
    const r = open.card.getBoundingClientRect();
    const w = Math.min(760, innerWidth - 32);
    const h = d.offsetHeight;
    const x = Math.min(Math.max(16, r.left + r.width / 2 - w / 2), innerWidth - w - 16);
    const top = parseFloat(getComputedStyle(d).getPropertyValue('--nav-h')) + 16; // below the nav
    const y = Math.max(top, Math.min(r.top + r.height / 2 - h / 2, innerHeight - h - 16));
    d.style.setProperty('--ql-w', `${w}px`);
    d.style.setProperty('--ql-x', `${x}px`);
    d.style.setProperty('--ql-y', `${y}px`);
    d.style.setProperty(
      '--ql-origin',
      `${r.left + r.width / 2 - x}px ${r.top + r.height / 2 - y}px`,
    );
  }, [open]);

  // Set before the dialog disappears: the pointer can re-enter the card underneath before the
  // async `close` event, and its hover timer would reopen the quick-look.
  const suppress = () => {
    clearTimeout(hover.current);
    suppressed.current = open?.card ?? null;
  };
  const close = () => {
    suppress();
    dialog.current?.close();
  };

  return (
    <>
      <ul class="product-grid" role="list">
        {products.map((p, i) => (
          <li
            key={p.id}
            class="product-card"
            onPointerDown={(e) => (lastPointer.current = e.pointerType)}
            onPointerEnter={(e) => {
              const card = e.currentTarget;
              if (e.pointerType !== 'mouse' || suppressed.current === card) return;
              hover.current = window.setTimeout(
                () => show({ product: p, card, mode: 'anchored', byHover: true }),
                HOVER_INTENT_MS,
              );
            }}
            onPointerLeave={(e) => {
              clearTimeout(hover.current);
              if (suppressed.current === e.currentTarget) suppressed.current = null;
            }}
          >
            <a
              class="product-link"
              href={`/shop/${p.slug}`}
              onClick={(e) => {
                if (lastPointer.current !== 'touch') return;
                e.preventDefault();
                show({
                  product: p,
                  card: e.currentTarget.parentElement as HTMLElement,
                  mode: 'sheet',
                  byHover: false,
                });
              }}
            >
              <span class="product-media">
                <img
                  src={p.images[0]}
                  srcset={p.images[0] && srcSet(p.images[0])}
                  sizes="(min-width: 960px) 33vw, (min-width: 600px) 50vw, 100vw"
                  alt=""
                  width={800}
                  height={800}
                  loading={i < 3 ? 'eager' : 'lazy'}
                />
              </span>
              <span class="product-name">{p.name}</span>
            </a>
            <div class="product-meta">
              <PriceTag cents={p.priceCents} member={member} />
              {p.maxQty < 1 && <span class="badge">Sold out</span>}
              <button
                type="button"
                class="btn btn-secondary quicklook-btn"
                aria-haspopup="dialog"
                aria-label={`Quick look: ${p.name}`}
                onClick={(e) =>
                  show({
                    product: p,
                    card: e.currentTarget.closest('li') as HTMLElement,
                    mode: 'anchored',
                    byHover: false,
                  })
                }
              >
                Quick look
              </button>
            </div>
          </li>
        ))}
      </ul>

      <dialog
        ref={dialog}
        class={`sheet quicklook${open?.mode === 'anchored' ? ' anchored' : ''}`}
        aria-labelledby="ql-title"
        onCancel={suppress}
        onClose={() => {
          suppress();
          setOpen(null);
        }}
        onClick={(e) => e.target === e.currentTarget && close()}
        // Opened by hovering: leaving the overlay closes it.
        onPointerLeave={(e) => open?.byHover && e.pointerType === 'mouse' && close()}
      >
        {open && (
          <>
            <button
              type="button"
              class="btn btn-icon sheet-close"
              aria-label="Close"
              onClick={close}
            >
              <X size={22} strokeWidth={1.5} aria-hidden="true" />
            </button>
            <div class="ql-grid">
              <Gallery images={open.product.images} name={open.product.name} eager />
              <div class="stack" style={{ '--stack': 'var(--s-5)' }}>
                <ProductInfo
                  product={open.product}
                  member={member}
                  heading="h2"
                  headingId="ql-title"
                  onAdded={close}
                />
                <a class="link" href={`/shop/${open.product.slug}`}>
                  View details
                </a>
              </div>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
