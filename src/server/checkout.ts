// Cart → Stripe Checkout Session (SPEC §7.2). Prices and stock always come from D1.
import type Stripe from 'stripe';
import type { products } from '../db/schema';
import type { CartCheckoutInput } from '../lib/schemas';

type Product = typeof products.$inferSelect;

/** Stripe Tax product codes. */
export const TAX_CODE = {
  goods: 'txcd_99999999', // general tangible goods
  shipping: 'txcd_92010001',
} as const;

export type CartProblem = { error: 'unavailable' | 'stock'; productId: string; stock?: number };
export interface CartLine {
  product: Product;
  quantity: number;
}

/** Validate a client cart against D1 rows (active products only). Merges duplicate lines. */
export function checkCart(
  rows: Product[],
  items: CartCheckoutInput['items'],
): CartLine[] | CartProblem {
  const qty = new Map<string, number>();
  for (const i of items) qty.set(i.productId, (qty.get(i.productId) ?? 0) + i.quantity);
  const lines: CartLine[] = [];
  for (const [productId, quantity] of qty) {
    const product = rows.find((r) => r.id === productId && r.status === 'active');
    if (!product) return { error: 'unavailable', productId };
    if (product.stock < quantity) return { error: 'stock', productId, stock: product.stock };
    lines.push({ product, quantity });
  }
  return lines;
}

/** `id:qty:unitCents,…`: the webhook builds order_items from this, no extra API call. */
export const encodeItems = (lines: CartLine[]) =>
  lines.map((l) => `${l.product.id}:${l.quantity}:${l.product.priceCents}`).join(',');

export function decodeItems(s: string) {
  return s.split(',').map((part) => {
    const [productId = '', q, u] = part.split(':');
    return { productId, quantity: Number(q), unitPriceCents: Number(u) };
  });
}

export function cartSessionParams(o: {
  lines: CartLine[];
  siteUrl: string;
  shippingCents: number;
  /** Set only for signed-in, paid users. */
  memberCouponId?: string;
  user?: { id: string; email: string };
  imageUrl: (key: string) => string;
}): Stripe.Checkout.SessionCreateParams {
  return {
    mode: 'payment',
    line_items: o.lines.map(({ product: p, quantity }) => ({
      quantity,
      price_data: {
        currency: p.currency,
        unit_amount: p.priceCents,
        tax_behavior: 'exclusive',
        product_data: {
          name: p.name,
          tax_code: TAX_CODE.goods,
          // Stripe needs absolute raster URLs; local SVG placeholders are skipped.
          images: p.images
            .map(o.imageUrl)
            .filter((u) => u.startsWith('https://') && !u.endsWith('.svg'))
            .slice(0, 1),
        },
      },
    })),
    ...(o.memberCouponId ? { discounts: [{ coupon: o.memberCouponId }] } : {}),
    shipping_address_collection: { allowed_countries: ['US'] },
    shipping_options: [
      {
        shipping_rate_data: {
          type: 'fixed_amount',
          display_name: 'Standard shipping',
          fixed_amount: { amount: o.shippingCents, currency: 'usd' },
          tax_behavior: 'exclusive',
          tax_code: TAX_CODE.shipping,
        },
      },
    ],
    automatic_tax: { enabled: true },
    ...(o.user ? { client_reference_id: o.user.id, customer_email: o.user.email } : {}),
    metadata: { kind: 'cart', items: encodeItems(o.lines) },
    success_url: `${o.siteUrl}/shop/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${o.siteUrl}/shop`,
  };
}
