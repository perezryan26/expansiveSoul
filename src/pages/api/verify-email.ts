// The link in the confirmation email: confirms the address, signs in, continues to ?next.
import type { APIRoute } from 'astro';
import { APIError } from 'better-auth/api';
import { safeNext } from '../../lib/schemas';
import { auth } from '../../server/auth';

export const GET: APIRoute = async ({ request, url }) => {
  try {
    const { headers } = await auth().api.verifyEmail({
      query: { token: url.searchParams.get('token') ?? '' },
      headers: request.headers,
      returnHeaders: true,
    });
    headers.set('location', safeNext(url.searchParams.get('next')));
    headers.set('cache-control', 'private, no-store');
    return new Response(null, { status: 303, headers });
  } catch (e) {
    if (!(e instanceof APIError)) throw e;
    return new Response(null, { status: 303, headers: { location: '/signin?error=link_expired' } });
  }
};
