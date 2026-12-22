import { expect, test } from '@playwright/test';
import { DUMMY_TOKEN, query, settled } from './db';

const unique = (tag: string) =>
  `e2e-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;

test.describe('events', () => {
  test('shows published upcoming events only, in order, with Event JSON-LD', async ({ page }) => {
    await page.goto('/');
    const titles = await page.locator('#events .event h3').allTextContents();
    expect(titles.slice(0, 3)).toEqual([
      'TODO: Morning breath circle',
      'TODO: Breath & sound evening',
      'TODO: Weekend workshop',
    ]);
    await expect(page.getByText('Draft event')).toHaveCount(0);
    await expect(page.getByText('Past event')).toHaveCount(0);
    // Times render in the event's own timezone.
    await expect(page.locator('#events .event').first()).toContainText(/CST|CDT/);
    const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(ld.filter((s) => s.includes('"@type":"Event"')).length).toBeGreaterThanOrEqual(3);
    expect(ld.some((s) => s.includes('"@type":"Organization"'))).toBe(true);
  });
});

test.describe('hero animation', () => {
  const line = (page: import('@playwright/test').Page) =>
    page.locator('.art path').first().getAttribute('d');

  test('moves, and the panel switches designs', async ({ page }) => {
    await page.goto('/');
    const first = await line(page);
    await expect.poll(() => line(page)).not.toBe(first);
    const tide = page.getByRole('button', { name: 'Tide' });
    await tide.click();
    await expect(tide).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.art')).toHaveAttribute('data-art', 'tide');
  });

  test('stops while scrolled out of view, then picks up again', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(500);
    const parked = await line(page);
    await page.waitForTimeout(500);
    expect(await line(page)).toBe(parked);
    await page.evaluate(() => scrollTo(0, 0));
    await expect.poll(() => line(page)).not.toBe(parked);
  });

  test('stays still with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await settled(page);
    const first = await line(page);
    expect(first).toBeTruthy();
    await page.waitForTimeout(500);
    expect(await line(page)).toBe(first);
  });
});

test.describe('one breath', () => {
  test('runs a guided cycle, then hands back to the CTA', async ({ page }) => {
    test.slow();
    await page.goto('/');
    const hero = page.locator('.hero');
    await page.getByRole('button', { name: 'Take one breath with us' }).click();
    await expect(hero).toHaveAttribute('data-state', 'breathing');
    await expect(page.locator('[data-cue]')).toHaveText('Breathe in…');
    await expect(page.locator('[data-cue]')).toHaveText('Hold…', { timeout: 8000 });
    await expect(page.locator('[data-cue]')).toHaveText('Let it go…', { timeout: 5000 });
    await expect(hero).toHaveAttribute('data-state', 'done', { timeout: 10_000 });
    await expect(page.getByRole('button', { name: 'Breathe again' })).toBeFocused();
    await expect(page.locator('.hero-cta')).toBeVisible();
  });

  test('reduced motion: text cues only, background untouched', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.getByRole('button', { name: 'Take one breath with us' }).click();
    await expect(page.locator('[data-cue]')).toHaveText('Breathe in…');
    await expect(page.locator('.guide')).toBeHidden();
  });
});

test.describe('newsletter', () => {
  test('signs up with an inline success state; repeat signups dedupe', async ({ page }) => {
    const email = unique('nl');
    await page.goto('/#events');
    const form = page.locator('.newsletter');
    await form.getByLabel('Stay in the loop').fill(email);
    await form.getByRole('button', { name: 'Stay in the loop' }).click();
    await expect(page.getByText('You’re in the loop.')).toBeVisible({ timeout: 15_000 });

    await page.reload();
    await page.locator('.newsletter').getByLabel('Stay in the loop').fill(email.toUpperCase());
    await page.locator('.newsletter').getByRole('button', { name: 'Stay in the loop' }).click();
    await expect(page.getByText('You’re in the loop.')).toBeVisible({ timeout: 15_000 });

    const rows = query<{ n: number; status: string }>(
      `SELECT count(*) n, max(status) status FROM subscribers WHERE email = '${email}'`,
    );
    expect(rows[0]).toEqual({ n: 1, status: 'subscribed' });
  });

  test('shows an inline error for an invalid email', async ({ page }) => {
    await page.goto('/#events');
    const form = page.locator('.newsletter');
    await form.getByLabel('Stay in the loop').fill('not-an-email');
    await form.getByRole('button', { name: 'Stay in the loop' }).click();
    await expect(form.getByRole('alert')).toHaveText('Please enter a valid email.');
    await expect(form.getByLabel('Stay in the loop')).toHaveAttribute('aria-invalid', 'true');
  });

  test('one-click unsubscribe, then resubscribe', async ({ page, request }) => {
    const email = unique('unsub');
    const res = await request.post('/api/newsletter', {
      data: { email, turnstileToken: DUMMY_TOKEN },
    });
    expect(res.status()).toBe(200);
    const [{ token }] = query<{ token: string }>(
      `SELECT unsubscribe_token token FROM subscribers WHERE email = '${email}'`,
    );

    await page.goto(`/unsubscribe?token=${token}`);
    await expect(page.getByRole('heading', { name: 'You’re unsubscribed.' })).toBeVisible();
    expect(query(`SELECT status FROM subscribers WHERE email = '${email}'`)).toEqual([
      { status: 'unsubscribed' },
    ]);

    // RFC 8058 one-click POST is idempotent.
    expect((await request.post(`/unsubscribe?token=${token}`)).status()).toBe(200);

    await request.post('/api/newsletter', { data: { email, turnstileToken: DUMMY_TOKEN } });
    expect(query(`SELECT status FROM subscribers WHERE email = '${email}'`)).toEqual([
      { status: 'subscribed' },
    ]);
  });

  test('unknown unsubscribe token gets a calm explanation', async ({ page }) => {
    await page.goto('/unsubscribe?token=nope');
    await expect(page.getByRole('heading', { name: 'This link didn’t work.' })).toBeVisible();
  });
});

test.describe('private sessions', () => {
  test('validates inline, then morphs into a thank-you and stores the request', async ({
    page,
  }) => {
    const email = unique('req');
    await page.goto('/#private-sessions');
    const form = page.locator('.session-form');
    await form.getByRole('button', { name: 'Request a session' }).click();
    await expect(form.getByText('Please share your name.')).toBeVisible();
    await expect(form.getByLabel('Name')).toBeFocused();

    await form.getByLabel('Name').fill('E2E Visitor');
    await form.getByLabel('Email').fill(email);
    await form.getByLabel('Phone').fill('+44 20 7946 0958');
    await form.getByLabel('What would you like to explore?').fill('Testing the request flow.');
    await form.getByRole('button', { name: 'Request a session' }).click();
    await expect(page.getByText('Thank you.')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.session-done')).toBeFocused();

    expect(
      query(`SELECT name, phone, status FROM session_requests WHERE email = '${email}'`),
    ).toEqual([{ name: 'E2E Visitor', phone: '+44 20 7946 0958', status: 'new' }]);
    const emails = query<{ type: string }>(
      `SELECT type FROM email_log WHERE related_id = (SELECT id FROM session_requests WHERE email = '${email}') ORDER BY type`,
    );
    expect(emails.map((e) => e.type)).toEqual(['admin_alert', 'session_request_received']);
  });

  test('bots: honeypot gets a fake 200 and nothing is stored', async ({ request }) => {
    const email = unique('bot');
    const res = await request.post('/api/session-request', {
      data: {
        name: 'Bot',
        email,
        phone: '+1 512 555 0100',
        message: 'spam',
        website: 'http://spam',
        turnstileToken: DUMMY_TOKEN,
      },
    });
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(query(`SELECT id FROM session_requests WHERE email = '${email}'`)).toEqual([]);
  });

  test('bots: no Turnstile token is refused', async ({ request }) => {
    const res = await request.post('/api/session-request', {
      data: { name: 'Bot', email: unique('bot'), phone: '+1 512 555 0100', message: 'spam' },
    });
    expect(res.status()).toBe(403);
  });
});

test.describe('SEO', () => {
  test('meta, canonical and Open Graph', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/$/);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      /\/og\/landing\.png$/,
    );
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
      'content',
      'summary_large_image',
    );
    await expect(page.locator('h1')).toHaveCount(1);
    expect((await page.request.get('/og/landing.png')).status()).toBe(200);
  });

  test('sitemap and robots', async ({ request }) => {
    const sitemap = await (await request.get('/sitemap.xml')).text();
    expect(sitemap).toContain('<loc>http://localhost:8787/</loc>');
    expect(sitemap).toContain('/legal/health</loc>');
    // Local and staging are never indexed.
    expect(await (await request.get('/robots.txt')).text()).toContain('Disallow: /');
  });

  test('legal pages exist and are linked from the footer', async ({ page }) => {
    await page.goto('/');
    for (const name of ['Privacy', 'Terms', 'Shipping & returns', 'Health disclaimer']) {
      const href = await page
        .getByRole('contentinfo')
        .getByRole('link', { name, exact: true })
        .getAttribute('href');
      expect((await page.request.get(href!)).status()).toBe(200);
    }
  });
});

test('sections still appear in browsers without crypto.randomUUID', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    Object.defineProperty(Crypto.prototype, 'randomUUID', { value: undefined });
  });
  const event = page.waitForRequest('**/api/event');
  await page.goto('/');
  await event;
  const section = page.locator('.reveal').last();
  await section.scrollIntoViewIfNeeded();
  await expect(section).toHaveClass(/is-visible/);
  expect(errors).toEqual([]);
});
