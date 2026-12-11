// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import react from '@astrojs/react';

export default defineConfig({
  output: 'server',
  // Better Auth owns sessions (D1); don't provision Astro's KV session store.
  session: false,
  // Product/event images are pre-resized in the browser and served from R2,
  // so only local assets need transforming, and that happens at build: $0.
  adapter: cloudflare({ imageService: 'compile' }),
  integrations: [react()],
  prefetch: { prefetchAll: false, defaultStrategy: 'hover' },
});
