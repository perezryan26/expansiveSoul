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
