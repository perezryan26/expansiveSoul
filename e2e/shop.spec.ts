import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, query, sendStripeEvent as send, settled, signIn, unique } from './db';
const AMETHYST = 'seed-prod-amethyst';
const CLEAR = 'seed-prod-clear'; // seeded sold out
const DRAFT = 'seed-prod-draft';

const card = (page: Page, name: string) => page.locator('.product-card').filter({ hasText: name });

test.describe('grid and product page', () => {
  test('active products only; sold out is labelled and cannot be added', async ({ page }) => {
    const res = await page.goto('/shop');
    expect(res?.headers()['cache-control']).toBe('public, max-age=0, s-maxage=60');
    // A cache hit must say the same (Cloudflare rewrites it to the zone's 4 h browser TTL otherwise).
    const hit = await page.request.get('/shop');
    expect(hit.headers()['cache-control']).toBe('public, max-age=0, s-maxage=60');
    await expect(page.locator('.product-card')).toHaveCount(3);
    await expect(page.getByText('Draft product')).toHaveCount(0);
    await expect(card(page, 'Clear quartz').getByText('Sold out')).toBeVisible();

    await page.goto('/shop/clear-quartz-point');
    await expect(page.getByRole('button', { name: 'Sold out' })).toBeDisabled();
    expect((await page.goto('/shop/smoky-quartz-draft'))?.status()).toBe(404);
  });

  test('product page has Product + Offer JSON-LD', async ({ page }) => {
    await page.goto('/shop/amethyst-cluster');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('TODO: Amethyst cluster');
    const ld = (await page.locator('script[type="application/ld+json"]').allTextContents()).find(
      (s) => s.includes('"Product"'),
    );
    expect(JSON.parse(ld!)).toMatchObject({
      '@type': 'Product',
      offers: { price: '38.00', priceCurrency: 'USD', availability: 'https://schema.org/InStock' },
    });
  });

  test('sitemap lists the shop and active products', async ({ request }) => {
    const xml = await (await request.get('/sitemap.xml')).text();
    expect(xml).toContain('/shop</loc>');
    expect(xml).toContain('/shop/amethyst-cluster</loc>');
    expect(xml).not.toContain('smoky-quartz-draft');
  });
});

test.describe('quick-look', () => {
  test('desktop: click or Enter opens it, hover does not, and Esc restores focus', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'hover and keyboard are desktop paths');
    await page.goto('/shop');
    await settled(page);
    const media = card(page, 'Amethyst').locator('.product-media');
    const dialog = page.getByRole('dialog', { name: 'TODO: Amethyst cluster' });
    await media.hover();
    await page.waitForTimeout(500);
    await expect(dialog).toBeHidden();
    await media.click();
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(/\/shop$/);
    // Moving the pointer away must not close it.
    await page.mouse.move(2, 2);
    await page.waitForTimeout(300);
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    const link = card(page, 'Rose quartz').locator('.product-link');
    await link.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'TODO: Rose quartz palm stone' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(link).toBeFocused();
  });

  test('touch: tapping a card opens the bottom sheet instead of navigating', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'touch path');
    await page.goto('/shop');
    await settled(page);
    await card(page, 'Amethyst').locator('.product-link').tap();
    await expect(page.getByRole('dialog', { name: 'TODO: Amethyst cluster' })).toBeVisible();
    await expect(page).toHaveURL(/\/shop$/);
    await page.getByRole('link', { name: 'View details' }).tap();
    await expect(page).toHaveURL(/\/shop\/amethyst-cluster$/);
  });
});

test.describe('bag', () => {
  test('add, persist across pages, change quantity, empty', async ({ page }) => {
    await page.goto('/shop/amethyst-cluster');
    await settled(page);
    await page.getByRole('button', { name: 'Increase quantity' }).click();
    await page.getByRole('button', { name: 'Add to bag' }).click();
    const bag = page.getByRole('dialog', { name: 'Bag' });
    await expect(bag).toBeVisible();
    await expect(bag.getByText('$76')).toBeVisible();
    // Guests see the member note, never a member price.
    await expect(bag.getByText('Course members save 10%.')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Bag, 2 items' })).toBeVisible();
    await page.getByRole('button', { name: 'Bag, 2 items' }).click();
    await bag.getByRole('button', { name: 'Decrease quantity' }).click();
    await bag.getByRole('button', { name: 'Remove' }).click();
    await expect(bag.getByText('Your bag is empty.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Bag', exact: true })).toBeAttached();
  });

  test('a sold-out line is explained and removed at checkout', async ({ page }) => {
    await page.goto('/shop');
    await page.evaluate(
      (id) =>
        localStorage.setItem(
          'es.cart',
          JSON.stringify([
            {
              productId: id,
              slug: 'clear-quartz-point',
              name: 'Clear quartz',
              priceCents: 2900,
              image: null,
              maxQty: 3,
              quantity: 1,
            },
          ]),
        ),
      CLEAR,
    );
    await page.reload();
    await page.getByRole('button', { name: 'Bag, 1 item' }).click();
    await page.getByRole('button', { name: 'Check out' }).click();
    await expect(page.getByRole('alert')).toHaveText(
      'Clear quartz just sold out, so we took it out of your bag.',
    );
    await expect(page.getByText('Your bag is empty.')).toBeVisible();
  });

  test('paid members see member prices everywhere after load', async ({ page }) => {
    const email = unique('member');
    await signIn(page, email);
    query(
      `INSERT INTO entitlements (id, user_id, type, source) SELECT '${crypto.randomUUID()}', id, 'course', 'comp' FROM user WHERE email = '${email}'`,
    );
    const res = await page.goto('/shop');
    // Cached HTML stays anonymous.
    expect(await res!.text()).not.toContain('Member price');
    await expect(card(page, 'Amethyst').getByText('Member price')).toBeVisible();
    await expect(card(page, 'Amethyst').getByText('$34.20')).toBeVisible();
    await expect(page.getByText('Your member price is applied.', { exact: false })).toBeVisible();
  });
});

