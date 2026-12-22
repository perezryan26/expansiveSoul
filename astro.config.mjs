// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import preact from '@astrojs/preact';
import react from '@astrojs/react';

// Public-site form islands are Preact (no compat: ~4 KB runtime vs React's ~65 KB)
// to fit the landing JS budget (SPEC §13). Everything else, incl. admin, is React.
const PREACT = ['**/components/forms/**', '**/components/shop/**', '**/components/course/**'];

export default defineConfig({
  output: 'server',
  // The dev toolbar pins a grey pill to the bottom of every page under `astro dev`.
  devToolbar: { enabled: false },
  // Better Auth owns sessions (D1); don't provision Astro's KV session store.
  session: false,
  // Product/event images are pre-resized in the browser and served from R2,
  // so only local assets need transforming, and that happens at build: $0.
  // `pnpm demo` keeps its made-up data in its own local database.
  adapter: cloudflare({
    imageService: 'compile',
    ...(process.env.DEMO && { persistState: { path: '.wrangler/demo' } }),
  }),
  integrations: [preact({ include: PREACT }), react({ exclude: PREACT })],
  // signin.html is served at /signin (no trailing-slash redirect; matches canonicals).
  build: { format: 'file' },
  prefetch: { prefetchAll: false, defaultStrategy: 'hover' },
});
