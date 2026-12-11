import { env } from 'cloudflare:workers';
import type { APIRoute } from 'astro';
import { and, eq, gt, max } from 'drizzle-orm';
import { getDb } from '../db';
import { events } from '../db/schema';
import { SITE_URL } from '../lib/site';

// Events live on the landing page (they link out to external RSVPs), so they
// show up as the landing page's lastmod. Later phases add /course, /shop, products.
export const GET: APIRoute = async () => {
  const [latest] = await getDb(env.DB)
    .select({ at: max(events.updatedAt) })
    .from(events)
    .where(and(eq(events.status, 'published'), gt(events.endsAt, new Date())));

  const urls: { path: string; lastmod?: Date | null }[] = [
    { path: '/', lastmod: latest?.at },
    ...['privacy', 'terms', 'shipping-returns', 'health'].map((s) => ({ path: `/legal/${s}` })),
  ];
  const body =
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls
      .map(
        (u) =>
          `  <url><loc>${new URL(u.path, SITE_URL).href}</loc>${
            u.lastmod ? `<lastmod>${new Date(u.lastmod).toISOString()}</lastmod>` : ''
          }</url>`,
      )
      .join('\n') +
    '\n</urlset>\n';
  return new Response(body, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
