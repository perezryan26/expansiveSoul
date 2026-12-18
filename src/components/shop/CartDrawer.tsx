/** @jsxImportSource preact */
import { X } from 'lucide-preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { CART_MAX_QTY, MEMBER_DISCOUNT_PCT } from '../../config';
import { track } from '../../lib/analytics';
import { $cart, $cartOpen, cartCount, setQuantity, type CartItem } from '../../lib/cart';
import { formatMoney } from '../../lib/money';
import { memberPrice } from '../../lib/pricing';
import { useMe, useStore } from './hooks';
import PriceTag from './PriceTag';
import Stepper from './Stepper';

type Problem = { error: string; productId?: string; stock?: number };

/** Right-hand drawer (SPEC §7.2). Shipping and tax are shown by Stripe before payment. */
export default function CartDrawer() {
  const items = useStore($cart);
  const isOpen = useStore($cartOpen);
  const me = useMe();
  const member = !!me?.isPaid;
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const d = dialog.current;
    if (isOpen && d && !d.open) d.showModal();
    if (!isOpen && d?.open) d.close();
  }, [isOpen]);

  const subtotal = items.reduce(
    (n, i) => n + (member ? memberPrice(i.priceCents) : i.priceCents) * i.quantity,
    0,
  );

  async function checkout() {
    setBusy(true);
    setMessage('');
    track('checkout_start', { items: cartCount(items) });
    try {
      const res = await fetch('/api/checkout/cart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
        }),
      });
      const body = (await res.json()) as { url?: string } & Problem;
      if (body.url) return void location.assign(body.url);
      setMessage(explain(body, items));
    } catch {
      setMessage('You seem to be offline. Please try again.');
    }
    setBusy(false);
  }

  return (
    <dialog
      ref={dialog}
      class="drawer"
      aria-labelledby="bag-title"
      onClose={() => $cartOpen.set(false)}
      onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
    >
      <header class="drawer-head">
        <h2 id="bag-title" class="h3">
          Bag
        </h2>
        <button
          type="button"
          class="btn btn-icon"
          aria-label="Close bag"
          onClick={() => dialog.current?.close()}
        >
          <X size={22} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </header>

      {items.length === 0 ? (
        <div class="drawer-empty stack" style={{ '--stack': 'var(--s-4)' }}>
          {message && (
            <p class="field-error" role="alert">
              {message}
            </p>
          )}
          <p class="muted">Your bag is empty.</p>
          <p>
            <a class="btn btn-secondary" href="/shop">
              Browse the shop
            </a>
          </p>
        </div>
      ) : (
        <>
          <ul class="bag-lines" role="list">
            {items.map((i) => (
              <li key={i.productId} class="bag-line">
                {i.image && <img src={i.image} alt="" width={72} height={72} />}
                <div>
                  <a href={`/shop/${i.slug}`}>{i.name}</a>
                  <PriceTag cents={i.priceCents} member={member} />
                  <Stepper
                    value={i.quantity}
                    min={0}
                    max={Math.min(i.maxQty, CART_MAX_QTY)}
                    label={`Quantity of ${i.name}`}
                    onChange={(n) => setQuantity(i.productId, n)}
                  />
                </div>
              </li>
            ))}
          </ul>
          <footer class="drawer-foot stack" style={{ '--stack': 'var(--s-3)' }}>
            <p class="bag-total">
              <span>Subtotal</span>
              <span>{formatMoney(subtotal)}</span>
            </p>
            <p class="caption">Shipping (US only) and tax are shown at checkout, before you pay.</p>
            {me && !member && <p class="caption">Course members save {MEMBER_DISCOUNT_PCT}%.</p>}
            {message && (
              <p class="field-error" role="alert">
                {message}
              </p>
            )}
            <button type="button" class="btn btn-primary btn-lg" onClick={checkout} disabled={busy}>
              {busy ? 'Opening checkout…' : 'Check out'}
            </button>
          </footer>
        </>
      )}
    </dialog>
  );
}

/** Turn a 409 into calm copy, and fix the bag so the next try works. */
function explain(p: Problem, items: readonly CartItem[]) {
  const item = items.find((i) => i.productId === p.productId);
  if (item && p.error === 'unavailable') {
    setQuantity(item.productId, 0);
    return `${item.name} is no longer available, so we took it out of your bag.`;
  }
  if (item && p.error === 'stock') {
    setQuantity(item.productId, p.stock ?? 0);
    // No "only N left" copy (SPEC §4): just say what changed.
    return p.stock
      ? `We have fewer of ${item.name} than you asked for, so we updated your bag.`
      : `${item.name} just sold out, so we took it out of your bag.`;
  }
  return 'Checkout isn’t available right now. Please try again in a moment.';
}
