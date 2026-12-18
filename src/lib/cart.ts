// Client cart (SPEC §7.2): nanostores persisted to localStorage, shared by every island
// and the nav. Prices here are for display; checkout re-reads them from D1.
import { atom } from 'nanostores';
import { CART_MAX_LINES, CART_MAX_QTY } from '../config';

export interface CartItem {
  productId: string;
  slug: string;
  name: string;
  priceCents: number;
  image: string | null;
  maxQty: number;
  quantity: number;
}

const KEY = 'es.cart';
const browser = typeof window !== 'undefined';
const load = (): CartItem[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as CartItem[];
  } catch {
    return [];
  }
};

export const $cart = atom<CartItem[]>(browser ? load() : []);
export const $cartOpen = atom(false);

if (browser) {
  $cart.listen((items) => localStorage.setItem(KEY, JSON.stringify(items)));
  // Keep tabs in sync.
  addEventListener('storage', (e) => e.key === KEY && $cart.set(load()));
}

export const cartCount = (items: readonly CartItem[]) => items.reduce((n, i) => n + i.quantity, 0);
const limit = (i: Pick<CartItem, 'maxQty'>) => Math.min(i.maxQty, CART_MAX_QTY);

/** Adds to an existing line or a new one. False if the bag already has the max lines. */
export function addToCart(item: Omit<CartItem, 'quantity'>, quantity: number) {
  const items = $cart.get();
  const line = items.find((i) => i.productId === item.productId);
  if (!line && items.length >= CART_MAX_LINES) return false;
  const q = Math.min((line?.quantity ?? 0) + quantity, limit(item));
  $cart.set(
    line
      ? items.map((i) => (i === line ? { ...item, quantity: q } : i))
      : [...items, { ...item, quantity: q }],
  );
  return true;
}

export function setQuantity(productId: string, quantity: number) {
  $cart.set(
    $cart
      .get()
      .map((i) =>
        i.productId === productId ? { ...i, quantity: Math.min(quantity, limit(i)) } : i,
      )
      .filter((i) => i.quantity > 0),
  );
}

export const clearCart = () => $cart.set([]);

/** The drawer's code loads on first open, so pages that never open it don't pay for it. */
export async function openCart() {
  const { mountCart } = await import('../components/shop/mountCart');
  mountCart();
  $cartOpen.set(true);
}