test.describe('checkout API', () => {
  const post = (page: Page, items: unknown) =>
    page.request.post('/api/checkout/cart', { data: { items } });

  test('re-reads D1: rejects sold out, drafts, unknown ids and bad input before Stripe', async ({
    page,
  }) => {
    expect(await (await post(page, [{ productId: CLEAR, quantity: 1 }])).json()).toEqual({
      ok: false,
      error: 'stock',
      productId: CLEAR,
      stock: 0,
    });
    for (const productId of [DRAFT, 'nope']) {
      const res = await post(page, [{ productId, quantity: 1 }]);
      expect(res.status()).toBe(409);
      expect(await res.json()).toMatchObject({ error: 'unavailable', productId });
    }
    expect((await post(page, [{ productId: AMETHYST, quantity: 0 }])).status()).toBe(400);
    expect((await post(page, [{ productId: AMETHYST, quantity: 11 }])).status()).toBe(400);
    expect((await post(page, [])).status()).toBe(400);
  });
});

test.describe('Stripe webhook', () => {
  const stock = () =>
    query<{ stock: number }>(`SELECT stock FROM products WHERE id = '${AMETHYST}'`)[0]!.stock;

  test('rejects unsigned and forged events', async ({ page }) => {
    const event = { id: 'evt_forged', type: 'charge.refunded', data: { object: {} } };
    expect((await send(page, event, { 'content-type': 'application/json' })).status()).toBe(400);
    expect(
      (
        await send(page, event, {
          'stripe-signature': 't=1,v1=00',
          'content-type': 'application/json',
        })
      ).status(),
    ).toBe(400);
  });

  test('order created once, stock decremented, shown in the account, then refunded', async ({
    page,
  }) => {
    const email = unique('buyer');
    await signIn(page, email);
    const [{ id: userId }] = query<{ id: string }>(
      `SELECT id FROM user WHERE email = '${email}'`,
    ) as [{ id: string }];
    const sid = `cs_e2e_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const pi = `pi_${sid}`;
    const completed = {
      id: `evt_${sid}`,
      type: 'checkout.session.completed',
      data: {
        object: {
          id: sid,
          object: 'checkout.session',
          payment_status: 'paid',
          payment_intent: pi,
          client_reference_id: userId,
          customer_details: { email },
          amount_subtotal: 3800,
          amount_total: 4600,
          total_details: { amount_discount: 0, amount_shipping: 800, amount_tax: 0 },
          metadata: { kind: 'cart', items: `${AMETHYST}:1:3800` },
        },
      },
    };
    const before = stock();
    expect((await send(page, completed)).status()).toBe(200);
    expect((await send(page, completed)).status()).toBe(200); // replay
    const orders = query<{ status: string; total_cents: number; user_id: string }>(
      `SELECT status, total_cents, user_id FROM orders WHERE stripe_session_id = '${sid}'`,
    );
    expect(orders).toEqual([{ status: 'paid', total_cents: 4600, user_id: userId }]);
    expect(stock()).toBe(before - 1);
    await expect
      .poll(
        () =>
          query(
            `SELECT type FROM email_log WHERE type = 'admin_alert' AND related_id = (SELECT id FROM orders WHERE stripe_session_id = '${sid}')`,
          ).length,
      )
      .toBe(1);

    await page.goto('/account');
    await expect(page.getByText('1 × TODO: Amethyst cluster')).toBeVisible();
    await expect(page.getByText('$46')).toBeVisible();

    const refund = {
      id: `evt_r_${sid}`,
      type: 'charge.refunded',
      data: { object: { object: 'charge', refunded: true, payment_intent: pi } },
    };
    expect((await send(page, refund)).status()).toBe(200);
    expect(query(`SELECT status FROM orders WHERE stripe_session_id = '${sid}'`)).toEqual([
      { status: 'refunded' },
    ]);
    await page.reload();
    await expect(page.getByText('Refunded')).toBeVisible();
  });
});

test.describe('success page', () => {
  test('never cached; an unknown session gets a calm generic thanks', async ({ page }) => {
    const res = await page.goto('/shop/success?session_id=cs_test_unknown');
    expect(res?.status()).toBe(200);
    expect(res?.headers()['cache-control']).toBe('private, no-store');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Thank you.');
    await expect(page.getByText('If you completed checkout', { exact: false })).toBeVisible();
  });
});

for (const theme of ['light', 'dark'] as const) {
  test(`axe: shop, product, quick-look and bag in ${theme}`, async ({ page, isMobile }) => {
    await page.emulateMedia({ colorScheme: theme });
    const check = () => expectAccessible(page);
    await page.goto('/shop');
    await check();
    if (!isMobile) {
      await card(page, 'Amethyst').locator('.product-link').focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('dialog', { name: 'TODO: Amethyst cluster' })).toBeVisible();
      await check();
      await page.keyboard.press('Escape');
    }
    await page.goto('/shop/amethyst-cluster');
    await check();
    await page.getByRole('button', { name: 'Add to bag' }).click();
    await expect(page.getByRole('dialog', { name: 'Bag' })).toBeVisible();
    await check();
  });
}
