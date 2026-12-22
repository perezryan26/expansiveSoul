import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import {
  accessJwt,
  settled,
  adminHeaders,
  expectAccessible,
  query,
  sendStripeEvent,
  signIn,
  unique,
  userId,
} from './db';

const admin = (request: APIRequestContext) => ({
  get: (path: string) => request.get(path, { headers: adminHeaders() }),
  send: (method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, data?: object) =>
    request.fetch(path, { method, data, headers: adminHeaders() }),
});
const stamp = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

test.describe('Access', () => {
  test('admin pages and APIs are unreachable without a valid Access JWT', async ({ request }) => {
    for (const path of ['/admin/requests', '/api/admin/requests', '/api/admin/orders'])
      expect((await request.get(path)).status(), path).toBe(401);
    const bad = [
      'not-a-jwt',
      accessJwt({ exp: Math.floor(Date.now() / 1000) - 10 }),
      accessJwt({ aud: ['another-app'] }),
      accessJwt({ iss: 'https://evil.cloudflareaccess.com' }),
    ];
    for (const token of bad) {
      const res = await request.get('/api/admin/requests', {
        headers: { 'cf-access-jwt-assertion': token },
      });
      expect(res.status()).toBe(401);
    }
    const ok = await admin(request).get('/api/admin/requests');
    expect(ok.status()).toBe(200);
    expect(ok.headers()['cache-control']).toBe('private, no-store');
    expect((await request.post('/api/admin/events', { data: {} })).status()).toBe(401);
  });
});

