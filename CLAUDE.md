# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Source of truth

`SPEC.md` is the source of truth for this project. Build what it says. Where this file and the spec disagree, the spec wins; fix this file. Section references below (§N) point into `SPEC.md`.

Status: all seven phases of §16 are done. `README.md` covers setup per environment (Stripe, Google, Bunny, Access, R2, secrets, deploys, backups).

## Commands

```bash
pnpm dev                     # astro dev on :4321 (workerd, local D1/R2 bindings)
pnpm build                   # astro build → dist/ (set CLOUDFLARE_ENV=staging|production to target an env)
pnpm preview                 # build + wrangler dev on :8787 (what e2e and Lighthouse hit)
pnpm lint                    # eslint + prettier --check;  pnpm format to fix
pnpm check                   # wrangler types (regenerates worker-configuration.d.ts) + astro check
pnpm test                    # vitest in workerd;  single: pnpm vitest run src/lib/breath.test.ts -t "repeats"
pnpm test:e2e                # build + playwright (desktop + mobile, axe in both themes); migrates + seeds local D1 first
pnpm exec playwright test e2e/foundation.spec.ts -g "toggle" --project=desktop   # single e2e
pnpm lhci                    # Lighthouse CI against a built site; asserts §13 budgets
pnpm db:generate             # drizzle-kit: schema change in src/db/schema.ts → new SQL in drizzle/
pnpm db:migrate:local        # apply drizzle/ migrations to local D1
pnpm db:seed:local           # idempotent seed (scripts/seed.sql; dates relative to now)
pnpm demo                    # astro dev on made-up data (scripts/demo.mjs) in its own local DB, .wrangler/demo; prints a member login
pnpm email:dev               # React Email preview of src/emails on :3030
stripe listen --forward-to localhost:4321/api/stripe/webhook   # real test-mode events (needs sk_test key in .dev.vars)
node scripts/og-image.mjs    # re-render static share images into public/og/
pnpm deploy:staging          # build for env, apply remote D1 migrations, wrangler deploy
```

- First run: `cp .dev.vars.example .dev.vars` (Turnstile test keys, which always pass), then `pnpm db:migrate:local && pnpm db:seed:local`.
- Run `pnpm check` after changing `wrangler.toml` or `.dev.vars` so the `Env` types match.
- `/styleguide` is a dev-only gallery of every shared component. It returns 404 in built environments.
- CI (`.github/workflows/`): every PR runs lint → check → unit → build → e2e → Lighthouse. A merge to `main` deploys staging. Production is a manual `workflow_dispatch`.

### Gotchas

