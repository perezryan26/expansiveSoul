import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createHmac, createPrivateKey, createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';

/** Query the local D1 that `wrangler dev` is serving (test helper). */
export function query<T = Record<string, unknown>>(sql: string, tries = 5): T[] {
  try {
    const out = execFileSync(
      'pnpm',
      ['exec', 'wrangler', 'd1', 'execute', 'DB', '--local', '--json', '--command', sql],
      { env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' }, encoding: 'utf8' },
    );
    return JSON.parse(out)[0].results as T[];
  } catch (e) {
    // Workers write in parallel, each from its own process: a locked database is worth a retry.
    const out = String((e as { stdout?: string }).stdout ?? '');
    if (tries > 1 && out.includes('SQLITE_BUSY')) return query(sql, tries - 1);
    throw new Error(`${(e as Error).message}\n${out}`, { cause: e });
  }
}

/** Cloudflare's dummy token, accepted by the test secret key. */
export const DUMMY_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';

/** Sign in through the real pipeline: request a magic link, then open it. */
export async function signIn(
  page: import('@playwright/test').Page,
  email: string,
  next = '/account',
) {
  const res = await page.request.post('/api/signin', {
    data: { email, next, turnstileToken: DUMMY_TOKEN },
  });
  if (!res.ok()) throw new Error(`signin ${res.status()}`);
  await page.goto(magicLinkPath(email, next));
}

/** The verify URL from the latest magic link sent to `email` (as in the email). */
export function magicLinkPath(email: string, next = '/account') {
  const [row] = query<{ id: string }>(
    `SELECT identifier id FROM verification WHERE value LIKE '%"${email}"%' ORDER BY created_at DESC LIMIT 1`,
  );
  const token = row!.id.replace(/^magic-link:/, '');
  return `/api/auth/magic-link/verify?token=${token}&callbackURL=${encodeURIComponent(next)}&errorCallbackURL=%2Fsignin`;
}

/** Wait for hydration and finite transitions (e.g. a button fading in) before axe looks. */
export async function settled(page: import('@playwright/test').Page) {
  // Not networkidle: Turnstile keeps a request open.
  await page.waitForFunction(
    () => !document.querySelector('astro-island[ssr]:is([client="load"], [client="idle"])'),
  );
  // Hydration re-renders a frame or two later (a submit button turns enabled), and only then
  // do its transitions exist to wait for.
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
  // Finish rather than wait: a fade inside a skipped `content-visibility: auto` section freezes
  // partway and would never end.
  await page.evaluate(() => {
    for (const a of document.getAnimations())
      if (a.effect?.getComputedTiming().iterations !== Infinity) a.finish();
  });
}

export const unique = (tag: string) =>
  `e2e-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;

export const userId = (email: string) =>
  query<{ id: string }>(`SELECT id FROM user WHERE email = '${email}'`)[0]?.id ?? '';

/** Post a Stripe event signed with the local STRIPE_WEBHOOK_SECRET (or with `headers`). */
const secret = /^STRIPE_WEBHOOK_SECRET=(.*)$/m.exec(readFileSync('.dev.vars', 'utf8'))?.[1] ?? '';
export function sendStripeEvent(page: Page, event: object, headers?: Record<string, string>) {
  const data = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac('sha256', secret).update(`${t}.${data}`).digest('hex');
  return page.request.post('/api/stripe/webhook', {
    data,
    headers: headers ?? {
      'stripe-signature': `t=${t},v1=${v1}`,
      'content-type': 'application/json',
    },
  });
}

/** axe: zero serious/critical issues (SPEC §15). */
export async function expectAccessible(page: Page) {
  await settled(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
}

/** A Cloudflare Access JWT signed with the e2e test key (see playwright.config.ts). */
const accessKey = JSON.parse(readFileSync('e2e/access-key.json', 'utf8')) as {
  private: import('node:crypto').JsonWebKey;
};
export function accessJwt(claims: Record<string, unknown> = {}) {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'RS256', kid: 'e2e', typ: 'JWT' })}.${b64({
    aud: ['e2e-aud'],
    iss: 'https://e2e.cloudflareaccess.com',
    email: 'admin@example.com',
    iat: now,
    exp: now + 600,
    ...claims,
  })}`;
  const sig = createSign('RSA-SHA256')
    .update(body)
    .sign(createPrivateKey({ key: accessKey.private, format: 'jwk' }));
  return `${body}.${sig.toString('base64url')}`;
}
export const adminHeaders = () => ({ 'cf-access-jwt-assertion': accessJwt() });
