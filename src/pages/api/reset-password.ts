// Set a new password with the token from the reset email.
import type { APIRoute } from 'astro';
import { APIError } from 'better-auth/api';
import { resetPasswordSchema } from '../../lib/schemas';
import { auth } from '../../server/auth';
import { json } from '../../server/guard';
import { handlePublicForm } from '../../server/publicForm';

export const POST: APIRoute = ({ request }) =>
  handlePublicForm(request, 'reset', resetPasswordSchema, async ({ password, token }) => {
    try {
      await auth().api.resetPassword({
        body: { newPassword: password, token },
        headers: request.headers,
      });
    } catch (e) {
      if (e instanceof APIError && e.statusCode === 400)
        return json({ ok: false, error: 'link_expired' }, 400);
      throw e;
    }
  });