- `astro build` with `CLOUDFLARE_ENV` writes a flattened `dist/server/wrangler.json` and a `.wrangler/deploy/config.json` redirect. After a build, call `wrangler deploy` **without** `--env`. `wrangler d1 migrations` ignores that redirect and reads `wrangler.toml`, so it needs `--env <env>` (see the `deploy:*` scripts).
- Astro sessions are disabled (`session: false`) so the adapter doesn't provision KV. The image service is `compile` (transforms at build only). Don't switch to the Cloudflare Images binding.
- Unit tests run inside workerd (`@cloudflare/vitest-plugin`, entry stubbed by `test/worker.ts`). Modules that import `cloudflare:workers` work there, and `env.DB` is a real D1 with the `drizzle/` migrations applied. Storage is shared within a file, so `test/setup.ts` empties every table before each test. Test bindings are set in `vitest.config.ts`.
- `fetch` mocks must return a new `Response` per call (`mockImplementation(async () => Response.json(…))`). A shared one has its body consumed after the first call.
- e2e helpers live in `e2e/db.ts`: `query()` reads the local D1 that `wrangler dev` serves, and `DUMMY_TOKEN` is Cloudflare's token that the test secret accepts. The e2e server runs with `--var RATE_LIMIT_PER_HOUR:10000`.
- Don't put `content-visibility: auto` on a section that contains an island. After an anchor jump, Chrome's IntersectionObserver misses it and `client:visible` never hydrates. `global.css` already excludes `.section:has(astro-island)`.
- Shared zod schemas use `zod/mini` (functional `.check(...)` API). Classic `zod` adds about 27 KB gzipped to every form island.
- Form islands render `disabled` submit buttons and `method="post"` until hydrated, so a native pre-hydration submit can't put personal data in a URL.
- Static pages build as `name.html` (`build.format: 'file'`) so `/signin` isn't redirected to `/signin/`. Prerendered pages still read `cloudflare:workers` `env` at build, so per-env values (Turnstile site key) are baked in per `CLOUDFLARE_ENV`.
- Better Auth's `baseURL` is `SITE_URL`, so `DOMAIN` must match the origin you browse: e2e runs `wrangler dev` with `--var DOMAIN:localhost:8787`. In e2e, `signIn(page, email)` from `e2e/db.ts` signs up, confirms and signs in through the real endpoints (`confirmPath()` signs the confirmation JWT with `BETTER_AUTH_SECRET`; reset tokens are `reset-password:<token>` in `verification`).
- `Astro.rewrite('/404')` fails on Workers for the prerendered 404. To 404 from an SSR page, serve `env.ASSETS.fetch('/404.html')` with status 404 (see `shop/[slug].astro`).
- Seed rows referenced by FKs (products) use `INSERT … ON CONFLICT DO UPDATE`, not `INSERT OR REPLACE` (a replace deletes the row and trips the FK).
- e2e: `settled(page)` waits for `client:load`/`client:idle` islands to hydrate and finite animations to end. Use it before hover tests and axe. Webhook e2e signs payloads with `STRIPE_WEBHOOK_SECRET` from `.dev.vars`; real Stripe checkout isn't exercised locally (no test key), so session params are unit-tested.
- Inside `sql\`\``drizzle renders columns without their table name, so correlated subqueries must name tables explicitly (see`api/admin/users.ts`).
- A component stylesheet can load before `global.css`, and the first `@layer` statement fixes the layer order. Start new CSS files with `@layer tokens, base, components, utilities;` (see `src/components/admin/*.css`), or `base` ends up beating `components`.
- A horizontally scrolling wrapper must be `position: relative`, or absolutely positioned children (`.visually-hidden`) escape it and widen the page on mobile. If it has nothing focusable inside, give it `tabIndex={0}` and a labelled `role="region"` (axe `scrollable-region-focusable`).
- e2e fakes Bunny with `--var BUNNY_*` and routes `iframe.mediadelivery.net` to a stub. `client:visible` blocks must be scrolled into view and hydrated before interacting (see `block()` in `e2e/course.spec.ts`).
- iOS 26 Safari paints a flat colour behind the clock if a full-width fixed or sticky box touches the top edge, unless the box is taller than the viewport. `Nav.astro` and `BreathBackground.astro` work around this inside `@supports (-webkit-touch-callout: none)`; test changes there on a real iPhone (`wrangler dev --ip <LAN IP>`).
- Don't combine `vector-effect: non-scaling-stroke` with a gradient stroke: iPhone Safari (iOS 26) puts the gradient's centre at the drawing's top left. Chrome and Safari 18 on a Mac don't show it, so check on a real iPhone.
- The page cache is skipped under `astro dev`. Test caching with `pnpm preview` or e2e.
- In `.astro` files, `getStaticPaths` is hoisted: data it needs must be defined inside it.
- Email templates (`src/emails/*.tsx`) need a default export plus `PreviewProps`. Shared pieces go in `src/emails/_components/`, which the preview server ignores. Call templates as functions from `.ts` routes: `sendEmail(db, { element: Template(props), … })`.

## Architecture

- A single Astro + TypeScript (strict) app on Cloudflare Workers (`@astrojs/cloudflare`), deployed with one `wrangler deploy` per environment. Environments are `local`, `staging` and `production`, set up as `[env.*]` blocks in `wrangler.toml`. Each has its own D1 database, R2 bucket, Stripe keys and Access app.
- Pages are SSR by default, with islands only where something is interactive.
  - **Public-site islands are Preact** (no compat), so they fit the §13 JS budgets. These live in `src/components/forms/`, `shop/` and `course/` (the `PREACT` glob in `astro.config.mjs`). Each file starts with `/** @jsxImportSource preact */` and uses `preact/hooks` and DOM attribute names (`class`, `for`, `autocomplete`).
  - **Admin and shared UI are React** (`src/components/ui/`, the TS default `jsxImportSource`). React costs about 65 KB gzipped, so never hydrate a React island on a public page. To add a public island, put it under a Preact-included path.
  - The landing page sends almost no JS (§6). JS budgets per page are in §13 and are enforced in CI.
