// Image upload (SPEC §9.2). The browser has already resized to three WebP widths;
// we store them under one content hash so the URLs can be cached forever.
import { env } from 'cloudflare:workers';
import type { APIRoute } from 'astro';
import { IMAGE_WIDTHS, mediaUrl } from '../../../lib/site';
import { json } from '../../../server/guard';

const MAX_BYTES = 3 * 1024 * 1024;

export const POST: APIRoute = async ({ request }) => {
  const form = await request.formData().catch(() => null);
  const files = IMAGE_WIDTHS.map((w) => form?.get(`w${w}`));
  if (
    !files.every(
      (f): f is File => f instanceof File && f.type === 'image/webp' && f.size <= MAX_BYTES,
    )
  )
    return json({ ok: false, error: 'bad_request' }, 400);

  const bytes = await Promise.all(files.map((f) => f.arrayBuffer()));
  const digest = await crypto.subtle.digest('SHA-256', bytes[bytes.length - 1] as ArrayBuffer);
  const hash = [...new Uint8Array(digest)]
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  await Promise.all(
    IMAGE_WIDTHS.map((w, i) =>
      env.PRODUCT_IMAGES.put(`images/${hash}-${w}.webp`, bytes[i] as ArrayBuffer, {
        httpMetadata: {
          contentType: 'image/webp',
          cacheControl: 'public, max-age=31536000, immutable',
        },
      }),
    ),
  );
  const key = `images/${hash}-960.webp`;
  return json({ ok: true, key, url: new URL(mediaUrl(key), request.url).href });
};
