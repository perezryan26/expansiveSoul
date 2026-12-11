// Stripe webhook handling (SPEC §7.3). Idempotent via processed_webhooks: each event's
// writes and its processed mark commit in one D1 batch (a transaction).
import { eq, inArray, sql } from 'drizzle-orm';
import type Stripe from 'stripe';
import type { Db } from '../db';
import { orderItems, orders, processedWebhooks, products, user } from '../db/schema';
import { decodeItems } from './checkout';
import { courseSession, grantCourse, revokeCourse } from './course';

export type Handled =
  | { kind: 'duplicate' | 'ignored' }
  | { kind: 'order'; orderId: string; status: 'paid' | 'attention' }
  | { kind: 'course'; userId: string; email: string | null; granted: boolean }
  | { kind: 'refund'; orders: number; revoked: number };

const markProcessed = (db: Db, eventId: string) =>
  db.insert(processedWebhooks).values({ stripeEventId: eventId });

export async function handleStripeEvent(
  db: Db,
  event: Stripe.Event,
  /** Best-effort lookup; failures just leave the receipt link out. */
  receiptUrl: (paymentIntentId: string) => Promise<string | null>,
): Promise<Handled> {
  const seen = await db
    .select()
    .from(processedWebhooks)
    .where(eq(processedWebhooks.stripeEventId, event.id))
    .get();
  if (seen) return { kind: 'duplicate' };

  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const s = event.data.object;
      // Async methods complete unpaid; async_payment_succeeded follows.
      if (s.payment_status !== 'paid') return { kind: 'ignored' };
      if (s.metadata?.kind === 'cart') return createOrder(db, event.id, s, receiptUrl);
      const course = courseSession(s);
      if (!course) return { kind: 'ignored' };
      // The buyer may have deleted their account since; nothing to grant then.
      const exists = await db
        .select({ id: user.id })
        .from(user)
        .where(eq(user.id, course.userId))
        .get();
      if (!exists) {
        await markProcessed(db, event.id);
        return { kind: 'ignored' };
      }
      const [granted] = await db.batch([grantCourse(db, course), markProcessed(db, event.id)]);
      return {
        kind: 'course',
        userId: course.userId,
        email: s.customer_details?.email ?? s.customer_email ?? null,
        granted: granted.length > 0,
      };
    }
    case 'charge.refunded': {
      const charge = event.data.object;
      // ponytail: partial refunds leave the order as is; the admin handles those by hand.
      const pi =
        typeof charge.payment_intent === 'string'
          ? charge.payment_intent
          : charge.payment_intent?.id;
      if (!charge.refunded || !pi) return { kind: 'ignored' };
      const [updated, revoked] = await db.batch([
        db
          .update(orders)
          .set({ status: 'refunded' })
          .where(eq(orders.stripePaymentIntentId, pi))
          .returning({ id: orders.id }),
        revokeCourse(db, pi),
        markProcessed(db, event.id),
      ]);
      return { kind: 'refund', orders: updated.length, revoked: revoked.length };
    }
    default:
      return { kind: 'ignored' };
  }
}

async function createOrder(
  db: Db,
  eventId: string,
  s: Stripe.Checkout.Session,
  receiptUrl: (pi: string) => Promise<string | null>,
): Promise<Handled> {
  const items = decodeItems(s.metadata?.items ?? '');
  const ids = items.map((i) => i.productId);
  const names = new Map(
    (
      await db
        .select({ id: products.id, name: products.name })
        .from(products)
        .where(inArray(products.id, ids))
    ).map((p) => [p.id, p.name]),
  );
  // The account may have been deleted between checkout and payment.
  const ref = s.client_reference_id;
  const userId =
    ref && (await db.select({ id: user.id }).from(user).where(eq(user.id, ref)).get()) ? ref : null;
  const pi =
    typeof s.payment_intent === 'string' ? s.payment_intent : (s.payment_intent?.id ?? null);
  const orderId = crypto.randomUUID();
  const t = s.total_details;

  // Oversold if any line wants more than what's left (checked before decrementing).
  const short = sql.join(
    items.map((i) => sql`(${products.id} = ${i.productId} AND ${products.stock} < ${i.quantity})`),
    sql` OR `,
  );

  await db.batch([
    db.insert(orders).values({
      id: orderId,
      stripeSessionId: s.id,
      stripePaymentIntentId: pi,
      userId,
      email: s.customer_details?.email ?? s.customer_email ?? '',
      subtotalCents: s.amount_subtotal ?? 0,
      discountCents: t?.amount_discount ?? 0,
      shippingCents: t?.amount_shipping ?? 0,
      taxCents: t?.amount_tax ?? 0,
      totalCents: s.amount_total ?? 0,
      status: 'paid',
      receiptUrl: pi ? await receiptUrl(pi).catch(() => null) : null,
    }),
    db.insert(orderItems).values(
      items.map((i) => ({
        orderId,
        productId: i.productId,
        nameSnapshot: names.get(i.productId) ?? 'Unknown product',
        unitPriceCents: i.unitPriceCents,
        quantity: i.quantity,
      })),
    ),
    db
      .update(orders)
      .set({ status: 'attention' })
      .where(sql`${orders.id} = ${orderId} AND EXISTS (SELECT 1 FROM ${products} WHERE ${short})`),
    ...items.map((i) =>
      db
        .update(products)
        .set({ stock: sql`max(${products.stock} - ${i.quantity}, 0)`, updatedAt: new Date() })
        .where(eq(products.id, i.productId)),
    ),
    markProcessed(db, eventId),
  ]);

  const row = await db
    .select({ status: orders.status })
    .from(orders)
    .where(eq(orders.id, orderId))
    .get();
  return { kind: 'order', orderId, status: row?.status === 'attention' ? 'attention' : 'paid' };
}