test.describe('events and products purge the page cache', () => {
  test('a published event appears on / at once; unpublished it disappears', async ({ request }) => {
    const title = `E2E event ${stamp()}`;
    await request.get('/'); // prime the cache
    const start = Date.now() + 7 * 86_400_000;
    const input = {
      title,
      description: 'A calm evening.',
      startsAt: start,
      endsAt: start + 2 * 3_600_000,
      timezone: 'America/Chicago',
      venueName: 'Studio',
      address: '1 Main St',
      city: 'Austin',
      priceText: null,
      linkUrl: 'https://example.com/rsvp',
      imageUrl: null,
      status: 'published',
    };
    const a = admin(request);
    const created = await a.send('POST', '/api/admin/events', input);
    expect(created.status()).toBe(201);
    const { item } = (await created.json()) as { item: { id: string } };
    expect(await (await request.get('/')).text()).toContain(title);

    expect(
      (await a.send('PUT', `/api/admin/events/${item.id}`, { ...input, status: 'draft' })).status(),
    ).toBe(200);
    expect(await (await request.get('/')).text()).not.toContain(title);

    const invalid = await a.send('POST', '/api/admin/events', { ...input, endsAt: start - 1 });
    expect(invalid.status()).toBe(400);
    expect(
      ((await invalid.json()) as { fields: Record<string, string> }).fields.endsAt,
    ).toBeTruthy();
    expect((await a.send('DELETE', `/api/admin/events/${item.id}`)).status()).toBe(200);
  });

  test('product create/edit shows on /shop at once; products with orders archive, not delete', async ({
    request,
  }) => {
    const s = stamp();
    const a = admin(request);
    await request.get('/shop');
    const input = {
      name: `E2E stone ${s}`,
      slug: `e2e-stone-${s}`,
      shortDesc: 'Smooth and small.',
      description: 'A test stone.',
      priceCents: 1500,
      details: { origin: 'Brazil' },
      images: ['/products/amethyst-1.svg'],
      stock: 3,
      status: 'active',
      sortOrder: 99,
    };
    const created = await a.send('POST', '/api/admin/products', input);
    expect(created.status()).toBe(201);
    const { item } = (await created.json()) as { item: { id: string } };
    expect(await (await request.get('/shop')).text()).toContain(input.name);
    expect((await request.get(`/shop/${input.slug}`)).status()).toBe(200);

    const dup = await a.send('POST', '/api/admin/products', input);
    expect(((await dup.json()) as { fields: { slug: string } }).fields.slug).toBe(
      'That slug is taken.',
    );

    query(
      `INSERT INTO orders (id, stripe_session_id, email, subtotal_cents, discount_cents, shipping_cents, tax_cents, total_cents, status) VALUES ('o-${s}', 'cs_${s}', 'x@example.com', 1500, 0, 0, 0, 1500, 'paid')`,
    );
    query(
      `INSERT INTO order_items (id, order_id, product_id, name_snapshot, unit_price_cents, quantity) VALUES ('oi-${s}', 'o-${s}', '${item.id}', 'Stone', 1500, 1)`,
    );
    expect((await a.send('DELETE', `/api/admin/products/${item.id}`)).status()).toBe(409);
    expect(
      (
        await a.send('PUT', `/api/admin/products/${item.id}`, { ...input, status: 'archived' })
      ).status(),
    ).toBe(200);
    expect(await (await request.get('/shop')).text()).not.toContain(input.name);
  });

  test('uploads store three widths under one content hash, served locally', async ({ request }) => {
    const file = (w: number) => ({
      name: `${w}.webp`,
      mimeType: 'image/webp',
      buffer: Buffer.from(`RIFF-test-${w}-${stamp()}`),
    });
    const res = await request.post('/api/admin/upload', {
      headers: adminHeaders(),
      multipart: {
        w480: file(480),
        w960: file(960),
        w1600: file(1600),
        og: { name: 'og.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(`jpeg-${stamp()}`) },
      },
    });
    expect(res.status()).toBe(200);
    const { key } = (await res.json()) as { key: string };
    expect(key).toMatch(/^images\/[a-f0-9]{16}-960\.webp$/);
    const img = await request.get(`/media/${key.replace('-960', '-480')}`);
    expect(img.status()).toBe(200);
    expect(img.headers()['cache-control']).toContain('immutable');
    const card = await request.get(`/media/${key.replace('-960.webp', '-og.jpg')}`);
    expect(card.headers()['content-type']).toBe('image/jpeg');
    const notWebp = await request.post('/api/admin/upload', {
      headers: adminHeaders(),
      multipart: { w480: { name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('x') } },
    });
    expect(notWebp.status()).toBe(400);
  });
});

test.describe('orders, users, subscribers, analytics', () => {
  test('fulfilling an order records carrier + tracking and sends the Shipped email once', async ({
    page,
  }) => {
    const sid = `cs_e2e_admin_${stamp()}`;
    const email = unique('ship');
    await sendStripeEvent(page, {
      id: `evt_${sid}`,
      type: 'checkout.session.completed',
      data: {
        object: {
          id: sid,
          object: 'checkout.session',
          payment_status: 'paid',
          payment_intent: `pi_${sid}`,
          client_reference_id: null,
          customer_details: { email },
          amount_subtotal: 2400,
          amount_total: 3200,
          total_details: { amount_discount: 0, amount_shipping: 800, amount_tax: 0 },
          metadata: { kind: 'cart', items: 'seed-prod-rose:1:2400' },
        },
      },
    });
    const [order] = query<{ id: string }>(
      `SELECT id FROM orders WHERE stripe_session_id = '${sid}'`,
    );
    const a = admin(page.request);
    const list = (await (await a.get('/api/admin/orders')).json()) as {
      items: { id: string; items: unknown[] }[];
    };
    expect(list.items.find((o) => o.id === order?.id)?.items).toHaveLength(1);

    const res = await a.send('PATCH', `/api/admin/orders/${order?.id}`, {
      carrier: 'USPS',
      tracking: '9400 1111',
    });
    expect(res.status()).toBe(200);
    expect(query(`SELECT status, carrier, tracking FROM orders WHERE id = '${order?.id}'`)).toEqual(
      [{ status: 'fulfilled', carrier: 'USPS', tracking: '9400 1111' }],
    );
    await expect
      .poll(
        () =>
          query(`SELECT 1 FROM email_log WHERE type = 'shipped' AND related_id = '${order?.id}'`)
            .length,
      )
      .toBe(1);
    expect(
      (
        await a.send('PATCH', `/api/admin/orders/${order?.id}`, { carrier: 'UPS', tracking: 'x' })
      ).status(),
    ).toBe(409);
  });

  test('comps grant and revoke paid access', async ({ page }) => {
    const email = unique('comp');
    await signIn(page, email);
    const a = admin(page.request);
    const me = async () =>
      ((await (await page.request.get('/api/me')).json()) as { isPaid: boolean }).isPaid;
    expect(await me()).toBe(false);
    expect(
      await (await a.send('PATCH', `/api/admin/users/${userId(email)}`, { paid: true })).json(),
    ).toMatchObject({
      paid: true,
    });
    expect(await me()).toBe(true);
    const users = (await (await a.get('/api/admin/users')).json()) as {
      items: { email: string; access: string }[];
    };
    expect(users.items.find((u) => u.email === email)?.access).toBe('comp');
    await a.send('PATCH', `/api/admin/users/${userId(email)}`, { paid: false });
    expect(await me()).toBe(false);
  });

  test('manual unsubscribe', async ({ request }) => {
    const email = unique('sub');
    const id = `sub-${stamp()}`;
    query(
      `INSERT INTO subscribers (id, email, status, unsubscribe_token, source, created_at, updated_at) VALUES ('${id}', '${email}', 'subscribed', 'tok-${id}', 'landing', 0, 0)`,
    );
    const a = admin(request);
    expect(
      (await a.send('PATCH', `/api/admin/subscribers/${id}`, { status: 'unsubscribed' })).status(),
    ).toBe(200);
    expect(query(`SELECT status FROM subscribers WHERE id = '${id}'`)).toEqual([
      { status: 'unsubscribed' },
    ]);
  });

  test('analytics: a report for a range; bad ranges are rejected', async ({ request }) => {
    const a = admin(request);
    const today = new Date().toISOString().slice(0, 10);
    const res = await a.get(`/api/admin/analytics?from=2026-01-01&to=${today}`);
    expect(res.status()).toBe(200);
    const { report } = (await res.json()) as {
      report: { funnel: { sessions: number }; daily: { days: number[] } };
    };
    expect(report.funnel.sessions).toBeGreaterThanOrEqual(0);
    expect(report.daily.days.length).toBeGreaterThan(0);
    expect((await a.get('/api/admin/analytics?from=2026-02-01&to=2026-01-01')).status()).toBe(400);
    expect((await a.get('/api/admin/analytics?from=2020-01-01&to=2026-01-01')).status()).toBe(400);
  });
});

test.describe('admin UI', () => {
  test.beforeEach(async ({ page }) => {
    await page.setExtraHTTPHeaders(adminHeaders());
  });

  test('tables fit a phone without sideways scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    const s = stamp();
    query(
      `INSERT INTO orders (id, stripe_session_id, email, subtotal_cents, discount_cents, shipping_cents, tax_cents, total_cents, status, carrier, tracking) VALUES ('fit-${s}', 'cs_fit_${s}', 'a.rather.long.address.${s}@example.com', 2400, 240, 600, 178, 2938, 'fulfilled', 'USPS', '9400111899223197428490')`,
    );
    query(
      `INSERT INTO subscribers (id, email, unsubscribe_token, source) VALUES ('fit-${s}', 'another.long.address.${s}@example.com', 'fit-${s}', 'landing')`,
    );
    for (const section of ['orders', 'users', 'subscribers', 'analytics']) {
      await page.goto(`/admin/${section}`);
      await expect(page.locator('.table-wrap').last()).toBeVisible();
      if (section === 'analytics') await page.getByText('Show daily numbers').click();
      const wide = await page
        .locator('.table-wrap')
        .evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth).length);
      expect(wide, section).toBe(0);
    }
  });

  test('Focus Mode: open, J/K and arrows move, typing is safe, Esc restores focus', async ({
    page,
  }) => {
    const s = stamp();
    const [one, two] = [`Focus One ${s}`, `Focus Two ${s}`];
    // In the future, so they sort first and stay adjacent whatever else runs in parallel.
    const t = Date.now() + 86_400_000;
    query(
      `INSERT INTO session_requests (id, name, email, phone, message, status, starred, created_at) VALUES ('rq-a-${s}', '${one}', 'one@example.com', '555-0101', 'First message.', 'new', 0, ${t}), ('rq-b-${s}', '${two}', 'two@example.com', '555-0102', 'Second message.', 'new', 0, ${t - 1})`,
    );
    await page.goto('/admin/requests');
    await settled(page); // typing before hydration is lost
    await page.getByRole('searchbox').fill(one.slice(-12)); // just this test's two requests
    await page.getByRole('button', { name: one, exact: true }).click();
    const panel = page.getByRole('dialog');
    await expect(panel.getByRole('heading', { name: one })).toBeVisible();
    await expect(page.locator('.admin-main')).toHaveAttribute('inert', '');
    await expect.poll(() => page.evaluate(() => document.body.dataset.breath)).toBe('calm');

    await page.keyboard.press('j');
    await expect(panel.getByRole('heading', { name: two })).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(panel.getByRole('heading', { name: one })).toBeVisible();
    await panel.getByLabel('Notes').fill('just');
    await page.keyboard.press('j');
    await expect(panel.getByRole('heading', { name: one })).toBeVisible();
    await expect(panel.getByText('Saved')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(page.getByRole('button', { name: one, exact: true })).toBeFocused();
    await expect.poll(() => page.evaluate(() => document.body.dataset.breath)).toBe('static');
  });

  for (const scheme of ['light', 'dark'] as const)
    test(`every section is accessible (${scheme})`, async ({ page }) => {
      test.slow(); // seven sections, an axe run each
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto('/admin/requests');
      for (const name of [
        'Requests',
        'Events',
        'Products',
        'Orders',
        'Users',
        'Subscribers',
        'Analytics',
      ]) {
        await page
          .getByRole('navigation', { name: 'Sections' })
          .getByRole('link', { name })
          .click();
        await expect(page).toHaveURL(new RegExp(`/admin/${name.toLowerCase()}$`));
        await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
        await expectAccessible(page);
      }
    });
});

