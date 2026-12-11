import { execFileSync } from 'node:child_process';

/** Query the local D1 that `wrangler dev` is serving (test helper). */
export function query<T = Record<string, unknown>>(sql: string): T[] {
  const out = execFileSync(
    'pnpm',
    ['exec', 'wrangler', 'd1', 'execute', 'DB', '--local', '--json', '--command', sql],
    {
      env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' },
      encoding: 'utf8',
    },
  );
  return JSON.parse(out)[0].results as T[];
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
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
}
