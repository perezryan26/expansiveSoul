import { env } from 'cloudflare:workers';
import type { APIRoute } from 'astro';
import { desc } from 'drizzle-orm';
import { orderItems, orders } from '../../../db/schema';
import { adminDb } from '../../../server/admin';
import { json } from '../../../server/guard';

export const GET: APIRoute = async () => {
  const db = adminDb();
  const [rows, items] = await Promise.all([
    db.select().from(orders).orderBy(desc(orders.createdAt)),
    db.select().from(orderItems),
  ]);
  return json({
    ok: true,
    // For "Open in Stripe": the dashboard path differs between test and live mode.
    stripeTest: env.STRIPE_SECRET_KEY.startsWith('sk_test'),
    items: rows.map((o) => ({ ...o, items: items.filter((i) => i.orderId === o.id) })),
  });
};
