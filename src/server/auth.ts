// Better Auth on D1 (SPEC §2): magic link + Google, one account per verified email.
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { magicLink } from 'better-auth/plugins';
import { env, waitUntil } from 'cloudflare:workers';
import { getDb } from '../db';
import * as schema from '../db/schema';
import MagicLink, { subject } from '../emails/MagicLink';
import { BRAND_NAME, SITE_URL } from '../lib/site';
import { sendEmail } from './email';

const LINK_MINUTES = 5;

function create() {
  const db = getDb(env.DB);
  return betterAuth({
    baseURL: SITE_URL,
    basePath: '/api/auth',
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { provider: 'sqlite', schema }),
    // Email sign-in goes through the public form pipeline (/api/signin: honeypot,
    // Turnstile, rate limit), which calls auth.api directly. Block the raw endpoint.
    disabledPaths: ['/sign-in/magic-link'],
    socialProviders: {
      google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET },
    },
    // Google links to an existing magic-link account when Google says the email is verified.
    account: { accountLinking: { enabled: true } },
    // Deleting cascades to sessions, accounts and entitlements (FKs). Needs a session
    // under a day old (Better Auth's freshAge); older ones are asked to sign in again.
    user: { deleteUser: { enabled: true } },
    advanced: { ipAddress: { disableIpTracking: true } }, // never store raw IPs (SPEC §2)
    // ponytail: Better Auth's limiter is in-memory per isolate, so it's off; the abusable
    // endpoint (sending email) is limited in D1 by /api/signin. Add D1 storage if others get hit.
    rateLimit: { enabled: false },
    plugins: [
      magicLink({
        expiresIn: LINK_MINUTES * 60,
        sendMagicLink: async ({ email, url }) => {
          const props = { brand: BRAND_NAME, url, minutes: LINK_MINUTES };
          waitUntil(
            sendEmail(db, {
              type: 'magic_link',
              to: email,
              subject: subject(props),
              element: MagicLink(props),
            }),
          );
        },
      }),
    ],
  });
}

let instance: ReturnType<typeof create> | undefined;
/** Created on first use: env bindings are read inside a request. */
export const auth = () => (instance ??= create());

export const getSession = (request: Request) => auth().api.getSession({ headers: request.headers });
