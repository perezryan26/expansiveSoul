# Expansive Soul

A breathwork site: landing page with events and private-session requests, a small crystal shop, a three-lesson course, and an admin dashboard. One Astro app on Cloudflare Workers, with D1, R2, Stripe Checkout, Better Auth, Bunny Stream and Resend.

- **`SPEC.md`** is the source of truth for what the product does.
- **`CLAUDE.md`** explains the architecture, the commands and the rules that are easy to break. Read it before changing code.

## Local development

Requirements: Node LTS and pnpm.

```bash
pnpm install
cp .dev.vars.example .dev.vars
pnpm db:migrate:local
pnpm db:seed:local
pnpm dev
```

The site runs at http://localhost:4321.

- Local D1 and R2 live under `.wrangler/` and are created on first use.
- Under `pnpm dev`, `/admin` is open without Cloudflare Access (as `dev@localhost`). Built environments always require it.
- The Turnstile keys in `.dev.vars.example` are Cloudflare's test keys, so every challenge passes.
- With `RESEND_API_KEY` empty, emails aren't sent. Each one is logged in `email_log` as `failed`, so the admin sidebar shows a failed-email count locally. That is expected.
- `pnpm email:dev` previews every email template on :3030.
- `/styleguide` shows every shared component (dev only).

**Seed data** (`scripts/seed.sql`, idempotent, dates relative to now):

- sample events: upcoming, past and draft
- sample private-session requests
- 3 crystals (plus a draft product)

The 3 lessons are content in `src/content/course/lessons.ts`, not seed rows.

### Tests

```bash
pnpm lint          # eslint + prettier
pnpm check         # wrangler types + astro check
pnpm test          # unit tests, inside workerd with a real D1
pnpm test:e2e      # build, then Playwright on desktop + mobile, with axe in both themes
pnpm lhci          # Lighthouse budgets (SPEC §13) against a build
```

e2e runs against `wrangler dev` on :8787 and migrates and seeds the local D1 first. See CLAUDE.md for single-test commands.

## Stripe (test mode)

1. Put your test secret key in `.dev.vars` as `STRIPE_SECRET_KEY=sk_test_…`.
2. Forward real test events to your local server:

   ```bash
   stripe listen --forward-to localhost:4321/api/stripe/webhook
   ```

   Copy the `whsec_…` it prints into `STRIPE_WEBHOOK_SECRET`.

3. Turn on **Stripe Tax** in the dashboard (test and live). Checkout sends a tax code per line item; shipping is a flat US-only rate from `FLAT_SHIPPING_CENTS`.
4. **Member coupon (10% off for paid course members):**

   ```bash
   stripe coupons create --percent-off 10 --duration once --name "Member price"
   ```

   Put the coupon id in `STRIPE_MEMBER_COUPON_ID`. Checkout applies it only for signed-in paid members. Prices always come from D1, never from the browser.

For staging and production, add a webhook endpoint at `https://DOMAIN/api/stripe/webhook` with these events:

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `charge.refunded`

Use that endpoint's signing secret as `STRIPE_WEBHOOK_SECRET`. Use test keys for staging and live keys for production.

## Google sign-in

1. Google Cloud console → APIs & Services → Credentials → **OAuth client ID** (Web application).
2. Authorized JavaScript origin: `https://DOMAIN`. Add `http://localhost:4321` for local.
3. Authorized redirect URI: `https://DOMAIN/api/auth/callback/google`. Add `http://localhost:4321/api/auth/callback/google` for local.
4. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

Email and password sign-in needs no setup beyond Resend, which sends the confirmation and reset links.

## Bunny Stream (course video)

1. Create a Stream library. Under **Security**, enable **Embed view token authentication** and copy the token key.
2. Set `BUNNY_LIBRARY_ID` and `BUNNY_TOKEN_KEY`.
3. Upload each lesson video and put its video id in `bunnyVideoId` in `src/content/course/lessons.ts`.
4. **Captions are required.** Upload an English caption track (`.vtt`) to every video. The player turns English captions on by default.

