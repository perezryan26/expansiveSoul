# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Source of truth

`SPEC.md` is the source of truth for this project. Build what it says. Where this file and the spec disagree, the spec wins; fix this file. Section references below (§N) point into `SPEC.md`.

Status: Phase 1 (foundation) is done. Build the remaining phases in the order of §16. Each phase ends with its tests passing and a short summary of what changed.

## Commands

```bash
pnpm dev                     # astro dev on :4321 (workerd, local D1/R2 bindings)
pnpm build                   # astro build → dist/ (set CLOUDFLARE_ENV=staging|production to target an env)
pnpm preview                 # build + wrangler dev on :8787 (what e2e and Lighthouse hit)
pnpm lint                    # eslint + prettier --check;  pnpm format to fix
pnpm check                   # wrangler types (regenerates worker-configuration.d.ts) + astro check
pnpm test                    # vitest run;  single: pnpm vitest run src/lib/breath.test.ts -t "repeats"
pnpm test:e2e                # build + playwright (desktop + mobile, includes axe in both themes)
pnpm exec playwright test e2e/foundation.spec.ts -g "toggle" --project=desktop   # single e2e
pnpm lhci                    # Lighthouse CI against a built site; asserts §13 budgets
pnpm db:migrate:local        # apply drizzle/ migrations to local D1
pnpm deploy:staging          # build for env, apply remote D1 migrations, wrangler deploy
```

- Run `pnpm check` after changing `wrangler.toml` so the `Env` types match.
- `/styleguide` is a dev-only gallery of every shared component. It returns 404 in built environments.
- CI (`.github/workflows/`): every PR runs lint → check → unit → build → e2e → Lighthouse. A merge to `main` deploys staging. Production is a manual `workflow_dispatch`.

### Gotchas

- `astro build` with `CLOUDFLARE_ENV` writes a flattened `dist/server/wrangler.json` and a `.wrangler/deploy/config.json` redirect. After a build, call `wrangler deploy` and `wrangler d1 …` **without** `--env`.
- Astro sessions are disabled (`session: false`) so the adapter doesn't provision KV. The image service is `compile` (transforms at build only). Don't switch to the Cloudflare Images binding.
- Unit tests are plain Node, so `cloudflare:workers` can't be imported there. Keep testable logic in modules that don't import `src/lib/site.ts`.

## Architecture

- A single Astro + TypeScript (strict) app on Cloudflare Workers (`@astrojs/cloudflare`), deployed with one `wrangler deploy` per environment. Environments are `local`, `staging` and `production`, set up as `[env.*]` blocks in `wrangler.toml`. Each has its own D1 database, R2 bucket, Stripe keys and Access app.
- Pages are SSR by default with React islands only where something is interactive. The landing page sends almost no JS (§6). JS budgets per page are in §13 and are enforced in CI.
- Data lives in D1 through Drizzle, with migrations committed to the repo. Schema is in §10. Better Auth owns the `user`, `session`, `account` and `verification` tables.
- Course content is typed config/MDX in `src/content/course/`. The `lessons` table only mirrors lesson metadata so progress and analytics can join on it. There is no admin editor in v1.
- One shared **breath engine** (`src/lib/breath.ts`) drives the WebGL background (`src/lib/background.ts`), the hero "one breath" interaction, course breath-pacer blocks and the CTA glow. Don't build a second timing loop (§5.1).
  - Timing constants live in `src/config.ts`. The CSS `@keyframes breath` is generated from them in `Base.astro`.
  - Both the canvas and the CSS glow run on the document timeline, with time 0 = `performance.now()` 0. Call `syncCssBreath()` after adding `.glow` elements.
  - Set the page's intensity with `<Base breath="full|calm|static">`. Changing `body[data-breath]` at runtime is picked up live (course reading → static).
  - Shader palette and per-blob weights come from CSS custom properties (`--bg-base`, `--blob-1..5`, `--blob-weights`). Theme switches lerp them.
- Server-only per-env values (`BRAND_NAME`, `DOMAIN`, …) come from `src/lib/site.ts`, which reads `cloudflare:workers` `env`. Client-safe constants go in `src/config.ts`.
- Shared UI is plain CSS classes in `src/styles/global.css` (`.btn`, `.input`, `.card`, `.sheet`, `.segmented`, …), usable from both Astro and React.
  - Components that islands reuse are React (`src/components/ui/*.tsx`). Astro renders them to static HTML when they have no `client:` directive.
  - Sheets are native `<dialog>`, which gives focus trap, Esc and focus restore for free.
  - Toasts go through the `$toasts` nanostore (`toast()`).
- Text color tokens were tuned against the worst breath frame (two strongest blobs overlapping, peak inhale). Use `--accent-ink` for accent-colored text and `--accent` only for non-text (rings, focus, glow). If you change blob colors or `--blob-weights`, re-check AA contrast numerically: axe can't see the canvas.
- Client state (the cart) lives in nanostores persisted to localStorage and is shared across islands. zod schemas are shared between client and server.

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