test('admin initial JS stays within budget (SPEC §13: ≤150 KB gz)', async ({ page }) => {
  await page.setExtraHTTPHeaders(adminHeaders());
  await page.goto('/admin/requests');
  await settled(page);
  const urls = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .map((e) => e.name)
      .filter((u) => new URL(u).origin === location.origin && u.endsWith('.js')),
  );
  let bytes = 0;
  for (const url of urls) bytes += gzipSync(await (await page.request.get(url)).body()).length;
  expect(urls.length).toBeGreaterThan(0);
  expect(bytes).toBeLessThanOrEqual(150 * 1024);
});

test.describe('sign out', () => {
  const MIN = 60_000;
  /** Open the admin on a fake clock, with Access's logout endpoint stubbed. */
  async function open(page: Page) {
    const logouts: string[] = [];
    await page.route('**/cdn-cgi/access/logout*', (r) => {
      logouts.push(new URL(r.request().url()).searchParams.get('returnTo') ?? '');
      return r.fulfill({ contentType: 'text/html', body: 'Access logout page' });
    });
    await page.setExtraHTTPHeaders(adminHeaders());
    await page.clock.install();
    await page.goto('/admin/requests');
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
    return logouts;
  }
  const warning = (page: Page) => page.getByRole('dialog', { name: 'Still there?' });

  test('the button ends the Access session', async ({ page }) => {
    const logouts = await open(page);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByText('Access logout page')).toBeVisible();
    expect(logouts).toEqual(['http://localhost:8787/']);
  });

  test('30 idle minutes sign out, after a warning; activity resets the clock', async ({ page }) => {
    const logouts = await open(page);
    await page.clock.fastForward(20 * MIN);
    await page.keyboard.press('Shift');
    await page.clock.fastForward(20 * MIN);
    await expect(warning(page)).toBeHidden();
    await page.clock.fastForward(9.5 * MIN);
    await expect(warning(page)).toBeVisible();
    await page.getByRole('button', { name: 'Stay signed in' }).click();
    await expect(warning(page)).toBeHidden();
    await page.clock.fastForward(29.5 * MIN);
    await expect(warning(page)).toBeVisible();
    expect(logouts).toEqual([]);
    await page.clock.fastForward(MIN);
    await expect(page.getByText('Access logout page')).toBeVisible();
    expect(logouts).toHaveLength(1);
  });

  test('waking after 30 minutes signs out; old activity never blocks a new sign-in', async ({
    page,
  }) => {
    const logouts = await open(page);
    await page.evaluate((t) => localStorage.setItem('es.admin_active', String(t)), 1000);
    await page.reload();
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
    await page.clock.runFor(2000);
    expect(logouts).toEqual([]);
    // The first thing after a long sleep is activity: it must not revive the session.
    await page.clock.setSystemTime(Date.now() + 45 * MIN);
    await page.keyboard.press('Shift');
    await expect(page.getByText('Access logout page')).toBeVisible();
  });

  test('the server refuses an idle session even with a valid token', async ({ request }) => {
    const headers = { 'cf-access-jwt-assertion': accessJwt() };
    const get = (path: string) => request.get(path, { headers, maxRedirects: 0 });
    expect((await get('/api/admin/requests')).status()).toBe(200);
    const id = createHash('sha256').update(headers['cf-access-jwt-assertion']).digest('hex');
    // Same token, last used 40 minutes ago (and issued before that).
    const old = accessJwt({ iat: Math.floor(Date.now() / 1000) - 40 * 60 });
    query(`UPDATE admin_sessions SET last_seen_at = last_seen_at - ${40 * MIN},
      id = '${createHash('sha256').update(old).digest('hex')}' WHERE id = '${id}'`);
    headers['cf-access-jwt-assertion'] = old;
    expect((await get('/api/admin/requests')).status()).toBe(401);
    const page = await get('/admin/requests');
    expect(page.status()).toBe(302);
    expect(page.headers().location).toContain('/cdn-cgi/access/logout?returnTo=');
  });

  test('activity is reported to the server; a refusal signs out', async ({ page }) => {
    const logouts = await open(page);
    const ping = page.waitForResponse('**/api/admin/ping');
    await page.keyboard.press('Shift');
    expect((await ping).status()).toBe(204);
    await page.route('**/api/admin/ping', (r) => r.fulfill({ status: 401, json: {} }));
    await page.clock.fastForward(2 * MIN);
    await page.keyboard.press('Shift');
    await expect(page.getByText('Access logout page')).toBeVisible();
    expect(logouts).toHaveLength(1);
  });
});
