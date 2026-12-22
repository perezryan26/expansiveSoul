// Password sign-in through the public form pipeline (honeypot, Turnstile, rate limit).
import type { APIRoute } from 'astro';
import { APIError } from 'better-auth/api';
import { safeNext, signInSchema } from '../../lib/schemas';
import { auth } from '../../server/auth';
import { isRateLimited, json } from '../../server/guard';
import { handlePublicForm } from '../../server/publicForm';

const TRIES = 4; // × RATE_LIMIT_PER_HOUR: typos are normal here

export const POST: APIRoute = ({ request }) =>
  handlePublicForm(
    request,
    'signin',
    signInSchema,
    async ({ email, password, next }, { db }) => {
      // Per account too, so guesses spread over many IPs still run out.
      if (await isRateLimited(db, email.toLowerCase(), 'signin:email', TRIES))
        return json({ ok: false, error: 'rate_limited' }, 429);
      try {
        const { headers } = await auth().api.signInEmail({
          body: { email, password, callbackURL: safeNext(next) },
          headers: request.headers,
          returnHeaders: true,
        });
        headers.delete('location');
        return Response.json({ ok: true }, { headers });
      } catch (e) {
        if (!(e instanceof APIError)) throw e;
        if (e.body?.code === 'EMAIL_NOT_VERIFIED')
          return json({ ok: false, error: 'unconfirmed' }, 403);
        if (e.statusCode === 401) return json({ ok: false, error: 'bad_credentials' }, 401);
        throw e;
      }
    },
    TRIES,
  );
