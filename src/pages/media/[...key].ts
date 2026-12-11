// Local only: serve the local R2 bucket (production serves R2 from media.DOMAIN).
import { env } from 'cloudflare:workers';
import type { APIRoute } from 'astro';
import { DOMAIN } from '../../lib/site';

export const GET: APIRoute = async ({ params }) => {
  if (!DOMAIN.startsWith('localhost')) return new Response('Not found', { status: 404 });
  const obj = await env.PRODUCT_IMAGES.get(params.key ?? '');
  if (!obj) return new Response('Not found', { status: 404 });
  return new Response(obj.body, {
    headers: {
      'Content-Type': obj.httpMetadata?.contentType ?? 'application/octet-stream',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
};
