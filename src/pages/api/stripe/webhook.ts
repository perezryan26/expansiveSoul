// Stripe events (SPEC §7.3): signature-verified, idempotent. Errors return 500 so Stripe retries.
import { env, waitUntil } from 'cloudflare:workers';
import type { APIRoute } from 'astro';
import type Stripe from 'stripe';
import { getDb } from '../../../db';
import { webhookFailures } from '../../../db/schema';
import { courseWelcome } from '../../../server/courseWelcome';
import { orderAlert } from '../../../server/orderAlert';
import { handleStripeEvent } from '../../../server/orders';
import { errorFields, log, requestId } from '../../../server/log';
import { stripe } from '../../../server/stripe';

export const POST: APIRoute = async ({ request }) => {
  const rid = requestId(request);
  const body = await request.text();
  let event: Stripe.Event;
  try {
    event = await stripe().webhooks.constructEventAsync(
      body,
      request.headers.get('stripe-signature') ?? '',
      env.STRIPE_WEBHOOK_SECRET,
    );
  } catch {
    log('warn', 'webhook.bad_signature', { route: 'stripe/webhook', request_id: rid });
    return new Response('Bad signature', { status: 400 });
  }

  const db = getDb(env.DB);
  try {
    const result = await handleStripeEvent(db, event, async (pi) => {
      const intent = await stripe().paymentIntents.retrieve(pi, { expand: ['latest_charge'] });
      const charge = intent.latest_charge;
      return typeof charge === 'object' && charge ? charge.receipt_url : null;
    });
    log('info', 'webhook.handled', {
      route: 'stripe/webhook',
      request_id: rid,
      type: event.type,
      result: result.kind,
    });
    if (result.kind === 'order') waitUntil(orderAlert(db, result.orderId));
    if (result.kind === 'course' && result.granted && result.email)
      waitUntil(courseWelcome(db, result.email, result.userId));
    return Response.json({ received: true });
  } catch (e) {
    log('error', 'webhook.failed', {
      route: 'stripe/webhook',
      request_id: rid,
      type: event.type,
      ...errorFields(e),
    });
    await db
      .insert(webhookFailures)
      .values({ stripeEventId: event.id, type: event.type })
      .catch(() => undefined);
    return new Response('Webhook handler failed', { status: 500 });
  }
};
