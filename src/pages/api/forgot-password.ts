// Email a reset link through the public form pipeline. Same answer for unknown addresses.
import type { APIRoute } from 'astro';
import { forgotPasswordSchema } from '../../lib/schemas';
import { auth } from '../../server/auth';
import { isRateLimited } from '../../server/guard';
import { handlePublicForm } from '../../server/publicForm';

export const POST: APIRoute = ({ request }) =>
  handlePublicForm(request, 'forgot', forgotPasswordSchema, async ({ email }, { db }) => {
    if (await isRateLimited(db, email.toLowerCase(), 'auth-mail')) return;
    await auth().api.requestPasswordReset({ body: { email }, headers: request.headers });
  });
