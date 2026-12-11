import { defineConfig, devices } from '@playwright/test';

const PORT = 8787;

// Runs against the built Worker in `wrangler dev` (SPEC §15). `pnpm test:e2e` builds first.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    // Fresh schema + seed, then the built Worker. DOMAIN matches the port so auth
    // origin checks and magic-link URLs point here. The limiter itself is unit-tested;
    // here it's raised so repeated runs from localhost don't lock themselves out.
    command: `pnpm db:migrate:local && pnpm db:seed:local && wrangler dev --port ${PORT} --var RATE_LIMIT_PER_HOUR:10000 --var DOMAIN:localhost:${PORT} --var BUNNY_LIBRARY_ID:e2e-lib --var BUNNY_TOKEN_KEY:e2e-key`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    env: { WRANGLER_HIDE_BANNER: 'true' },
  },
});
