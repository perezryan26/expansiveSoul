// Magic-link sign-in through the public form pipeline (honeypot, Turnstile, rate limit).
import type { APIRoute } from 'astro';
import { safeNext, signInSchema } from '../../lib/schemas';
import { auth } from '../../server/auth';
import { handlePublicForm } from '../../server/publicForm';

export const POST: APIRoute = ({ request }) =>
  handlePublicForm(request, 'signin', signInSchema, async (data) => {
    await auth().api.signInMagicLink({
      body: { email: data.email, callbackURL: safeNext(data.next), errorCallbackURL: '/signin' },
      headers: request.headers,
    });
  });
