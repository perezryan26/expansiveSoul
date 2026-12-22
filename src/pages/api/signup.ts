// Create an account through the public form pipeline. The answer never says whether the
// address is already registered: the email does (SPEC §2).
import type { APIRoute } from 'astro';
import { safeNext, signUpSchema } from '../../lib/schemas';
import { auth } from '../../server/auth';
import { isRateLimited } from '../../server/guard';
import { handlePublicForm } from '../../server/publicForm';

export const POST: APIRoute = ({ request }) =>
  handlePublicForm(request, 'signup', signUpSchema, async ({ email, password, next }, { db }) => {
    // Per address as well, so nobody's inbox can be flooded. Silent, like the rest.
    if (await isRateLimited(db, email.toLowerCase(), 'auth-mail')) return;
    await auth().api.signUpEmail({
      body: { name: '', email, password, callbackURL: safeNext(next) },
      headers: request.headers,
    });
  });
