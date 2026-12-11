// Cart checkout (SPEC §7.2): re-read prices and stock, member coupon for paid users only.
import { env } from 'cloudflare:workers';
import type { APIRoute } from 'astro';
import { inArray } from 'drizzle-orm';
import { getDb } from '../../../db';
import { products } from '../../../db/schema';
import { cartCheckoutSchema } from '../../../lib/schemas';
import { mediaUrl, SITE_URL } from '../../../lib/site';
import { getSession } from '../../../server/auth';
import { cartSessionParams, checkCart } from '../../../server/checkout';
import { isPaid } from '../../../server/entitlements';
import { json } from '../../../server/guard';
import { errorFields, log, requestId } from '../../../server/log';
import { stripe } from '../../../server/stripe';

export const POST: APIRoute = async ({ request }) => {
  const parsed = cartCheckoutSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ ok: false, error: 'bad_request' }, 400);

  const db = getDb(env.DB);
  const ids = parsed.data.items.map((i) => i.productId);
  const rows = await db.select().from(products).where(inArray(products.id, ids));
  const lines = checkCart(rows, parsed.data.items);
  if (!Array.isArray(lines)) return json({ ok: false, ...lines }, 409);

  const session = await getSession(request);
  const member = session ? await isPaid(db, session.user.id) : false;
  try {
    const checkout = await stripe().checkout.sessions.create(
      cartSessionParams({
        lines,
        siteUrl: SITE_URL,
        shippingCents: Number(env.FLAT_SHIPPING_CENTS),
        memberCouponId: member ? env.STRIPE_MEMBER_COUPON_ID : undefined,
        user: session ? { id: session.user.id, email: session.user.email } : undefined,
        imageUrl: (k) => new URL(mediaUrl(k), SITE_URL).href,
      }),
    );
    return json({ ok: true, url: checkout.url });
  } catch (e) {
    log('error', 'checkout.failed', {
      route: 'checkout/cart',
      request_id: requestId(request),
      ...errorFields(e),
    });
    return json({ ok: false, error: 'server_error' }, 502);
  }
};
