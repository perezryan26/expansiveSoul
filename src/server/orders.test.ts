import { env } from 'cloudflare:workers';
import { eq } from 'drizzle-orm';
import type Stripe from 'stripe';
import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import { entitlements, orderItems, orders, products, user } from '../db/schema';
import { grantCourse } from './course';
import { isPaid } from './entitlements';
import { handleStripeEvent } from './orders';

const db = getDb(env.DB);
const receipt = async () => 'https://pay.stripe.com/receipts/x';

const completed = (id: string, over: Partial<Stripe.Checkout.Session> = {}) =>
  ({
    id,
    type: 'checkout.session.completed',
    data: {
      object: {
        id: `cs_${id}`,
        payment_status: 'paid',
        payment_intent: `pi_${id}`,
        client_reference_id: null,
        customer_details: { email: 'buyer@example.com' },
        amount_subtotal: 7200,
        amount_total: 8526,
        total_details: { amount_discount: 0, amount_shipping: 800, amount_tax: 526 },
        metadata: { kind: 'cart', items: 'stone:3:2400' },
        ...over,
      },
    },
  }) as unknown as Stripe.Event;

const refunded = (id: string, pi: string, full = true) =>
  ({
    id,
    type: 'charge.refunded',
    data: { object: { refunded: full, payment_intent: pi } },
  }) as unknown as Stripe.Event;

const stock = async () =>
  (await db.select().from(products).where(eq(products.id, 'stone')).get())!.stock;

beforeEach(async () => {
  await db.insert(products).values({
    id: 'stone',
    slug: 'stone',
    name: 'Stone',
    shortDesc: '',
    description: '',
    priceCents: 2400,
    stock: 5,
    status: 'active',
  });
});

describe('checkout.session.completed', () => {
  it('creates the order and items, stores totals and receipt, decrements stock', async () => {
    const r = await handleStripeEvent(db, completed('e1'), receipt);
    expect(r).toMatchObject({ kind: 'order', status: 'paid' });
    const o = (await db.select().from(orders).get())!;
    expect(o).toMatchObject({
      stripeSessionId: 'cs_e1',
      stripePaymentIntentId: 'pi_e1',
      email: 'buyer@example.com',
      subtotalCents: 7200,
      shippingCents: 800,
      taxCents: 526,
      totalCents: 8526,
      receiptUrl: 'https://pay.stripe.com/receipts/x',
      userId: null,
    });
    expect(await db.select().from(orderItems)).toMatchObject([
      {
        orderId: o.id,
        productId: 'stone',
        nameSnapshot: 'Stone',
        unitPriceCents: 2400,
        quantity: 3,
      },
    ]);
    expect(await stock()).toBe(2);
  });

  it('is idempotent: a replayed event changes nothing', async () => {
    await handleStripeEvent(db, completed('e1'), receipt);
    expect(await handleStripeEvent(db, completed('e1'), receipt)).toEqual({ kind: 'duplicate' });
    expect(await db.select().from(orders)).toHaveLength(1);
    expect(await stock()).toBe(2);
  });

  it('a second event for the same session fails as a whole (unique session id)', async () => {
    await handleStripeEvent(db, completed('e1'), receipt);
    await expect(
      handleStripeEvent(db, completed('e2', { id: 'cs_e1' }), receipt),
    ).rejects.toThrow();
    expect(await stock()).toBe(2);
  });

  it('oversold: order is flagged attention and stock stops at zero', async () => {
    const r = await handleStripeEvent(
      db,
      completed('e1', { metadata: { kind: 'cart', items: 'stone:7:2400' } }),
      receipt,
    );
    expect(r).toMatchObject({ kind: 'order', status: 'attention' });
    expect(await stock()).toBe(0);
  });

  it('links the signed-in buyer, unless the account is gone', async () => {
    const at = new Date();
    await db
      .insert(user)
      .values({ id: 'u1', name: '', email: 'u1@example.com', createdAt: at, updatedAt: at });
    await handleStripeEvent(db, completed('e1', { client_reference_id: 'u1' }), receipt);
    await handleStripeEvent(
      db,
      completed('e2', { id: 'cs_e2', client_reference_id: 'gone' }),
      receipt,
    );
    expect((await db.select().from(orders)).map((o) => o.userId).sort()).toEqual([null, 'u1']);

    // Deleting the account keeps the order without the link (SPEC §1.1).
    await db.delete(user);
    expect((await db.select().from(orders)).map((o) => o.userId)).toEqual([null, null]);
  });

  it('ignores unpaid sessions and non-cart sessions', async () => {
    expect(
      await handleStripeEvent(db, completed('e1', { payment_status: 'unpaid' }), receipt),
    ).toEqual({ kind: 'ignored' });
    expect(
      await handleStripeEvent(db, completed('e2', { metadata: { kind: 'course' } }), receipt),
    ).toEqual({
      kind: 'ignored',
    });
    expect(await db.select().from(orders)).toHaveLength(0);
  });

  it('a failed receipt lookup still creates the order', async () => {
    await handleStripeEvent(db, completed('e1'), async () => {
      throw new Error('stripe down');
    });
    expect((await db.select().from(orders).get())!.receiptUrl).toBeNull();
  });
});

