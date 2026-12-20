// Caching rule (SPEC §3): only anonymous public pages are cached, 60 s, per colo.
// Everything else (/account, /course*, /admin*, /api/*) never touches the cache.
import type { APIContext, MiddlewareNext } from 'astro';
import { defineMiddleware } from 'astro:middleware';
import { env, waitUntil } from 'cloudflare:workers';
import { verifyAccessJwt } from './server/access';
import { log } from './server/log';
import { CACHED } from './server/pageCache';

const PAGE_TTL_S = 60;

/** Cache key: path only, so ?utm_… links share one entry. */
const pageCacheKey = (origin: string, path: string) => new Request(origin + path);

const ADMIN = /^\/(api\/)?admin(\/|$)/;

// Same as public/_headers, which covers static files (those never reach the Worker).
// Cross-site POSTs are already refused by Astro's `security.checkOrigin` (on by default).
const SECURITY_HEADERS = {
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
};

export const onRequest = defineMiddleware(async (ctx, next) => {
  const res = await route(ctx, next);
  const out = new Response(res.body, res); // headers may be immutable
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
  return out;
});

const route = async (
  { request, url, locals }: APIContext,
  next: MiddlewareNext,
): Promise<Response> => {
  // Admin (SPEC §9.1): Access guards the edge; we verify its JWT too. `astro dev` only:
  // no Access in front, so it's open locally (never in a build).
  if (ADMIN.test(url.pathname)) {
    const email = import.meta.env.DEV
      ? 'dev@localhost'
      : await verifyAccessJwt(request.headers.get('cf-access-jwt-assertion'), {
          teamDomain: env.CF_ACCESS_TEAM_DOMAIN,
          aud: env.CF_ACCESS_AUD,
          jwks: env.CF_ACCESS_JWKS,
        });
    if (email === null) {
      log('warn', 'admin.denied', { route: url.pathname });
      return new Response('Unauthorized', {
        status: 401,
        headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain' },
      });
    }
    locals.adminEmail = email;
    const res = await next();
    const out = new Response(res.body, res); // headers may be immutable
    out.headers.set('Cache-Control', 'private, no-store');
    return out;
  }

  if (import.meta.env.DEV || request.method !== 'GET' || !CACHED.test(url.pathname)) return next();

  const cache = await caches.open('pages');
  const key = pageCacheKey(url.origin, url.pathname);
  // s-maxage is the edge TTL; browsers revalidate every time. Set on hits too: cache.match()
  // rewrites Cache-Control with the zone's Browser Cache TTL (4 h by default), which kept
  // browsers on a stale page + old JS for hours after a deploy.
  const fresh = (r: Response) => {
    const out = new Response(r.body, r);
    out.headers.set('Cache-Control', `public, max-age=0, s-maxage=${PAGE_TTL_S}`);
    return out;
  };
  const hit = await cache.match(key);
  if (hit) return fresh(hit);

  const res = await next();
  if (res.status !== 200 || res.headers.has('set-cookie')) return res;
  const out = fresh(res);
  waitUntil(cache.put(key, out.clone()));
  return out;
};
