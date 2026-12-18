import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { DUMMY_TOKEN, magicLinkPath, query, settled, signIn } from './db';

const unique = (tag: string) =>
  `e2e-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
const userId = (email: string) =>
  query<{ id: string }>(`SELECT id FROM user WHERE email = '${email}'`)[0]!.id;
const grantCourse = (email: string) =>
  query(
    `INSERT INTO entitlements (id, user_id, type, source) VALUES ('${crypto.randomUUID()}', '${userId(email)}', 'course', 'comp')`,
  );

test.describe('sign in', () => {
  test('magic link from the form lands on ?next and shows the account', async ({ page }) => {
    const email = unique('ml');
    await page.goto('/signin?next=/account');
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
    await expect(page.getByText('Check your inbox.')).toBeVisible({ timeout: 15_000 });
    expect(
      query(`SELECT status FROM email_log WHERE type = 'magic_link' AND to_email = '${email}'`),
    ).toHaveLength(1);

    await page.goto(magicLinkPath(email));
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByRole('heading', { name: 'Your account' })).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();
    await expect(page.getByText('Not yet.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Your account' })).toBeVisible();
    // Sessions never store the IP (SPEC §2).
    expect(query(`SELECT ip_address ip FROM session WHERE user_id = '${userId(email)}'`)).toEqual([
      { ip: '' },
    ]);
  });

  test('a used link explains itself and offers a new one', async ({ page }) => {
    const email = unique('reuse');
    await page.request.post('/api/signin', { data: { email, turnstileToken: DUMMY_TOKEN } });
    const link = magicLinkPath(email);
    await page.goto(link);
    await expect(page).toHaveURL(/\/account$/);
    await page.context().clearCookies();
    await page.goto(link);
    await expect(page).toHaveURL(/\/signin\?error=/);
    await expect(page.getByRole('alert')).toContainText('expired or was already used');
  });

  test('/account requires sign-in', async ({ page }) => {
    await page.goto('/account');
    await expect(page).toHaveURL(/\/signin\?next=\/account$/);
  });

  test('Google sign-in starts OAuth at Google', async ({ page }) => {
    await page.route('https://accounts.google.com/**', (r) => r.fulfill({ body: 'google' }));
    await page.goto('/signin');
    await page.getByRole('button', { name: 'Continue with Google' }).click();
    await expect(page).toHaveURL(
      /^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?.*client_id=/,
    );
  });

  test('email sign-in cannot skip the form pipeline', async ({ request }) => {
    const email = unique('bypass');
    const direct = await request.post('/api/auth/sign-in/magic-link', { data: { email } });
    expect(direct.status()).toBe(404);
    const noToken = await request.post('/api/signin', { data: { email } });
    expect(noToken.status()).toBe(403);
    expect(query(`SELECT id FROM verification WHERE value LIKE '%"${email}"%'`)).toEqual([]);
  });
});

test.describe('account', () => {
  test('paid status comes from the entitlement', async ({ page }) => {
    const email = unique('paid');
    await signIn(page, email);
    grantCourse(email);
    await page.reload();
    await expect(page.getByText('Full access')).toBeVisible();
    const me = await page.request.get('/api/me');
    expect(me.headers()['cache-control']).toBe('private, no-store');
    expect(await me.json()).toEqual({ signedIn: true, isPaid: true, avatar: null });
  });

  test('cached pages stay anonymous; user state arrives after paint', async ({ page }) => {
    const email = unique('cache');
    await signIn(page, email);
    expect((await page.goto('/account'))?.headers()['cache-control']).toBe('private, no-store');

    const res = await page.goto('/');
    expect(res?.headers()['cache-control']).toBe('public, max-age=0, s-maxage=60');
    const html = await res!.text();
    expect(html).not.toContain(email);
    expect(html).toContain('aria-label="Sign in"');
    await expect(page.getByRole('link', { name: 'Your account' })).toHaveAttribute(
      'href',
      '/account',
    );
  });

  test('sign out', async ({ page }) => {
    await signIn(page, unique('out'));
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/$/);
    expect(await (await page.request.get('/api/me')).json()).toMatchObject({ signedIn: false });
  });

  test('delete removes the user, sessions and entitlements', async ({ page }) => {
    const email = unique('del');
    await signIn(page, email);
    grantCourse(email);
    const id = userId(email);
    await page.getByRole('button', { name: 'Delete account…' }).click();
    const sheet = page.getByRole('dialog', { name: 'Delete your account?' });
    // Focus starts on a safe control, never the destructive one.
    await expect(sheet.getByRole('button', { name: 'Delete account' })).not.toBeFocused();
    await sheet.getByRole('button', { name: 'Delete account' }).click();
    await expect(page).toHaveURL(/\/$/);
    for (const table of ['user', 'session', 'account', 'entitlements'])
      expect(
        query(`SELECT * FROM ${table} WHERE ${table === 'user' ? 'id' : 'user_id'} = '${id}'`),
      ).toEqual([]);
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`axe: /account and the delete sheet in ${theme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await signIn(page, unique('axe'));
      await page.getByRole('button', { name: 'Delete account…' }).click();
      await settled(page);
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
    });
  }
});
