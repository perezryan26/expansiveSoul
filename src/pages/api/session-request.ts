import { waitUntil } from 'cloudflare:workers';
import type { APIRoute } from 'astro';
import { sessionRequests } from '../../db/schema';
import AdminAlert, { subject as adminSubject } from '../../emails/AdminAlert';
import SessionRequestReceived, { subject } from '../../emails/SessionRequestReceived';
import { sessionRequestSchema } from '../../lib/schemas';
import { BRAND_NAME, REPLY_WINDOW_DAYS, SITE_URL } from '../../lib/site';
import { recordEvent } from '../../server/analytics';
import { alertRecipients, sendEmail } from '../../server/email';
import { handlePublicForm } from '../../server/publicForm';

export const POST: APIRoute = ({ request }) =>
  handlePublicForm(
    request,
    'session-request',
    sessionRequestSchema,
    async (data, { db, attribution: a }) => {
      const [row] = await db
        .insert(sessionRequests)
        .values({
          ...data,
          sessionId: a.sessionId ?? null,
          utmSource: a.utmSource ?? null,
          utmMedium: a.utmMedium ?? null,
          utmCampaign: a.utmCampaign ?? null,
          referrer: a.referrer ?? null,
        })
        .returning({ id: sessionRequests.id });
      const relatedId = row?.id;

      await recordEvent(db, request, { ...a, type: 'session_request_submit', path: '/' });

      const received = {
        brand: BRAND_NAME,
        name: data.name,
        message: data.message,
        replyWindowDays: REPLY_WINDOW_DAYS,
      };
      const alert = {
        brand: BRAND_NAME,
        title: 'New private-session request',
        rows: [
          ['Name', data.name],
          ['Email', data.email],
          ['Phone', data.phone],
          ['Message', data.message],
        ] as [string, string][],
        cta: { label: 'Open requests', url: `${SITE_URL}/admin` },
      };
      waitUntil(
        Promise.all([
          sendEmail(db, {
            type: 'session_request_received',
            to: data.email,
            subject: subject(received),
            element: SessionRequestReceived(received),
            relatedId,
          }),
          alertRecipients().length &&
            sendEmail(db, {
              type: 'admin_alert',
              to: alertRecipients(),
              subject: adminSubject(alert),
              element: AdminAlert(alert),
              relatedId,
              replyTo: data.email,
            }),
        ]),
      );
    },
  );
