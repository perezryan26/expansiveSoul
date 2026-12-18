import { env } from 'cloudflare:workers';
import type { APIRoute } from 'astro';
import { and, eq, gt, max } from 'drizzle-orm';
import { getDb } from '../db';
import { events } from '../db/schema';
import { LESSONS } from '../content/course/lessons';
import { hasPreview } from '../server/course';
import { activeProducts } from '../server/products';
import { SITE_URL } from '../lib/site';

// Events live on the landing page (they link out to external RSVPs), so they
// show up as the landing page's lastmod. Lessons with a public intro are listed.
export const GET: APIRoute = async () => {
  const db = getDb(env.DB);
  const items = await activeProducts(db);
  const [latest] = await db
    .select({ at: max(events.updatedAt) })
    .from(events)
    .where(and(eq(events.status, 'published'), gt(events.endsAt, new Date())));

  const urls: { path: string; lastmod?: Date | null }[] = [
    { path: '/', lastmod: latest?.at },
    {
      path: '/shop',
      lastmod: items.reduce<Date | null>((m, p) => (!m || p.updatedAt > m ? p.updatedAt : m), null),
    },
    ...items.map((p) => ({ path: `/shop/${p.slug}`, lastmod: p.updatedAt })),
    { path: '/course' },
    ...LESSONS.filter(hasPreview).map((l) => ({ path: `/course/${l.slug}` })),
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
