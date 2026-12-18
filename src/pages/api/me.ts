// Per-user UI state, read after paint so cached HTML stays anonymous (SPEC §3).
import { env } from 'cloudflare:workers';
import type { APIRoute } from 'astro';
import { getDb } from '../../db';
import { isPaid } from '../../server/entitlements';
import { getSession } from '../../server/auth';

export const GET: APIRoute = async ({ request }) => {
  const s = await getSession(request);
  const me = s
    ? {
        signedIn: true,
        isPaid: await isPaid(getDb(env.DB), s.user.id),
        avatar: s.user.image ?? null,
      }
    : { signedIn: false, isPaid: false, avatar: null };
  return Response.json(me, { headers: { 'Cache-Control': 'private, no-store' } });
};