- The Worker entry is `src/worker.ts`: Astro's `handle` for `fetch`, plus a weekly `scheduled` cron that exports D1 as gzipped SQL (one statement per line) to the private `BACKUPS` bucket (`src/server/backup.ts`). Locally `/__scheduled` doesn't reach the Worker (assets answer it), so the export is unit-tested instead.
- Data lives in D1 through Drizzle, with migrations committed to the repo. Schema is in §10. Better Auth owns the `user`, `session`, `account` and `verification` tables.
- Course content is typed config/MDX in `src/content/course/`. The `lessons` table only mirrors lesson metadata so progress and analytics can join on it. There is no admin editor in v1.
- One shared **breath engine** (`src/lib/breath.ts`) drives the WebGL background (`src/lib/background.ts`), the hero "one breath" interaction, course breath-pacer blocks and the CTA glow. Don't build a second timing loop (§5.1).
  - Timing constants live in `src/config.ts`. The CSS `@keyframes breath` is generated from them in `Base.astro`.
  - Both the canvas and the CSS glow run on the document timeline, with time 0 = `performance.now()` 0. Call `syncCssBreath()` after adding `.glow` elements.
  - Set the page's intensity with `<Base breath="full|calm|static">`. Changing `body[data-breath]` at runtime is picked up live (course reading → static).
  - Shader palette, per-blob weights and the brightness cap come from CSS custom properties (`--bg-base`, `--blob-1..5`, `--blob-weights`, `--bg-ceiling`). The cap is what keeps dark-mode text at AA where blobs overlap, above all on phones. Theme switches lerp them.
- Server-only per-env values (`BRAND_NAME`, `DOMAIN`, …) come from `src/lib/site.ts`, which reads `cloudflare:workers` `env`. Client-safe constants go in `src/config.ts`.
- Shared UI is plain CSS classes in `src/styles/global.css` (`.btn`, `.input`, `.card`, `.sheet`, `.segmented`, …), usable from both Astro and React.
  - Components that islands reuse are React (`src/components/ui/*.tsx`). Astro renders them to static HTML when they have no `client:` directive.
  - Sheets are native `<dialog>`, which gives focus trap, Esc and focus restore for free.
  - Toasts go through the `$toasts` nanostore (`toast()`).
- Text color tokens were tuned against the worst breath frame (two strongest blobs overlapping, peak inhale). Use `--accent-ink` for accent-colored text and `--accent` only for non-text (rings, focus, glow). If you change blob colors or `--blob-weights`, re-check AA contrast numerically: axe can't see the canvas.
- Client state (the cart) lives in nanostores persisted to localStorage and is shared across islands. zod schemas (`src/lib/schemas.ts`) are shared between client and server.
- Server code lives in `src/server/`:
  - `publicForm.ts`: the one pipeline every public form endpoint goes through (`handlePublicForm(request, route, schema, handler)`).
  - `guard.ts`: Turnstile and the D1 rate limiter.
  - `email.ts`: Resend over `fetch`, logging every attempt to `email_log`. Without `RESEND_API_KEY` it logs `failed`.
  - `analytics.ts`: bot, admin and device filters plus the insert.
  - `log.ts`: structured logs.
  - Routes stay thin. Use `waitUntil` from `cloudflare:workers` for after-response work.
- D1 timestamps are integer epoch milliseconds (`mode: 'timestamp_ms'`). Event times are UTC plus an IANA `timezone` column, and display uses `Intl` in that zone. `updated_at` has no trigger, so set it in code.
- Client analytics: `track(type, meta?)` from `src/lib/analytics.ts`. It keeps a session id in `sessionStorage` and first-touch UTM/referrer, sent with `sendBeacon` to `/api/event`. Forms attach `attribution()` so requests join the funnel. Submit events (`*_submit`) are recorded server-side, not by the client.
- Auth (`src/server/auth.ts`): `auth()` is created lazily inside a request; `getSession(request)` for pages and routes. `/api/auth/*` is Better Auth's catch-all.
  - Email + password goes through `/api/{signin,signup,forgot-password,reset-password}` (the public form pipeline), which call `auth().api.*`. The raw Better Auth endpoints are in `disabledPaths`; add any new one that takes a password or sends email. Limits apply per IP and per address.
  - Sign-up and reset answer the same for unknown and registered addresses; only the email differs. Never re-send a confirmation from sign-up: the pending password may be a stranger's. A reset confirms the address (`onPasswordReset`) and signs out every device.
  - IP tracking is off (sessions store `''`). Better Auth's own rate limiter is off (in-memory per isolate).
  - Deleting an account uses Better Auth's `delete-user`, which needs a sign-in under a day old. FKs with `ON DELETE CASCADE` remove sessions, accounts and entitlements. New user-owned tables must cascade, except orders (`SET NULL`, §1.1).
  - Paid = `isPaid(db, userId)` in `src/server/entitlements.ts`.