describe('charge.refunded', () => {
  it('marks a fully refunded order refunded, once', async () => {
    await handleStripeEvent(db, completed('e1'), receipt);
    expect(await handleStripeEvent(db, refunded('r1', 'pi_e1'), receipt)).toEqual({
      kind: 'refund',
      orders: 1,
      revoked: 0,
    });
    expect((await db.select().from(orders).get())!.status).toBe('refunded');
    expect(await handleStripeEvent(db, refunded('r1', 'pi_e1'), receipt)).toEqual({
      kind: 'duplicate',
    });
  });

  it('leaves partial refunds to the admin', async () => {
    await handleStripeEvent(db, completed('e1'), receipt);
    expect(await handleStripeEvent(db, refunded('r1', 'pi_e1', false), receipt)).toEqual({
      kind: 'ignored',
    });
    expect((await db.select().from(orders).get())!.status).toBe('paid');
  });
});

describe('course purchase', () => {
  const course = (id: string, over: Partial<Stripe.Checkout.Session> = {}) =>
    completed(id, { client_reference_id: 'u1', metadata: { kind: 'course' }, ...over });

  beforeEach(async () => {
    const at = new Date();
    await db
      .insert(user)
      .values({ id: 'u1', name: '', email: 'u1@example.com', createdAt: at, updatedAt: at });
  });

  it('grants access once; a replayed or duplicate-session event changes nothing', async () => {
    expect(await handleStripeEvent(db, course('c1'), receipt)).toEqual({
      kind: 'course',
      userId: 'u1',
      email: 'buyer@example.com',
      granted: true,
    });
    expect(await isPaid(db, 'u1')).toBe(true);
    expect(await handleStripeEvent(db, course('c1'), receipt)).toEqual({ kind: 'duplicate' });
    // Same session, new event id (e.g. async_payment_succeeded after completed).
    expect(
      await handleStripeEvent(db, course('c2', { id: 'cs_c1', payment_intent: 'pi_c1' }), receipt),
    ).toMatchObject({ kind: 'course', granted: false });
    expect(await db.select().from(entitlements)).toHaveLength(1);
    expect(await db.select().from(orders)).toHaveLength(0);
  });

  it('the return to /course and the webhook share one grant', async () => {
    const granted = await grantCourse(db, {
      userId: 'u1',
      sessionId: 'cs_c1',
      paymentIntentId: 'pi_c1',
    });
    expect(granted).toHaveLength(1);
    expect(await handleStripeEvent(db, course('c1'), receipt)).toMatchObject({ granted: false });
  });

  it('ignores a buyer who deleted their account, and unpaid sessions', async () => {
    await db.delete(user);
    expect(await handleStripeEvent(db, course('c1'), receipt)).toEqual({ kind: 'ignored' });
    expect(
      await handleStripeEvent(db, course('c2', { payment_status: 'unpaid' }), receipt),
    ).toEqual({ kind: 'ignored' });
    expect(await db.select().from(entitlements)).toHaveLength(0);
  });

  it('a full refund revokes access; comps are untouched', async () => {
    await handleStripeEvent(db, course('c1'), receipt);
    await db.insert(entitlements).values({ userId: 'u1', type: 'course', source: 'comp' });
    expect(await handleStripeEvent(db, refunded('r1', 'pi_c1'), receipt)).toEqual({
      kind: 'refund',
      orders: 0,
      revoked: 1,
    });
    const rows = await db.select().from(entitlements);
    expect(rows.find((r) => r.source === 'stripe')!.revokedAt).toBeInstanceOf(Date);
    expect(rows.find((r) => r.source === 'comp')!.revokedAt).toBeNull();
  });

  it('refund without a comp leaves the user unpaid', async () => {
    await handleStripeEvent(db, course('c1'), receipt);
    await handleStripeEvent(db, refunded('r1', 'pi_c1'), receipt);
    expect(await isPaid(db, 'u1')).toBe(false);
  });
});
