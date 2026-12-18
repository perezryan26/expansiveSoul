import { eq } from 'drizzle-orm';
import type { Db } from '../db';
import { orderItems, orders } from '../db/schema';
import AdminAlert, { subject } from '../emails/AdminAlert';
import { formatMoney } from '../lib/money';
import { BRAND_NAME, SITE_URL } from '../lib/site';
import { alertRecipients, sendEmail } from './email';

/** "New order" email to ALERT_EMAILS (SPEC §11). Never throws. */
export async function orderAlert(db: Db, orderId: string) {
  const to = alertRecipients();
  const order = await db.select().from(orders).where(eq(orders.id, orderId)).get();
  if (!to.length || !order) return;
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  const props = {
    brand: BRAND_NAME,
    title: order.status === 'attention' ? 'New order: needs attention (stock)' : 'New order',
    rows: [
      ['Email', order.email],
      ['Items', items.map((i) => `${i.quantity} × ${i.nameSnapshot}`).join('\n')],
      ['Total', formatMoney(order.totalCents)],
    ] satisfies [string, string][],
    cta: { label: 'Open orders', url: `${SITE_URL}/admin/orders` },
  };
  await sendEmail(db, {
    type: 'admin_alert',
    to,
    subject: subject(props),
    element: AdminAlert(props),
    relatedId: orderId,
  });
}
