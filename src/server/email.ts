// Resend sender (SPEC §11). Every attempt is logged in email_log.
// Callers run this inside waitUntil: an email failure never fails the request.
import { render } from '@react-email/render';
import { env } from 'cloudflare:workers';
import type { ReactElement } from 'react';
import type { Db } from '../db';
import { emailLog } from '../db/schema';
import { BRAND_NAME, DOMAIN } from '../lib/site';
import { errorFields, log } from './log';

export type EmailType =
  | 'auth_confirm'
  | 'auth_reset'
  | 'auth_exists'
  | 'course_welcome'
  | 'shipped'
  | 'newsletter_welcome'
  | 'session_request_received'
  | 'admin_alert';

interface SendOptions {
  type: EmailType;
  to: string | string[];
  subject: string;
  element: ReactElement;
  relatedId?: string;
  headers?: Record<string, string>;
  replyTo?: string;
}

export async function sendEmail(db: Db, o: SendOptions): Promise<boolean> {
  const to = Array.isArray(o.to) ? o.to : [o.to];
  let resendId: string | null = null;
  let ok = false;
  try {
    if (!env.RESEND_API_KEY) throw new Error('RESEND_API_KEY not set');
    const [html, text] = await Promise.all([
      render(o.element),
      render(o.element, { plainText: true }),
    ]);
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `${BRAND_NAME} <hello@${DOMAIN}>`,
        to,
        subject: o.subject,
        html,
        text,
        headers: o.headers,
        reply_to: o.replyTo,
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) throw new Error(`Resend ${res.status}: ${body.message ?? 'unknown error'}`);
    resendId = body.id ?? null;
    ok = true;
    log('info', 'email.sent', { type: o.type, related_id: o.relatedId, resend_id: resendId });
  } catch (e) {
    log('error', 'email.failed', { type: o.type, related_id: o.relatedId, ...errorFields(e) });
  }

  try {
    await db.insert(emailLog).values(
      to.map((toEmail) => ({
        type: o.type,
        toEmail,
        relatedId: o.relatedId ?? null,
        resendId,
        status: ok ? ('sent' as const) : ('failed' as const),
      })),
    );
  } catch (e) {
    log('error', 'email_log.insert_failed', { type: o.type, ...errorFields(e) });
  }
  return ok;
}

/** ALERT_EMAILS is a comma-separated list. */
export const alertRecipients = () =>
  (env.ALERT_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim())
    .filter(Boolean);
