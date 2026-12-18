import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, query, sendStripeEvent, settled, signIn, unique, userId } from './db';

// Bunny is faked in e2e (--var BUNNY_*); never load the real player.
test.beforeEach(async ({ page }) => {
  await page.route('https://iframe.mediadelivery.net/**', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<title>player</title>' }),
  );
});

const MEMBERS_ONLY = ['(members)', 'l1-breath', 'l1-reflect', 'Noticing comes first'];

/** Scroll a client:visible block into view and wait for it to hydrate. */
async function block(page: Page, id: string) {
  const el = page.locator(`[data-block="${id}"]`);
  await el.scrollIntoViewIfNeeded();
  await expect(el.locator('astro-island[ssr]')).toHaveCount(0);
  return el;
}

async function paidUser(page: Page, tag: string) {
  const email = unique(tag);
  await signIn(page, email, '/course');
  query(
    `INSERT INTO entitlements (id, user_id, type, source) VALUES ('${crypto.randomUUID()}', '${userId(email)}', 'course', 'comp')`,
  );
  return email;
}

test.describe('preview (visitor and free)', () => {
  test('honest preview: free preview, locked lessons with outlines, sign-in CTA', async ({
    page,
  }) => {
    const res = await page.goto('/course');
    expect(res?.headers()['cache-control']).toBe('private, no-store');
    await expect(page.getByRole('heading', { name: 'What you’ll learn' })).toBeVisible();
    await expect(page.locator('.preview-card.locked')).toHaveCount(2);
    await expect(page.getByText('Box breathing')).toBeVisible(); // a locked outline
    await expect(page.getByText('Includes 10% off the store, forever')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign in to get the course' })).toHaveAttribute(
      'href',
      '/signin?next=/course%23enroll',
    );
  });

  test('lesson 1 sends preview blocks only; members’ blocks never reach the HTML', async ({
    page,
  }) => {
    const res = await page.goto('/course/arriving');
    const html = (await res?.text()) ?? '';
    for (const s of MEMBERS_ONLY) expect(html).not.toContain(s);
    await expect(page.getByText('The rest of this lesson is for members')).toBeVisible();
    await expect(page.locator('[data-block]')).toHaveCount(2);
  });

  test('direct URLs to paid lessons and their videos are denied', async ({ page }) => {
    await page.goto('/course/box-breathing');
    await expect(page).toHaveURL(/\/course#lesson-box-breathing$/);
    expect((await page.request.get('/api/course/video?block=l2-video')).status()).toBe(401);
    // Preview videos are public, signed and short-lived.
    const trailer = await page.request.get('/api/course/video?block=l1-welcome');
    const { url } = (await trailer.json()) as { url: string };
    expect(url).toMatch(
      /^https:\/\/iframe\.mediadelivery\.net\/embed\/e2e-lib\/[^?]+\?token=[0-9a-f]{64}&expires=\d+/,
    );

    const email = unique('free');
    await signIn(page, email, '/course');
    await expect(page.getByRole('button', { name: 'Get the course' })).toBeVisible();
    expect((await page.request.get('/api/course/video?block=l2-video')).status()).toBe(403);
    const save = await page.request.post('/api/course/progress', {
      data: { lessonId: 'lesson-2', lastBlock: 'l2-text' },
    });
    expect(save.status()).toBe(403);
    await page.goto('/course/everyday-practice');
    await expect(page).toHaveURL(/\/course#lesson-everyday-practice$/);
  });

  test('course checkout: signed out goes to sign-in, a Stripe failure comes back calmly', async ({
    page,
  }) => {
    await page.goto('/course');
    const out = await page.request.post('/api/checkout/course', { maxRedirects: 0 });
    expect(out.status()).toBe(303);
    expect(out.headers().location).toBe('/signin?next=/course%23enroll');

    await signIn(page, unique('checkout'), '/course');
    // Local Stripe key is a placeholder, so session creation fails.
    await page.getByRole('button', { name: 'Get the course' }).click();
    await expect(page).toHaveURL(/checkout=error/);
    await expect(page.getByRole('alert')).toContainText('couldn’t open checkout');
  });
});

test.describe('purchase and refund via webhook', () => {
  test('purchase grants access once (welcome emailed); a refund revokes it', async ({ page }) => {
    const email = unique('student');
    await signIn(page, email, '/course');
    const uid = userId(email);
    const sid = `cs_e2e_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const completed = {
      id: `evt_${sid}`,
      type: 'checkout.session.completed',
      data: {
        object: {
          id: sid,
          object: 'checkout.session',
          payment_status: 'paid',
          payment_intent: `pi_${sid}`,
          client_reference_id: uid,
          customer_details: { email },
          metadata: { kind: 'course' },
        },
      },
    };
    expect((await sendStripeEvent(page, completed)).status()).toBe(200);
    expect((await sendStripeEvent(page, completed)).status()).toBe(200); // replay
    expect(
      query(`SELECT source FROM entitlements WHERE user_id = '${uid}' AND revoked_at IS NULL`),
    ).toEqual([{ source: 'stripe' }]);
    await expect
      .poll(
        () =>
          query(`SELECT 1 FROM email_log WHERE type = 'course_welcome' AND related_id = '${uid}'`)
            .length,
      )
      .toBe(1);

    await page.goto('/course');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your course');
    await page.goto('/course/box-breathing');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/steady rhythm/);
    expect((await page.request.get('/api/course/video?block=l2-video')).status()).toBe(200);

    const refund = {
      id: `evt_r_${sid}`,
      type: 'charge.refunded',
      data: { object: { object: 'charge', refunded: true, payment_intent: `pi_${sid}` } },
    };
    expect((await sendStripeEvent(page, refund)).status()).toBe(200);
    await page.goto('/course/box-breathing');
    await expect(page).toHaveURL(/\/course#lesson-box-breathing$/);
    expect((await page.request.get('/api/course/video?block=l2-video')).status()).toBe(403);
  });
});

test.describe('paid lesson', () => {
  test('health note before the first breath only; responses and progress persist across devices', async ({
    page,
    browser,
  }) => {
    test.slow(); // two browsers, a breath exercise and several autosaves
    const email = await paidUser(page, 'learner');
    await page.goto('/course/arriving');
    await settled(page);

    // First breath exercise: the health acknowledgement comes first.
    const pacer = await block(page, 'l1-breath');
    await pacer.getByRole('button', { name: 'Begin' }).click();
    const sheet = page.getByRole('dialog', { name: 'Before you breathe' });
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: 'I understand, begin' }).click();
    await expect(sheet).toBeHidden();
    await expect(pacer.getByRole('button', { name: 'Stop' })).toBeVisible();
    await pacer.getByRole('button', { name: 'Stop' }).click();

    const reflection = (await block(page, 'l1-reflect')).getByLabel(/What did you notice/);
    await reflection.fill('My shoulders softened.');
    await expect(page.getByText('Saved')).toBeVisible();
    await (await block(page, 'l1-check')).getByLabel('Belly').check();
    await expect(page.getByText('belly breathing feels slower', { exact: false })).toBeVisible();
    await expect
      .poll(() => query(`SELECT block_id FROM lesson_responses ORDER BY block_id`).length)
      .toBeGreaterThan(0);

    // Another device: same account, fresh browser.
    const other = await browser.newContext();
    const page2 = await other.newPage();
    await page2.route('https://iframe.mediadelivery.net/**', (r) => r.fulfill({ body: '' }));
    await signIn(page2, email, '/course');
    await expect(page2.getByRole('link', { name: 'Continue where you left off' })).toHaveAttribute(
      'href',
      /^\/course\/arriving#block-l1-/,
    );
    await page2.goto('/course/arriving');
    await expect(page2.getByLabel(/What did you notice/)).toHaveValue('My shoulders softened.');
    await expect(page2.locator('[data-block="l1-check"]').getByLabel('Belly')).toBeChecked();

    // Acknowledged once: no sheet the second time.
    const pacer2 = await block(page2, 'l1-breath');
    await pacer2.getByRole('button', { name: 'Begin' }).click();
    await expect(pacer2.getByRole('button', { name: 'Stop' })).toBeVisible();
    await expect(page2.getByRole('dialog', { name: 'Before you breathe' })).toHaveCount(0);

    // Reaching the end completes the lesson.
    await page2.locator('[data-lesson-end]').scrollIntoViewIfNeeded();
    await expect(page2.locator('[data-lesson-end]')).toHaveClass(/is-complete/);
    await expect
      .poll(
        () =>
          query(
            `SELECT completed_at FROM lesson_progress WHERE user_id = '${userId(email)}' AND completed_at IS NOT NULL`,
          ).length,
      )
      .toBe(1);
    await page2.goto('/course');
    await expect(page2.getByText('1 of 3 lessons complete')).toBeVisible();
    await other.close();
  });

  test('responses must match their block; bad ids are rejected', async ({ page }) => {
    await paidUser(page, 'strict');
    const post = (data: object) => page.request.post('/api/course/response', { data });
    expect((await post({ blockId: 'l1-reflect', response: { answers: [0] } })).status()).toBe(400);
    expect((await post({ blockId: 'l1-intro', response: { text: 'x' } })).status()).toBe(400);
    expect((await post({ blockId: 'l1-reflect', response: { text: 'ok' } })).status()).toBe(200);
    const progress = (data: object) => page.request.post('/api/course/progress', { data });
    expect((await progress({ lessonId: 'lesson-1', lastBlock: 'l2-text' })).status()).toBe(400);
  });
});

for (const theme of ['light', 'dark'] as const) {
  test(`axe: course preview, paid home, lesson and health sheet in ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/course');
    await expectAccessible(page);
    await page.goto('/course/arriving');
    await expectAccessible(page);
    await paidUser(page, `axe-${theme}`);
    await page.goto('/course');
    await expectAccessible(page);
    await page.goto('/course/arriving');
    await expectAccessible(page);
    const pacer = await block(page, 'l1-breath');
    await pacer.getByRole('button', { name: 'Begin' }).click();
    await expect(page.getByRole('dialog', { name: 'Before you breathe' })).toBeVisible();
    await expectAccessible(page);
  });
}
