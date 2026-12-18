// Course checkout (SPEC §7.2, §8.2). A plain form POST: 303 to Stripe, no JS needed.
// Signed-in only; members already have it, so they go straight back to the course.
import { env } from 'cloudflare:workers';
import type { APIRoute } from 'astro';
import { getDb } from '../../../db';
import { BRAND_NAME, SITE_URL } from '../../../lib/site';
import { getSession } from '../../../server/auth';
import { courseSessionParams } from '../../../server/checkout';
import { isPaid } from '../../../server/entitlements';
import { errorFields, log, requestId } from '../../../server/log';
import { stripe } from '../../../server/stripe';

export const POST: APIRoute = async ({ request, redirect }) => {
  const session = await getSession(request);
  if (!session) return redirect('/signin?next=/course%23enroll', 303);
  if (await isPaid(getDb(env.DB), session.user.id)) return redirect('/course', 303);
  try {
    const checkout = await stripe().checkout.sessions.create(
      courseSessionParams({
        siteUrl: SITE_URL,
        priceCents: Number(env.COURSE_PRICE_CENTS),
        user: { id: session.user.id, email: session.user.email },
        productName: `${BRAND_NAME} course`,
      }),
    );
    return redirect(checkout.url ?? '/course', 303);
  } catch (e) {
    log('error', 'checkout.failed', {
      route: 'checkout/course',
      request_id: requestId(request),
      ...errorFields(e),
    });
    return redirect('/course?checkout=error#enroll', 303);
  }
};
