// Signed Bunny embed URL for one video block (SPEC §8.4). Preview videos (and the
// trailer) are for everyone; the rest only after the entitlement check.
import { env } from 'cloudflare:workers';
import type { APIRoute } from 'astro';
import { TRAILER_VIDEO_ID } from '../../../content/course/lessons';
import { bunnyEmbedUrl, findBlock, paidUser } from '../../../server/course';

const noStore = { 'Cache-Control': 'private, no-store' };

export const GET: APIRoute = async ({ request, url }) => {
  const id = url.searchParams.get('block') ?? '';
  const found = id === 'trailer' ? null : findBlock(id);
  const videoId =
    id === 'trailer'
      ? TRAILER_VIDEO_ID
      : found?.block.type === 'video'
        ? found.block.bunnyVideoId
        : null;
  if (!videoId) return Response.json({ ok: false, error: 'not_found' }, { status: 404 });

  if (found && !found.block.preview) {
    const who = await paidUser(request);
    if (who instanceof Response) return who;
  }
  if (!env.BUNNY_LIBRARY_ID || !env.BUNNY_TOKEN_KEY)
    return Response.json({ ok: false, error: 'not_configured' }, { status: 503, headers: noStore });
  const src = await bunnyEmbedUrl({
    libraryId: env.BUNNY_LIBRARY_ID,
    tokenKey: env.BUNNY_TOKEN_KEY,
    videoId,
  });
  return Response.json({ ok: true, url: src }, { headers: noStore });
};
