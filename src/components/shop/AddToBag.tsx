/** @jsxImportSource preact */
import { useState } from 'preact/hooks';
import { track } from '../../lib/analytics';
import { addToCart, openCart } from '../../lib/cart';
import Stepper from './Stepper';
import type { ShopProduct } from './types';

export default function AddToBag({
  product: p,
  onAdded,
}: {
  product: ShopProduct;
  onAdded?: () => void;
}) {
  const [qty, setQty] = useState(1);
  const [full, setFull] = useState(false);
  if (p.maxQty < 1) {
    return (
      <button type="button" class="btn btn-secondary btn-lg add-to-bag" disabled>
        Sold out
      </button>
    );
  }
  const add = () => {
    const ok = addToCart(
      {
        productId: p.id,
        slug: p.slug,
        name: p.name,
        priceCents: p.priceCents,
        image: p.images[0] ?? null,
        maxQty: p.maxQty,
      },
      qty,
    );
    setFull(!ok);
    if (!ok) return;
    track('add_to_cart', { product: p.slug, quantity: qty });
    onAdded?.();
    void openCart();
  };
  return (
    // A grid gap, not a nested .stack: a stack's own --stack would replace the parent's gap above it.
    <div style={{ display: 'grid', gap: 'var(--s-3)' }}>
      <div class="buy-row">
        <Stepper value={qty} min={1} max={p.maxQty} label="Quantity" onChange={setQty} />
        <button type="button" class="btn btn-primary btn-lg add-to-bag" onClick={add}>
          Add to bag
        </button>
      </div>
      {full && (
        <p class="field-error" role="alert">
          Your bag is full. Check out or remove something first.
        </p>
      )}
    </div>
  );
}
