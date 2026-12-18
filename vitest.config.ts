import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

// Unit tests run inside workerd with real D1 (migrated from drizzle/), so server
// modules that import `cloudflare:workers` work unchanged. Storage is isolated per test.
export default defineConfig(async () => ({
  plugins: [
    cloudflareTest({
      main: './test/worker.ts',
      wrangler: { configPath: './wrangler.toml' },
      miniflare: {
        bindings: {
          TEST_MIGRATIONS: await readD1Migrations('./drizzle'),
          IP_HASH_SALT: 'test-salt',
          TURNSTILE_SECRET_KEY: 'test-secret',
          RESEND_API_KEY: '',
          ALERT_EMAILS: 'admin@example.com',
          BETTER_AUTH_SECRET: 'test-secret-0123456789abcdef0123456789',
        },
      },
    }),
  ],
  test: {
    include: ['src/**/*.test.ts'],
    setupFiles: ['./test/setup.ts'],
  },
}));
