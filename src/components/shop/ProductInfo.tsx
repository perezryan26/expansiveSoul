/** @jsxImportSource preact */
import AddToBag from './AddToBag';
import PriceTag from './PriceTag';
import type { ShopProduct } from './types';

const LABELS = { origin: 'Origin', size: 'Size', weight: 'Weight', notes: 'Notes' } as const;

/** Price, description, details and Add to bag: shared by quick-look and the product page. */
export default function ProductInfo(p: {
  product: ShopProduct;
  member: boolean;
  heading: 'h1' | 'h2';
  headingId?: string;
  onAdded?: () => void;
}) {
  const H = p.heading;
  const details = Object.entries(LABELS).filter(
    ([k]) => p.product.details[k as keyof typeof LABELS],
  );
  return (
    <div class="product-info stack" style={{ '--stack': 'var(--s-5)' }}>
      <div class="stack" style={{ '--stack': 'var(--s-2)' }}>
        <H id={p.headingId} class={H === 'h1' ? 'h2' : 'h3'}>
          {p.product.name}
        </H>
        <PriceTag cents={p.product.priceCents} member={p.member} />
      </div>
      <p class="muted">{p.product.description}</p>
      {details.length > 0 && (
        <dl class="details">
          {details.map(([k, label]) => (
            <div key={k} class={k === 'notes' ? 'details-wide' : undefined}>
              <dt class="caption">{label}</dt>
              <dd>{p.product.details[k as keyof typeof LABELS]}</dd>
            </div>
          ))}
        </dl>
      )}
      <AddToBag product={p.product} onAdded={p.onAdded} />
    </div>
  );
}
