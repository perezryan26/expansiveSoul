import type { APIRoute } from 'astro';
import { DOMAIN, SITE_URL } from '../lib/site';

// Staging and local are never indexed.
export const GET: APIRoute = () => {
  const indexable = !DOMAIN.startsWith('staging.') && !DOMAIN.startsWith('localhost');
  const body = indexable
    ? `User-agent: *\nDisallow: /admin\nDisallow: /api\nDisallow: /account\n\nSitemap: ${SITE_URL}/sitemap.xml\n`
    : 'User-agent: *\nDisallow: /\n';
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
