import { describe, expect, it } from 'vitest';
import type { products } from '../db/schema';
import { memberPrice } from '../lib/pricing';
import {
  cartSessionParams,
  courseSessionParams,
  checkCart,
  decodeItems,
  encodeItems,
  TAX_CODE,
  type CartLine,
} from './checkout';

type Product = typeof products.$inferSelect;
const at = new Date(0);
const product = (over: Partial<Product>): Product => ({
  id: 'p1',
  slug: 'p1',
  name: 'Stone',
  shortDesc: '',
  description: '',
  priceCents: 2400,
  currency: 'usd',
  details: {},
  images: ['/products/a.svg', 'products/abc.webp'],
  stock: 5,
  status: 'active',
  sortOrder: 0,
  createdAt: at,
  updatedAt: at,
  ...over,
});

describe('checkCart', () => {
  const rows = [
    product({ id: 'a' }),
    product({ id: 'b', stock: 1 }),
    product({ id: 'd', status: 'draft' }),
  ];

  it('merges duplicate lines and uses D1 rows, not client data', () => {
    const lines = checkCart(rows, [
      { productId: 'a', quantity: 2 },
      { productId: 'a', quantity: 1 },
    ]) as CartLine[];
    expect(lines.map((l) => [l.product.id, l.quantity, l.product.priceCents])).toEqual([
      ['a', 3, 2400],
    ]);
  });

  it('rejects unknown and non-active products', () => {
    expect(checkCart(rows, [{ productId: 'x', quantity: 1 }])).toEqual({
      error: 'unavailable',
      productId: 'x',
    });
    expect(checkCart(rows, [{ productId: 'd', quantity: 1 }])).toEqual({
      error: 'unavailable',
      productId: 'd',
    });
  });

  it('rejects quantities over stock, reporting what is left', () => {
    expect(checkCart(rows, [{ productId: 'b', quantity: 2 }])).toEqual({
      error: 'stock',
      productId: 'b',
      stock: 1,
    });
  });
});

describe('cartSessionParams', () => {
  const lines = [{ product: product({}), quantity: 2 }];
  const base = {
    lines,
    siteUrl: 'https://example.com',
    shippingCents: 800,
    imageUrl: (k: string) =>
      new URL(k.startsWith('/') ? k : `https://media.example.com/${k}`, 'https://example.com').href,
  };

  it('builds inline prices with tax codes, US-only flat shipping and automatic tax', () => {
    const p = cartSessionParams(base);
    const li = p.line_items![0]!;
    expect(li.quantity).toBe(2);
    expect(li.price_data).toMatchObject({
      currency: 'usd',
      unit_amount: 2400,
      tax_behavior: 'exclusive',
      product_data: {
        tax_code: TAX_CODE.goods,
        images: ['https://media.example.com/products/abc.webp'],
      },
    });
    expect(p.shipping_address_collection).toEqual({ allowed_countries: ['US'] });
    expect(p.shipping_options![0]!.shipping_rate_data).toMatchObject({
      fixed_amount: { amount: 800, currency: 'usd' },
      tax_code: TAX_CODE.shipping,
    });
    expect(p.automatic_tax).toEqual({ enabled: true });
    expect(p.mode).toBe('payment');
    expect(p.phone_number_collection).toBeUndefined();
  });

  it('guests pay full price: no coupon, no user reference', () => {
    const p = cartSessionParams(base);
    expect(p.discounts).toBeUndefined();
    expect(p.client_reference_id).toBeUndefined();
  });

  it('paid members get the coupon and are linked to the order', () => {
    const p = cartSessionParams({
      ...base,
      memberCouponId: 'coupon_10',
      user: { id: 'u1', email: 'a@b.co' },
    });
    expect(p.discounts).toEqual([{ coupon: 'coupon_10' }]);
    expect(p.client_reference_id).toBe('u1');
    expect(p.customer_email).toBe('a@b.co');
  });

  it('carries the items in metadata for the webhook, within Stripe’s 500-char limit', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({
      product: product({ id: crypto.randomUUID(), priceCents: 123456 + i }),
      quantity: 10,
    }));
    const encoded = encodeItems(many);
    expect(encoded.length).toBeLessThanOrEqual(500);
    expect(decodeItems(encoded)[3]).toEqual({
      productId: many[3]!.product.id,
      quantity: 10,
      unitPriceCents: 123459,
    });
    expect(cartSessionParams(base).metadata).toEqual({ kind: 'cart', items: 'p1:2:2400' });
  });
});

describe('courseSessionParams', () => {
  it('is one digital line with the course tax code, linked to the user, no shipping', () => {
    const p = courseSessionParams({
      siteUrl: 'https://x.test',
      priceCents: 14900,
      user: { id: 'u1', email: 'a@b.c' },
      productName: 'Course',
    });
    expect(p.line_items).toEqual([
      {
        quantity: 1,
        price_data: {
          currency: 'usd',
          unit_amount: 14900,
          tax_behavior: 'exclusive',
          product_data: { name: 'Course', tax_code: TAX_CODE.course },
        },
      },
    ]);
    expect(p).toMatchObject({
      automatic_tax: { enabled: true },
      client_reference_id: 'u1',
      customer_email: 'a@b.c',
      metadata: { kind: 'course' },
      success_url: 'https://x.test/course?session_id={CHECKOUT_SESSION_ID}',
    });
    expect(p.discounts).toBeUndefined();
    expect(p.shipping_options).toBeUndefined();
  });
});

describe('memberPrice', () => {
  it('is 10% off, rounded to the cent', () => {
    expect(memberPrice(2400)).toBe(2160);
    expect(memberPrice(2999)).toBe(2699);
  });
});