The server signs embed URLs for 15 minutes, and only after checking the viewer's entitlement. Without `BUNNY_*`, video blocks show a placeholder.

## Cloudflare setup (per environment)

Environments are `[env.staging]` and `[env.production]` in `wrangler.toml`. Each has its own resources. Replace the `TODO` values there.

**D1:**

```bash
wrangler d1 create expansive-soul-staging
```

Put the printed id in `database_id`. Deploys apply migrations.

**R2: two buckets per environment.**

- `expansive-soul-media-<env>` is public. Connect the custom domain `media.DOMAIN` to it. Product and event images are content-hashed and cached forever.
- `expansive-soul-backups-<env>` is **private**. It holds the weekly D1 export, which contains customer emails, so never give it a public domain. Add a lifecycle rule to expire old copies:

  ```bash
  wrangler r2 bucket create expansive-soul-media-staging
  wrangler r2 bucket create expansive-soul-backups-staging
  wrangler r2 bucket lifecycle add expansive-soul-backups-staging expire-backups backups/ --expire-days 90
  ```

**Turnstile:** create a widget for `DOMAIN`. Put the site key in `PUBLIC_TURNSTILE_SITE_KEY` (in `wrangler.toml`) and the secret in `TURNSTILE_SECRET_KEY`.

**Resend:** verify `DOMAIN`, sending from `hello@DOMAIN`, with SPF, DKIM and DMARC records. Set `RESEND_API_KEY`, and set `ALERT_EMAILS` (comma-separated) for request and order alerts.

**Cloudflare Access (admin):**

1. Zero Trust → Access → Applications → **Self-hosted**.
2. Cover both `DOMAIN/admin` and `DOMAIN/api/admin`.
3. Add a policy that allows only the admins' emails.
4. Set `CF_ACCESS_TEAM_DOMAIN` (e.g. `yourteam.cloudflareaccess.com`) and `CF_ACCESS_AUD` (the application's AUD tag).

The Worker verifies the Access JWT on every admin request as well. Leave `CF_ACCESS_JWKS` unset: it exists only for tests.

**Secrets:** set each one with `wrangler secret put NAME --env <env>`:

- `TURNSTILE_SECRET_KEY`, `IP_HASH_SALT`
- `RESEND_API_KEY`, `ALERT_EMAILS`
- `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD`
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_MEMBER_COUPON_ID`
- `COURSE_PRICE_CENTS`, `FLAT_SHIPPING_CENTS`
- `BUNNY_LIBRARY_ID`, `BUNNY_TOKEN_KEY`
- `BETTER_AUTH_SECRET` (`openssl rand -base64 32`), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`

Plain config (`BRAND_NAME`, `DOMAIN`, `MAILING_ADDRESS`, `REPLY_WINDOW_DAYS`) lives in `wrangler.toml`. `DOMAIN` must be the origin people browse, because emailed links and cookies depend on it.

**Observability:** Workers Logs is on (`[observability]`). Logs are structured JSON and never include emails, tokens or IPs at info level.

## Deploying

- Every pull request runs lint → typecheck → unit → build → e2e → Lighthouse (`.github/workflows/ci.yml`).
- A merge to `main` deploys **staging**.
- **Production** is a manual run of the _Deploy production_ workflow.

Both need the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets.

To deploy by hand:

```bash
pnpm deploy:staging
```

It builds for the environment, applies D1 migrations, then runs `wrangler deploy`.

## Backups

- **D1 Time Travel** gives point-in-time recovery: 30 days on Workers Paid, 7 on Free.

  ```bash
  wrangler d1 time-travel restore expansive-soul-production --timestamp=<RFC3339 time>
  ```

- **Weekly export:** a cron (Mondays 03:00 UTC) writes `backups/YYYY-MM-DD.sql.gz` to the private backups bucket. To restore into a **new, empty** database:

  ```bash
  wrangler r2 object get expansive-soul-backups-production/backups/2026-12-14.sql.gz --file backup.sql.gz --remote
  gunzip backup.sql.gz
  wrangler d1 execute <new-database> --remote --file backup.sql
  ```

  The export includes `d1_migrations`, so later migrations continue from the right version.