- Caching (`src/middleware.ts`, rule in `src/server/pageCache.ts`): `/`, `/shop`, `/shop/[slug]` (never `/shop/success`) are cached 60 s in the `pages` cache, keyed by path only. Those pages must never read the session. Per-user UI reads `me()` from `src/lib/me.ts` (one shared `/api/me` fetch per page); the nav account link is the first example.
- Security headers (`frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, HSTS) are set twice: in `src/middleware.ts` for Worker responses and in `public/_headers` for static files, which never reach the Worker. Change both together. Cross-site POSTs are refused by Astro's default `security.checkOrigin`. Put JSON-LD through `jsonLd()` from `site.ts`, never raw `JSON.stringify`.
- Store (§7):
  - Cart: `src/lib/cart.ts` (`$cart` persisted to localStorage, `$cartOpen`, `openCart()`). The drawer (`src/components/shop/CartDrawer.tsx`) is mounted by `openCart()` on first open, so pages pay nothing for it until then. The nav bag button subscribes to `$cart`.
  - Prices in islands go through `PriceTag` + `useMe()`: anonymous in HTML, member price after `/api/me`. `memberPrice()` is display only; Stripe's coupon computes the charge.
  - Checkout (`src/server/checkout.ts`): `checkCart()` re-reads D1 and returns 409 problems (`unavailable`, `stock`) before any Stripe call; `cartSessionParams()` builds inline prices, tax codes, flat US shipping and the member coupon. Cart lines ride in session metadata (`id:qty:unitCents`), which caps a bag at `CART_MAX_LINES` (500-char metadata limit).
  - Webhook (`src/server/orders.ts`): each event's writes and its `processed_webhooks` row commit in one `db.batch` (a transaction). Oversell flags `attention` before decrementing; stock never goes below 0. Orders keep `stripe_payment_intent_id` (refund lookup) and `receipt_url` (best-effort).
  - Product images: `mediaUrl(key)` in `site.ts` (R2 key → `media.DOMAIN`; `/…` keys are local placeholders in `public/products/`).
- Hero animation (`landing/HeroGallery.astro`, designs in `src/lib/heroArt.ts`): **temporary gallery**, deployed on purpose with a switcher panel until one is chosen. Each design is a pure function of time and `breathValue()` returning SVG lines in a −100…100 box; `?art=<id>` opens one. `.stage` masks the lines behind the copy (`--quiet`). Drawing stops while the hero is off screen. To finish: keep one design, delete the panel and the rest.
- Hero "one breath": `startGuided()` in the breath engine makes every breathing surface follow one guided cycle, crossfading with ambient breathing at both ends (`blendGuided`). Course pacers pass `rounds`; `stopGuided()` holds the breath where it is and blends back.
- Admin (§9):
  - Middleware verifies the Access JWT (`src/server/access.ts`) for `/admin*` and `/api/admin/*` and sets `locals.adminEmail`; anything else gets 401. Under `astro dev` only, admin is open (`dev@localhost`). e2e signs real JWTs with the test-only key in `e2e/access-key.json` (`adminHeaders()` in `e2e/db.ts`); the Worker trusts its public half via `CF_ACCESS_JWKS`, which stays empty in real environments.
  - One React island, `src/components/admin/AdminApp.tsx`, routes sections client-side (`/admin/<section>`) and lazy-loads each. Sections get `{ query, tools }` (`sections.ts`): toolbar search text and a portal slot for their controls. Shared helpers: `api.ts` (`api`, `useList`, `optimistic`, `downloadCsv`), `ui.tsx` (`Chips`, `Pill`, `Empty`, `Loading`, `useConfirm`). Each section has a sibling CSS file.
  - Sign-out (`SignOut.tsx`) goes to Access's own `/cdn-cgi/access/logout`. It also runs after `ADMIN_IDLE_MS` without activity (last activity is shared across tabs in localStorage), with a one-minute warning. Middleware enforces the same limit on the server (`src/server/adminSession.ts`, table `admin_sessions`, keyed by token hash): every admin request counts as activity, and the browser pings `/api/admin/ping` while in use, so don't add background polling to the admin. Off under `astro dev`, which has no Access session.
  - Admin inputs are zod schemas in `src/lib/adminSchemas.ts`, shared by forms and routes (`readBody()` in `src/server/admin.ts` returns per-field errors).
  - Event/product edits purge `/` or `/shop` + `/shop/<slug>` from the page cache (`purgePages`). Products referenced by orders can't be deleted (409); archive them.
  - Images: the browser resizes to 480/960/1600 WebP plus a 1200×630 JPEG share card and posts to `/api/admin/upload`; R2 keys are `images/<hash>-<w>.webp` / `-og.jpg` and the 960 key is stored. `srcSet()` and `shareImage()` in `src/lib/images.ts` derive the rest (the share card is the product page's `og:image`). Locally `/media/*` serves the R2 bucket.
  - `Sheet` routes Esc, ✕ and backdrop clicks through `onClose` and only closes when `open` turns false, so an owner can confirm first (the event/product editors ask before discarding changes).
  - Analytics is aggregated in SQL (`src/server/report.ts`); the client only draws (uPlot, lazy-loaded). Days are UTC.
  - The admin JS budget (§13, ≤150 KB gz initial) is asserted by an e2e test, not Lighthouse (admin needs an Access JWT).
  - Sidebar badges are computed in `src/pages/admin/[...path].astro`: new requests, orders in `attention`, failed emails and unresolved webhook failures (`webhook_failures`) in the last 7 days.
- Course (§8):
  - Content is typed config in `src/content/course/lessons.ts`. Block ids are stable keys for progress and responses: never rename one that has shipped.
  - Gating lives in `src/server/course.ts`: `visibleBlocks(lesson, paid)` is the only way pages get blocks. Lessons without preview blocks redirect non-paid users to their locked card on `/course`. Paid-only APIs use `paidUser(request)` (401/403).
  - The `lessons` table is upserted from content in the same batch as every progress/response write (`upsertLesson`); no seed or migration needed when content changes.
  - Videos: islands fetch `GET /api/course/video?block=` for a signed Bunny embed URL (15 min expiry) when near the viewport. Without `BUNNY_*` it returns 503 and the block shows a placeholder.
  - Course purchase: `POST /api/checkout/course` is a plain form (303 to Stripe). The grant happens in the webhook **or** on the return to `/course?session_id=`, whichever is first: `entitlements.stripe_session_id` is unique and only the inserting call sends the welcome. Refunds revoke by `stripe_payment_intent_id`.
  - Client autosave (`src/lib/course.ts`) is debounced and flushes on `pagehide`. The health acknowledgement is asked once per user (`health_ack`) before the first pacer starts.

## Rules that are easy to break

- **Cached HTML is always the anonymous version.** `/`, `/shop` and `/shop/[slug]` use the Workers Cache API with a 60 s TTL. Per-user UI (avatar, cart count, member prices) loads after paint from `GET /api/me`. Skip the cache for `/account`, `/course*`, `/admin*` and `/api/*`. Admin edits to events or products purge the affected page cache keys (§3).
- **Gate paid content on the server.** Non-preview lesson blocks are never sent to the client for non-paid users. Bunny video URLs for paid lessons are signed and expire, and are issued only after an entitlement check (§8.1, §8.4).
- **Never trust client prices.** Checkout re-reads prices and stock from D1 and builds inline `price_data`. Prices are not synced to Stripe as products. The member coupon applies only to users who are signed in and paid (§7.2).
- **The Stripe webhook is signature-verified and idempotent** through `processed_webhooks`. Course refunds revoke the entitlement. If stock would go negative, set the order to `attention` (§7.3).
- **Never store** card data, billing or shipping addresses, checkout phone numbers or raw IPs. Rate limiting uses a salted SHA-256 of the IP in D1, not KV (§2, §6).
- **Public form pipeline, in order:** honeypot (fake 200 if filled) → Turnstile → zod → rate limit → insert → analytics event → emails via `ctx.waitUntil`. A failed email never fails the request (§6).
- **Admin auth:** Cloudflare Access protects the routes, and middleware also verifies the `Cf-Access-Jwt-Assertion` JWT (§9.1).
- **Analytics** is first-party only: no cookies and no third-party scripts. Event types are allowlisted. Drop bot traffic and admin traffic. Aggregate in SQL (§10).
- **Content guardrails:** no medical or healing claims, no crystal-energy claims stated as fact, and none of the banned dark patterns: fake scarcity, confirmshaming, pre-checked upsells, hidden costs or hard-to-find unsubscribe/deletion (§4). Copy is placeholder (`TODO: copy`). Use the `BRAND_NAME` and `DOMAIN` config constants and never hard-code them.
- **Styling** is plain CSS with custom properties under `[data-theme]`: no Tailwind, no CSS-in-JS and no UI kits. Animate only `transform` and `opacity`. Respect `prefers-reduced-motion`. Use no Three.js and no `filter: blur` for the background. Don't self-host SF Pro (§5).
- **Logging:** structured JSON. Never log emails, tokens or IPs at info level (§14).
