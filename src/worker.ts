// Worker entry: Astro handles requests; the weekly cron exports D1 to R2 (SPEC §14).
import { handle } from '@astrojs/cloudflare/handler';
import { backupD1 } from './server/backup';

export default {
  fetch: handle,
  scheduled(_event, env, ctx) {
    ctx.waitUntil(backupD1(env));
  },
} satisfies ExportedHandler<Env>;
