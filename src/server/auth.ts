// Better Auth on D1 (SPEC §2): email + password and Google, one account per verified email.
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { env, waitUntil } from 'cloudflare:workers';
import { eq } from 'drizzle-orm';
import { getDb } from '../db';
import * as schema from '../db/schema';
import AuthLink, { subject, type AuthLinkProps } from '../emails/AuthLink';
import { BRAND_NAME, SITE_URL } from '../lib/site';
import { PASSWORD_MAX, PASSWORD_MIN } from '../lib/schemas';
import { sendEmail } from './email';

const LINK_SECONDS = 3600; // The emails say "one hour".

function create() {
  const db = getDb(env.DB);
  // Not awaited, so the response time doesn't tell whether an address has an account.
  const send = (to: string, kind: AuthLinkProps['kind'], path: string) => {
    const props = { kind, brand: BRAND_NAME, url: `${SITE_URL}${path}` };
    waitUntil(
      sendEmail(db, {
        type: `auth_${kind}`,
        to,
        subject: subject(props),
        element: AuthLink(props),
      }),
    );
  };

  return betterAuth({
    baseURL: SITE_URL,
    basePath: '/api/auth',
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { provider: 'sqlite', schema }),
    // These go through the public form pipeline (honeypot, Turnstile, rate limit) in
    // /api/{signin,signup,forgot-password,reset-password}, which call auth.api directly.
    disabledPaths: [
      '/sign-in/email',
      '/sign-up/email',
      '/request-password-reset',
      '/reset-password',
      '/send-verification-email',
      '/change-password',
      '/verify-password',
    ],
    emailAndPassword: {
      enabled: true,
      minPasswordLength: PASSWORD_MIN,
      maxPasswordLength: PASSWORD_MAX,
      // Also makes sign-up answer the same whether or not the address is taken.
      requireEmailVerification: true,
      resetPasswordTokenExpiresIn: LINK_SECONDS,
      revokeSessionsOnPasswordReset: true,
      // The token rides in the fragment, which never reaches server logs or a Referer.
      sendResetPassword: async ({ user, token }) =>
        send(user.email, 'reset', `/reset-password#${token}`),
      // Never re-send the confirmation here: the pending password may be a stranger's.
      onExistingUserSignUp: async ({ user }) => send(user.email, 'exists', '/forgot-password'),
      // Opening the reset link proves the address, and replaced any password set before it.
      onPasswordReset: async ({ user }) => {
        await db
          .update(schema.user)
          .set({ emailVerified: true, updatedAt: new Date() })
          .where(eq(schema.user.id, user.id));
      },
    },
    emailVerification: {
      expiresIn: LINK_SECONDS,
      sendOnSignIn: true, // right password, unconfirmed address
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url, token }) => {
        const next = new URL(url).searchParams.get('callbackURL') ?? '/account';
        send(user.email, 'confirm', `/api/verify-email?${new URLSearchParams({ token, next })}`);
      },
    },
    socialProviders: {
      google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET },
    },
    // Google joins an existing account only when both sides have verified the email.
    account: { accountLinking: { enabled: true } },
    // Deleting cascades to sessions, accounts and entitlements (FKs). Needs a session
    // under a day old (Better Auth's freshAge); older ones are asked to sign in again.
    user: { deleteUser: { enabled: true } },
    advanced: { ipAddress: { disableIpTracking: true } }, // never store raw IPs (SPEC §2)
    // ponytail: Better Auth's limiter is in-memory per isolate, so it's off; the abusable
    // endpoints are limited in D1 by the form pipeline. Add D1 storage if others get hit.
    rateLimit: { enabled: false },
  });
}

let instance: ReturnType<typeof create> | undefined;
/** Created on first use: env bindings are read inside a request. */
export const auth = () => (instance ??= create());

export const getSession = (request: Request) => auth().api.getSession({ headers: request.headers });
