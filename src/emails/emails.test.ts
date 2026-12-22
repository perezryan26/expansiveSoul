// Runs in workerd: proves templates render in the production runtime.
import { render } from '@react-email/render';
import { describe, expect, it } from 'vitest';
import AdminAlert from './AdminAlert';
import AuthLink from './AuthLink';
import CourseWelcome from './CourseWelcome';
import Shipped from './Shipped';
import NewsletterWelcome, { subject as newsletterSubject } from './NewsletterWelcome';
import SessionRequestReceived from './SessionRequestReceived';

describe('email templates', () => {
  it('newsletter welcome carries one-click unsubscribe and the mailing address (CAN-SPAM)', async () => {
    const props = NewsletterWelcome.PreviewProps;
    const html = await render(NewsletterWelcome(props));
    const text = await render(NewsletterWelcome(props), { plainText: true });
    expect(html).toContain(props.unsubscribeUrl);
    expect(html).toContain(props.mailingAddress);
    expect(text).toContain('Unsubscribe');
    expect(text).toContain(props.mailingAddress);
    expect(newsletterSubject(props)).toContain(props.brand);
  });

  it('session request echo escapes the visitor’s message', async () => {
    const html = await render(
      SessionRequestReceived({
        ...SessionRequestReceived.PreviewProps,
        message: '<script>alert(1)</script>',
      }),
    );
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('within 3 days');
  });

  it('account emails carry the link and say what to do if it wasn’t you', async () => {
    for (const kind of ['confirm', 'reset', 'exists'] as const) {
      const p = { ...AuthLink.PreviewProps, kind };
      const text = await render(AuthLink(p), { plainText: true });
      expect(text).toContain(p.url);
      expect(text).toContain('If ');
    }
  });

  it('course welcome links lesson 1 and the health note', async () => {
    const p = CourseWelcome.PreviewProps;
    const text = await render(CourseWelcome(p), { plainText: true });
    expect(text).toContain(p.lessonUrl);
    expect(text).toContain(p.healthUrl);
  });

  it('shipped lists items, carrier and the tracking link', async () => {
    const p = Shipped.PreviewProps;
    const text = await render(Shipped(p), { plainText: true });
    for (const i of p.items) expect(text).toContain(i);
    expect(text).toContain(p.tracking);
    expect(text).toContain(p.trackingUrl);
  });

  it('admin alert lists every row and the CTA', async () => {
    const p = AdminAlert.PreviewProps;
    const text = await render(AdminAlert(p), { plainText: true });
    for (const [, value] of p.rows) expect(text).toContain(value);
    expect(text).toContain(p.cta.url);
  });
});
