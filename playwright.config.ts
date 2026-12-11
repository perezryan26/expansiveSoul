import { defineConfig, devices } from '@playwright/test';
import { readFileSync } from 'node:fs';

const PORT = 8787;
// Admin e2e signs Access JWTs with a test-only key; the Worker trusts its public half.
const access = JSON.parse(readFileSync('e2e/access-key.json', 'utf8')) as { public: object };
const JWKS = JSON.stringify({ keys: [access.public] });

// Runs against the built Worker in `wrangler dev` (SPEC §15). `pnpm test:e2e` builds first.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    // Headless Chrome renders WebGL in software unless told otherwise; on macOS use the real
    // GPU so the live background is tested (CI on Linux covers the no-GPU fallback).
    launchOptions: process.platform === 'darwin' ? { args: ['--use-angle=metal'] } : {},
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    // Fresh schema + seed, then the built Worker. DOMAIN matches the port so auth
    // origin checks and magic-link URLs point here. The limiter itself is unit-tested;
    // here it's raised so repeated runs from localhost don't lock themselves out.
    command: `pnpm db:migrate:local && pnpm db:seed:local && wrangler dev --port ${PORT} --var RATE_LIMIT_PER_HOUR:10000 --var DOMAIN:localhost:${PORT} --var BUNNY_LIBRARY_ID:e2e-lib --var BUNNY_TOKEN_KEY:e2e-key --var CF_ACCESS_TEAM_DOMAIN:e2e.cloudflareaccess.com --var CF_ACCESS_AUD:e2e-aud --var CF_ACCESS_JWKS:'${JWKS}'`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    env: { WRANGLER_HIDE_BANNER: 'true' },
  },
});
