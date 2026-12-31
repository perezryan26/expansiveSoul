import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { confirmPath, DUMMY_TOKEN, PASSWORD, query, resetPath, settled, signIn } from './db';

const unique = (tag: string) =>
  `e2e-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
const userId = (email: string) =>
  query<{ id: string }>(`SELECT id FROM user WHERE email = '${email}'`)[0]!.id;
const grantCourse = (email: string) =>
  query(
    `INSERT INTO entitlements (id, user_id, type, source) VALUES ('${crypto.randomUUID()}', '${userId(email)}', 'course', 'comp')`,
  );

const emails = (email: string) =>
  query<{ type: string }>(
    `SELECT type FROM email_log WHERE to_email = '${email}' ORDER BY created_at`,
  ).map((e) => e.type);
const post = (page: Page, path: string, data: object) =>
  page.request.post(`/api/${path}`, { data: { turnstileToken: DUMMY_TOKEN, ...data } });

test.describe('sign in', () => {
  test('create an account, confirm it, land on ?next', async ({ page }) => {
    const email = unique('new');
    await page.goto('/signin?next=/course');
    await page.getByRole('link', { name: 'Create an account' }).click();
    await expect(page).toHaveURL(/\/signup\?next=%2Fcourse$/);
    await page.getByLabel('Email').fill(email);
    await page.getByLabel(/^Password/).fill('short');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText('Please use at least 8 characters.')).toBeVisible();
    await page.getByLabel(/^Password/).fill(PASSWORD);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText('Check your inbox.')).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => emails(email)).toEqual(['auth_confirm']);

    // Not signed in, and can't be, until the address is confirmed.
    expect(await (await page.request.get('/api/me')).json()).toMatchObject({ signedIn: false });
    const early = await post(page, 'signin', { email, password: PASSWORD });
    expect(early.status()).toBe(403);
    expect(await early.json()).toEqual({ ok: false, error: 'unconfirmed' });
    await expect.poll(() => emails(email)).toEqual(['auth_confirm', 'auth_confirm']);

    await page.goto(confirmPath(email, '/course'));
    await expect(page).toHaveURL(/\/course$/);
    await page.goto('/account');
    await expect(page.getByText(email)).toBeVisible();
    // Sessions never store the IP (SPEC §2).
    expect(query(`SELECT ip_address ip FROM session WHERE user_id = '${userId(email)}'`)).toEqual([
      { ip: '' },
    ]);
  });

  test('the sign-up link keeps ?next before the page has hydrated', async ({ page }) => {
    await page.route('**/_astro/*.js', (route) => route.abort());
    await page.goto('/signin?next=/course');
    await page.getByRole('link', { name: 'Create an account' }).click();
    await expect(page).toHaveURL(/\/signup\?next=%2Fcourse$/);
    await page.locator('.auth-switch a').click();
    await expect(page).toHaveURL(/\/signin\?next=%2Fcourse$/);
  });

  test('sign in with the form; a wrong password says so', async ({ page }) => {
    const email = unique('pw');
    await signIn(page, email);
    await page.context().clearCookies();
    await page.goto('/signin?next=/course');
    await page.getByLabel('Email').fill(email);
    const password = page.getByLabel('Password', { exact: true });
    await password.fill('not the password');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('don’t match', { timeout: 15_000 });

    await password.fill(PASSWORD);
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(password).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.waitForURL((url) => url.pathname === '/course');
    expect(await (await page.request.get('/api/me')).json()).toMatchObject({ signedIn: true });
  });

  test('forgot password: emails a link that works once and signs out other devices', async ({
    page,
    browser,
  }) => {
    const email = unique('reset');
    const other = await (await browser.newContext()).newPage();
    await signIn(other, email);

    await page.goto('/signin');
    await page.getByRole('link', { name: 'Forgot password?' }).click();
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Email me a reset link' }).click();
    await expect(page.getByText('Check your inbox.')).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => emails(email)).toContain('auth_reset');

    const link = resetPath(email);
    await page.goto(link);
    await expect(page.getByLabel(/^New password/)).toBeVisible();
    expect(page.url()).toMatch(/\/reset-password$/); // the token leaves the address bar
    await page.getByLabel(/^New password/).fill('a different passphrase');
    await page.getByRole('button', { name: 'Save password' }).click();
    await expect(page.getByText('Your password is changed.')).toBeVisible({ timeout: 15_000 });

    expect(await (await other.request.get('/api/me')).json()).toMatchObject({ signedIn: false });
    const tries = { old: PASSWORD, fresh: 'a different passphrase' };
    expect((await post(page, 'signin', { email, password: tries.old })).status()).toBe(401);
    expect((await post(page, 'signin', { email, password: tries.fresh })).status()).toBe(200);
    const again = await post(page, 'reset-password', {
      token: link.split('#')[1],
      password: 'one more passphrase',
    });
    expect(await again.json()).toEqual({ ok: false, error: 'link_expired' });
    await other.context().close();
  });

  test('sign-up and reset never reveal whether an address is registered', async ({ page }) => {
    const [known, unknown] = [unique('known'), unique('unknown')];
    await signIn(page, known);
    await page.context().clearCookies();
    for (const [path, extra] of [
      ['signup', { password: 'an attacker password' }],
      ['forgot-password', {}],
    ] as const) {
      const a = await post(page, path, { email: known, ...extra });
      const b = await post(page, path, { email: unknown, ...extra });
      expect([a.status(), await a.json()]).toEqual([b.status(), await b.json()]);
    }
    await expect.poll(() => emails(known)).toContain('auth_exists');
    // The existing password is untouched.
    const taken = await post(page, 'signin', { email: known, password: 'an attacker password' });
    expect(taken.status()).toBe(401);
  });

  test('a stranger’s sign-up can’t survive the owner’s password reset', async ({ page }) => {
    const email = unique('squat');
    await post(page, 'signup', { email, password: 'squatter password' });
    await post(page, 'signup', { email, password: PASSWORD });
    // The owner's own attempt must not confirm the stranger's password.
    await expect.poll(() => emails(email).sort()).toEqual(['auth_confirm', 'auth_exists']);
    await post(page, 'forgot-password', { email });
    const token = resetPath(email).split('#')[1];
    expect((await post(page, 'reset-password', { token, password: PASSWORD })).ok()).toBe(true);
    expect((await post(page, 'signin', { email, password: 'squatter password' })).status()).toBe(
      401,
    );
    expect((await post(page, 'signin', { email, password: PASSWORD })).status()).toBe(200);
  });

  test('expired and forged confirmation links explain themselves', async ({ page }) => {
    const email = unique('exp');
    await post(page, 'signup', { email, password: PASSWORD });
    for (const link of [
      confirmPath(email, '/account', -10),
      `${confirmPath(email)}`.replace('token=ey', 'token=xx'),
    ]) {
      await page.goto(link);
      await expect(page).toHaveURL(/\/signin\?error=link_expired$/);
      await expect(page.getByRole('alert')).toContainText('expired');
    }
    // An off-site ?next is ignored.
    await page.goto(confirmPath(email, 'https://example.com/'));
    await expect(page).toHaveURL(/\/account$/);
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

  test('nothing skips the form pipeline', async ({ request }) => {
    const data = { email: unique('bypass'), password: PASSWORD, name: '', newPassword: PASSWORD };
    for (const path of [
      'sign-in/email',
      'sign-up/email',
      'request-password-reset',
      'reset-password',
      'send-verification-email',
      'change-password',
      'verify-password',
    ])
      expect((await request.post(`/api/auth/${path}`, { data })).status(), path).toBe(404);
    for (const path of ['signin', 'signup', 'forgot-password', 'reset-password'])
      expect((await request.post(`/api/${path}`, { data })).status(), path).toBe(403);
    expect(query(`SELECT id FROM user WHERE email = '${data.email}'`)).toEqual([]);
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
