// Caching rule (SPEC §3): only anonymous public pages are cached, 60 s, per colo.
// Everything else (/account, /course*, /admin*, /api/*) never touches the cache.
import { defineMiddleware } from 'astro:middleware';
import { waitUntil } from 'cloudflare:workers';

/** `/`, `/shop`, `/shop/[slug]`. These pages must never read the session. */
const CACHED = /^\/(shop(\/[^/]+)?)?$/;
const PAGE_TTL_S = 60;

/** Cache key: path only, so ?utm_… links share one entry. */
const pageCacheKey = (origin: string, path: string) => new Request(origin + path);

export const onRequest = defineMiddleware(async ({ request, url }, next) => {
  if (import.meta.env.DEV || request.method !== 'GET' || !CACHED.test(url.pathname)) return next();

  const cache = await caches.open('pages');
  const key = pageCacheKey(url.origin, url.pathname);
  const hit = await cache.match(key);
  if (hit) return hit;

  const res = await next();
  if (res.status !== 200 || res.headers.has('set-cookie')) return res;
  const out = new Response(res.body, res);
  // s-maxage is the edge TTL; browsers revalidate every time.
  out.headers.set('Cache-Control', `public, max-age=0, s-maxage=${PAGE_TTL_S}`);
  waitUntil(cache.put(key, out.clone()));
  return out;
});
