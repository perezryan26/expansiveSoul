import { waitUntil } from 'cloudflare:workers';
import type { APIRoute } from 'astro';
import NewsletterWelcome, { subject } from '../../emails/NewsletterWelcome';
import { newsletterSchema } from '../../lib/schemas';
import { BRAND_NAME, MAILING_ADDRESS, SITE_URL } from '../../lib/site';
import { recordEvent } from '../../server/analytics';
import { sendEmail } from '../../server/email';
import { subscribe } from '../../server/newsletter';
import { handlePublicForm } from '../../server/publicForm';

export const POST: APIRoute = ({ request }) =>
  handlePublicForm(request, 'newsletter', newsletterSchema, async (data, { db, attribution }) => {
    const sub = await subscribe(db, data.email, 'landing');
    await recordEvent(db, request, { ...attribution, type: 'newsletter_submit', path: '/' });
    if (!sub) return; // already subscribed: same calm success, no second welcome

    const unsubscribeUrl = `${SITE_URL}/unsubscribe?token=${sub.unsubscribeToken}`;
    const props = {
      brand: BRAND_NAME,
      siteUrl: SITE_URL,
      unsubscribeUrl,
      mailingAddress: MAILING_ADDRESS,
    };
    waitUntil(
      sendEmail(db, {
        type: 'newsletter_welcome',
        to: sub.email,
        subject: subject(props),
        element: NewsletterWelcome(props),
        relatedId: sub.id,
        // RFC 8058 one-click unsubscribe for mail clients.
        headers: {
          'List-Unsubscribe': `<${unsubscribeUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      }),
    );
  });
