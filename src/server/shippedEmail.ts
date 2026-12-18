import { eq } from 'drizzle-orm';
import type { Db } from '../db';
import { orderItems, orders } from '../db/schema';
import Shipped, { subject } from '../emails/Shipped';
import { trackingUrl } from '../lib/adminSchemas';
import { BRAND_NAME } from '../lib/site';
import { sendEmail } from './email';

/** "Shipped + tracking" to the order's email (SPEC §11). Never throws. */
export async function shippedEmail(db: Db, orderId: string) {
  const order = await db.select().from(orders).where(eq(orders.id, orderId)).get();
  if (!order?.carrier || !order.tracking) return;
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  const props = {
    brand: BRAND_NAME,
    items: items.map((i) => `${i.quantity} × ${i.nameSnapshot}`),
    carrier: order.carrier,
    tracking: order.tracking,
    trackingUrl: trackingUrl(order.carrier, order.tracking),
  };
  await sendEmail(db, {
    type: 'shipped',
    to: order.email,
    subject: subject(props),
    element: Shipped(props),
    relatedId: orderId,
  });
}
