# Expansive Soul – Build Spec

Brand: **Expansive Soul**. Domain: `DOMAIN` (placeholder, TBD). Use `BRAND_NAME`/`DOMAIN` config constants, never hard-coded strings.

**Visual references:**
- **apple.com product pages:** layout, typography, pacing, whitespace, scroll storytelling.
- **Calm (app + site):** mood, softness, color temperature.

Match their level of restraint and polish. Don't copy their assets or branding.

## 1. Overview
A breathwork platform with four areas:
1. **Landing (funnel):** breathing background, events, newsletter, private sessions.
2. **Course:** 3 interactive lessons. Public preview; full access for paid users.
3. **Store:** a lightweight shop for a few crystal products.
4. **Admin dashboard.**

**Intent:** inform and introduce people to breathwork, not pressure them. The site is a small taste of a breathwork session.

**Priorities, in order:**
1. Exceptionally elegant UI. The bar is Apple's UI team at its peak, for both the public site and the admin.
2. Thoughtful content structure (§4).
3. Frontend performance.
4. ~$0 fixed hosting cost. Payment fees are per transaction only.

All copy is placeholder (`TODO: copy`). The voice is calm, second person, present tense. This is a prototype; we'll iterate.

### 1.1 Access levels
| Level | Who | Access |
|---|---|---|
| Visitor | not signed in | Base site, course preview, store at full price (guest checkout) |
| Free | signed in, no purchase | Same as visitor (account exists so they can buy the course) |
| Paid | bought the course (one-time) | Full course + **10% off store**, forever |
| Admin | Cloudflare Access allowlist | Dashboard |

- Buying the course requires being signed in. Hide the course checkout for users who already have an active entitlement.
- Google and password sign-ins with the same verified email link to one account. Google never joins an unconfirmed account.
- Account deletion removes the user, progress and responses. Orders are kept (needed for tax records): set `user_id` to NULL and keep the email.
- A refund of the course purchase revokes paid status.
- Admins can grant or revoke paid status manually (comps).

## 2. Stack
| Layer | Choice |
|---|---|
| Framework | Astro (latest) + TypeScript strict; React islands only where interactive |
| Runtime/hosting | Cloudflare Workers via `@astrojs/cloudflare`; one repo, one `wrangler deploy` |
| DB | Cloudflare D1 + Drizzle ORM (migrations in repo) |
| File storage | Cloudflare R2 (product + event images), served from a public custom domain (`media.DOMAIN`) with immutable cache headers and content-hashed keys |
| User auth | Better Auth on D1: **email + password (confirmed by email) + Google OAuth** |
| Admin auth | Cloudflare Access (email allowlist, a few admins) + JWT verification in middleware |
| Payments | **Stripe Checkout** (hosted) for cart orders + course purchase; **Stripe Tax** enabled; shipping/address collected by Stripe only |
| Video | **Bunny Stream**: signed, expiring embed URLs for paid lessons |
| Email | Resend from `hello@DOMAIN`, with SPF, DKIM and DMARC configured. All emails are listed in §11. |
| Spam | Cloudflare Turnstile + honeypot on every public form |
| Charts | uPlot |
| Client state | nanostores (cart, shared across islands) |
| Styling | Plain CSS + custom properties. No Tailwind, no CSS-in-JS, no UI kits |
| Validation | zod (shared client/server schemas) |
| Icons | Thin line set (Lucide or Phosphor "light"). SF Symbols are not licensed for web. |

**Tooling:**
- pnpm, Node LTS, strict TypeScript.
- ESLint + Prettier.
- Vitest + Playwright + axe-core (§15).

**Never store** card data, billing or shipping addresses, checkout phone numbers, or raw IP addresses. Only Stripe IDs, email, line items and totals.

## 3. Routes
| Route | Render | Purpose |
|---|---|---|
| `/` | SSR + 60 s Cache API | Landing (§6) |
| `/course` | SSR | Preview for visitors/free users; course home for paid users |
| `/course/[lesson]` | SSR | Lesson; lesson 1 intro is public, the rest requires paid status |
| `/shop` | SSR + 60 s cache | Product grid |
| `/shop/[slug]` | SSR + 60 s cache | Product page (shareable, SEO) |
| `/shop/success` | SSR | Order confirmation (reads Checkout Session) |
| `/signin`, `/signup` | Static | Email + password, or Google. Sign-up emails a confirmation link |
| `/forgot-password`, `/reset-password` | Static | Emails a reset link; choose a new password, which signs out every device |
| `/account` | SSR | Email, paid status, order history (Stripe receipt links), sign out, delete account |
| `/legal/{privacy,terms,shipping-returns,health}` | Static | Placeholder legal pages (must be reviewed by a professional) |
| `/api/auth/*` | Server | Better Auth |
| `POST /api/checkout/cart` | Server | Stripe Checkout Session for the cart |
| `POST /api/checkout/course` | Server | Stripe Checkout Session for the course (signed-in only) |
| `POST /api/stripe/webhook` | Server | Stripe events (signature-verified, idempotent) |
| `POST /api/course/progress`, `/api/course/response` | Server | Save progress / interactive responses (paid only) |
| `POST /api/session-request` | Server | Private-session request |
| `POST /api/newsletter` | Server | Newsletter signup |
| `GET /unsubscribe?token=` | Server | One-click unsubscribe |
| `POST /api/event` | Server | Analytics beacon |
| `/admin/*`, `/api/admin/*` | Server | Dashboard (Access-protected) |
| `/404`, `/500` | Static | Calm, on-brand error pages with a way back home |
| `/sitemap.xml`, `/robots.txt` | Generated | SEO (§5.6) |

**Caching rule (important):** cached HTML must never contain per-user content.
- Cached pages (`/`, `/shop`, `/shop/[slug]`) render the **anonymous** version only, using the Workers Cache API, 60 s TTL.
- User-specific UI loads after paint from a tiny `GET /api/me` call (`{ signedIn, isPaid, avatar }`), read by small islands:
  - the nav avatar/sign-in button
  - the cart count
  - member prices
- Bypass the cache entirely for `/account`, `/course*`, `/admin*` and all `/api/*`.
- Admin mutations to events/products purge the cache keys for the affected pages in the current colo. The 60 s TTL bounds staleness everywhere else.

## 4. Content structure & behavioral principles
The site follows research on attention and behavior, **used ethically: to reduce friction and confusion, never to manufacture urgency.**

- **One idea per screen-height** (Krug, *Don't Make Me Think*). Landing sections answer one question each, in this order:
  1. What is this?
  2. Why does it matter?
  3. What does it feel like?
  4. How can I try it?
  5. What do I need to know?
- **Experience before explanation.** The "one breath" interaction comes before any claims.
- **Progressive disclosure.** Summaries first, detail on demand (expanders, quick-look, lesson sections). Never a wall of text.
- **Low cognitive load.** One primary action per section; the secondary action is visually quieter. Forms use the fewest possible fields.
- **Fogg behavior model** (motivation × ability × prompt). Make the next step easy and clearly prompted. Don't inflate motivation with hype.
- **Peak-end rule** (Kahneman). Design deliberate peaks (the guided breath, finishing a lesson) and calm endings (thank-you states, lesson close).
- **Self-determination theory (course):**
  - Autonomy: any lesson order after lesson 1; skip and replay.
  - Competence: visible progress, gentle feedback.
  - Relatedness: instructor video, personal voice.
- **Claims guardrails (legal + trust):**
  - **No medical or healing claims.** No "cures", "treats", "heals anxiety", and no crystal healing/energy claims stated as fact. Crystals are described by origin, look, size and tradition ("traditionally associated with…").
  - Breathwork benefits are worded cautiously and attributed ("many people find…").
  - Testimonials must be real and attributed. Placeholders are clearly marked `TODO`.
  - The health disclaimer is linked in the footer and shown before breath exercises.
- **Banned dark patterns:**
  - fake scarcity or countdowns
  - confirmshaming
  - pre-checked upsells
  - hidden costs (shipping and tax are shown in Checkout before payment)
  - hard-to-find unsubscribe or account deletion

## 5. Design system (shared by public site + admin)
Principles: **Clarity** (content first), **Deference** (UI recedes; the breath leads), **Depth** (layered translucent materials, considered motion).

### 5.1 Breathing background
The background behaves like lungs. 4–6 soft gradient blobs drift slowly and independently. The whole field expands and brightens on the inhale, then contracts and dims on the exhale.

- **One fixed full-viewport `<canvas>` with a WebGL fragment shader.** No stacked blurred DOM layers, no `filter: blur`. Plain WebGL, or OGL at most. **No Three.js.**
- A single uniform `u_breath` (0→1) drives:
  - blob radius ×1.0→1.15
  - a slight luminance lift
  - a slight outward spread
- Breath curve: eased sine with short holds. Config constants: `INHALE_MS=5000`, `HOLD_TOP_MS=500`, `EXHALE_MS=5000`, `HOLD_BOTTOM_MS=500`.
- 2–3% film grain/dither in the shader (prevents banding, adds texture).
- **Shared breath engine:** one module drives the background, the hero "one breath" interaction, course breath-pacer blocks and the CTA glow.
- Performance:
  - Cap DPR at 1.5; may render at reduced internal resolution.
  - Pause on `visibilitychange`.
  - Load after first paint; a static CSS gradient is the initial background.
- Fallbacks:
  - **`prefers-reduced-motion`:** a single static frame.
  - **No WebGL or low-end device** (`deviceMemory<=2` or `hardwareConcurrency<=2`): static CSS gradient.
- **Intensity by context:**
  - Landing: full breathing.
  - Shop: slowed and dimmed (products lead).
  - Course: full during breath exercises; near-static while reading or watching video.
  - Admin: static, except Focus Mode (§9.2).

### 5.2 Color & themes
Keep large areas low-saturation (cool, low-saturation colors read calmest). Saturated color is for small accents only.

All colors are CSS custom properties under `[data-theme]`. The shader receives the same values as uniforms.

**Dark — "Night":** black + violet
```
--bg-base:#0B0A12  --blob-1:#3B2A6B  --blob-2:#2E3F78  --blob-3:#2A5E66
--blob-4:#6E5AA8   --blob-5:#B9A8E8 (low alpha)
--surface:rgb(255 255 255/.05)  --border:rgb(255 255 255/.08)
--text:#EDEAF5  --text-muted:#A59FBA  --accent:#A78BFA
```
**Light — "Morning":** white + cool blues, lilac and mint
```
--bg-base:#F7F9FC  --blob-1:#A6CAF8  --blob-2:#A3D9D5  --blob-3:#B9D8FC
--blob-4:#CDBFF8   --blob-5:#FFFFFF
--surface:rgb(255 255 255/.6)  --border:rgb(15 27 45/.08)
--text:#0F1B2D  --text-muted:#445169  --accent:#4F7DF3
```
- Text must meet WCAG AA against the darkest and brightest frames of the breath cycle, in both themes.
- **Theme toggle:**
  - Defaults to `prefers-color-scheme`. The choice persists in `localStorage` (try/catch).
  - A blocking inline `<head>` script sets `data-theme`, so the wrong theme never flashes.
  - On switch, the shader lerps palette uniforms over ~1.2 s and UI colors transition over 400 ms. Instant under reduced motion.
  - The toggle is an icon button with `aria-pressed`.

### 5.3 Typography
- Stack: `-apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif`. This renders SF Pro on Apple devices. Self-host **Inter variable** as the fallback.
  - Do not self-host SF Pro; its license forbids it.
- Accent serif, sparingly (1–3 words in select headings, pull-quotes): **Instrument Serif** italic, self-hosted.
- Fluid `clamp()` scale:
  - Display up to ~72px, weight 600, letter-spacing −0.025em.
  - Body 17px, line-height 1.55, max 65ch.
  - Captions 13px, +0.01em.
- Weights 400/500/600 only. Tabular numerals in data. `text-wrap: balance` on headings.
- Fonts: WOFF2, subset, `font-display: swap`.

### 5.4 Layout, materials, motion
- **Spacing:** 4px base scale (4, 8, 12, 16, 20, 24, 32, 48, 64, 96, 128).
  - Section gaps 128–160px on desktop, 80–96px on mobile.
  - Content max 1120px; text blocks ~640px.
- **Cards:** `--surface` + 1px `--border` hairline. Use continuous corners: `corner-shape: squircle` as progressive enhancement over `border-radius`.
  - Radii: 22px cards, 12px inputs, 999px buttons.
- **Shadows:** layered, soft, tinted toward the theme, never pure black.
- **Glass:** `backdrop-filter` only on the nav, sheets, sidebars and quick-look overlays. Elsewhere, use translucent fills.
- **Motion:**
  - Critically damped springs or `cubic-bezier(.22,1,.36,1)`, 400–700 ms, no overshoot.
  - Scroll reveal: fade + 12px rise, once, `transform`/`opacity` only.
- **Breath as the system clock:** the primary CTA's faint glow swells on the same cycle as the background (CSS keyframes, transform/opacity). The hero's line animation follows it too. Nothing else pulses.
- **Details:** focus rings in `--accent` with a 2px offset; hit targets ≥44px; antialiased text; zero layout shift.
- **CSS performance:**
  - Animate only `transform`/`opacity`.
  - `content-visibility: auto` below the fold.
  - Images via Astro `<Image>`, AVIF/WebP, lazy below the fold.

### 5.5 Shared components
- Nav: wordmark, links (Course, Shop, Events, Private Sessions), theme toggle, account avatar/sign-in, cart button, CTA pill. Sticky, translucent.
- Pill buttons (primary/secondary), inputs/textarea with a soft accent focus ring.
- Sheet: bottom on mobile, centered on desktop.
- Toast, segmented control, progress ring, lock badge, FAQ accordion (native `<details>`).
- Price display: struck-through price + "Member price" when discounted.
- Mobile nav: hamburger opens a full-height translucent sheet with large links.
- Skeleton/loading states match final layout dimensions (zero CLS). Every list has a designed empty state (calm illustration-free copy + one action).

### 5.6 SEO & sharing
- Unique `<title>` and meta description per page; canonical URLs; Open Graph + Twitter card tags.
- OG images: one designed static image per main page (landing, course, shop), plus a per-product image built from the product photo.
- JSON-LD:
  - `Organization` (site-wide)
  - `Event` (each published event)
  - `Product` + `Offer` (products: price, availability)
  - `Course` (course page)
- `sitemap.xml` includes published events, active products, course and legal pages. `robots.txt` disallows `/admin`, `/api`, `/account`.
- Semantic HTML: one `h1` per page, landmarks, descriptive link text.

### 5.7 Accessibility
- Target **WCAG 2.2 AA** in both themes.
- Sheets, quick-look and Focus Mode trap focus, restore focus on close, and close on `Esc`.
- Course videos require captions (Bunny caption tracks; placeholder `.vtt` for mock videos). Breath pacer cues are announced via an `aria-live="polite"` region.
- All motion respects `prefers-reduced-motion`. Nothing flashes more than 3 times per second.

## 6. Landing page (`/`)
Ships almost no JS. Only these get client JS:
- the canvas
- the forms (React, `client:visible`)
- the "one breath" interaction
- the theme toggle
- the analytics beacon

**Section order:**
1. **Hero:** headline + one line + **"Take one breath with us"** + CTA.
   - Behind the copy, a line animation follows the breath (blue in light, purple in dark), quieter where the words are. Reduced motion: a still drawing. _Temporary:_ several candidates ship with a panel to switch between them until one is chosen.
   - On click, the copy fades, leaving the animation, and the background runs one guided cycle (inhale → hold → exhale).
   - A thin progress ring and soft cues accompany it ("Breathe in…", "Hold…", "Let it go…").
   - Afterwards, it returns to ambient breathing and the CTA fades up.
   - Reduced motion: text cues only.
2. **About:** the teacher and the practice.
3. **What a session feels like:** 3 short steps.
4. **Course teaser:** links to `/course`.
5. **Events:**
   - Server-rendered **published, upcoming** events, sorted by start time.
   - Each card shows: title, date/time in the event's timezone, venue + city, short description, optional price text, and an optional "Reserve / Details" button linking to `link_url` (external RSVP).
   - With no events, show "New dates soon".
   - **Newsletter signup at the bottom of this section:** email input + "Stay in the loop" + Turnstile + honeypot, with an inline success state.
6. **Private sessions:** intro + form:
   - `name` (required, ≤100)
   - `email` (required, ≤200)
   - `phone` (required, ≤30, loose international validation)
   - `message` (required, ≤2000)
   - honeypot + Turnstile
   - Inline errors; on success, the form morphs into a calm thank-you state.
7. **Shop teaser:** links to `/shop`.
8. **Testimonials** (placeholder).
9. **FAQ.**
10. **Footer:** legal links + health disclaimer link.

**Public form server rules:**
1. Honeypot filled → fake 200, store nothing.
2. Verify Turnstile.
3. zod validate.
4. Rate limit: 5 per hashed IP per hour, using a D1 `rate_limits` table (salted SHA-256 of IP + route + hour bucket). Don't use KV here: its free tier has a low daily write cap.
5. Insert.
6. Log an analytics event.
7. Send emails via `ctx.waitUntil` (§11). An email failure never fails the request.
- Newsletter:
  - Deduplicate on lowercased email.
  - If a previously unsubscribed email signs up again, resubscribe it.
  - Generate an unsubscribe token.

## 7. Store

### 7.1 Products page (`/shop`)
- A clean grid: image, name, price. Paid users see the member price.
- **Quick-look:**
  - **Desktop:** click, or Enter on a focused card; never on hover. The card expands into a floating overlay with an image carousel, description, details (origin, size, weight, notes), quantity and **Add to bag**.
  - **Touch:** tap opens the same content in a bottom sheet.
  - A "View details" link goes to `/shop/[slug]`.
- Sold-out products show "Sold out" with add-to-bag disabled. No "only N left" messaging.

### 7.2 Cart & checkout
- The cart lives client-side (nanostores + localStorage). A cart drawer slides in from the right.
- `POST /api/checkout/cart`:
  1. Re-read prices and stock from D1. Never trust client prices.
  2. Build `line_items` with inline `price_data` (no Stripe product sync).
  3. If the user is signed in **and** paid, attach the coupon `STRIPE_MEMBER_COUPON_ID` (10%).
  4. Add the flat-rate shipping option (`FLAT_SHIPPING_CENTS`) and US-only shipping address collection.
  5. Enable `automatic_tax`. Set a Stripe `tax_code` on every line item: general tangible goods for crystals, the e-learning/digital code for the course. Shipping is taxed per Stripe's rules.
     - Prerequisite for the owner (document in README): add Texas tax registration in the Stripe Tax dashboard before going live.
  6. Set `client_reference_id` = user id (if signed in), plus order metadata.
- Guest checkout is allowed at full price. Signed-out users see a subtle line: "Course members save 10%."

### 7.3 Stripe webhook
- Verify the signature (`constructEventAsync`). Make it idempotent via `processed_webhooks`.
- `checkout.session.completed`:
  - **Cart:** create `orders` + `order_items` and decrement stock. If stock would go negative, set status `attention`.
  - **Course:** create an `entitlements` row.
- `charge.refunded`: mark the order refunded. A course refund revokes the entitlement.
- Send an admin email alert on new orders.

## 8. Course

### 8.1 Structure
- 3 lessons (mock content). Each lesson is an ordered list of **blocks**:
  - `video` (Bunny)
  - `text` (short; Instrument Serif pull-quotes)
  - `breath` (guided pacer using the shared breath engine; configurable pattern)
  - `reflection` (journal prompt, saved)
  - `check` (1–3 questions, instant kind feedback, not graded)
  - `takeaway` (summary card at the lesson's end)
- Content lives in the repo as typed config/MDX in `src/content/course/`. No admin course editor in v1.
- Each block has a `preview: boolean` flag. Preview blocks (lesson 1's intro + trailer) render for everyone.
  - Non-preview block content is **never sent to the client** for non-paid users. Gate on the server, not with CSS.
- A `lessons` table mirrors lesson metadata so progress and analytics can join on it.

### 8.2 `/course`
- **Visitor/free (preview):**
  - Hero with the instructor trailer (public video).
  - "What you'll learn": 3 lesson cards with one outcome sentence each.
  - Lesson 1's intro, playable.
  - Lessons 2–3 as frosted cards with a lock badge and their outline visible (honest preview).
  - Price, "Includes 10% off the store, forever", and the CTA. The CTA requires sign-in, then goes to Stripe Checkout and returns to `/course`.
- **Paid:**
  - Course home: overall progress ring, "Continue where you left off", a lesson path of 3 nodes with completion states.
  - Lesson 1 is recommended first; after that, any order.

### 8.3 Lesson page
- Reading-first ~640px column. A sticky slim progress bar shows block position.
- Blocks reveal on scroll. Video blocks pause the background loop. The player loads only when near the viewport.
- A **health acknowledgement** sheet appears before a user's first breath exercise (contraindications, "stop if dizzy", consult a doctor). It's stored once per user.
- **Lesson end:** a calm completion moment, the takeaway card, and "Next lesson" / "Return to course".
- Progress (block, video position, completed) and reflections autosave, debounced.

### 8.4 Video protection
- Paid lessons: the server issues **signed Bunny embed URLs** (token, short expiry) only after checking the entitlement.
- Preview videos are public.

## 9. Admin dashboard (`/admin`)

### 9.1 Shell
- Cloudflare Access protects `/admin*` and `/api/admin/*`. Middleware also verifies the `Cf-Access-Jwt-Assertion` JWT (401 if missing or invalid).
- macOS-app layout:
  - Translucent left sidebar.
  - A toolbar: title, search, segmented controls.
  - Content area.
  - Collapses to a bottom tab bar on mobile.
- Same theme tokens and toggle as the public site; static background.
- One React island. Deps: React, uPlot, zod.
- Optimistic edits with toast/undo. `⌘K` focuses search; `Esc` closes.

### 9.2 Sections
1. **Requests** (private sessions)
   - Card grid: name, relative time, status pill, star, 2-line preview.
   - Sort: Newest, Oldest, Status, Name A–Z, Starred first. Status filter chips. Search name/email/phone/message.
   - **Focus Mode:**
     - The selected card morphs to center (View Transitions API, FLIP fallback). The grid dims and scales down slightly behind a translucent material.
     - The background slows into one gentle breath cycle.
     - Large type; actions: status (segmented control), star, autosaving notes, Reply (`mailto:`), Call (`tel:`), copy.
     - `←/→` or `J/K` navigate between requests; `Esc` or a click outside exits with a reverse morph.
     - Reduced motion: crossfade.
   - CSV export.
2. **Events**
   - List of upcoming and past events with status badges.
   - Create/edit in a sheet: title, description, start/end, timezone, venue, address, city, price text, link URL, image (uploaded to R2, resized in the browser like product images).
   - Publish toggle, duplicate, delete (with confirm). Live card preview.
3. **Products**
   - Grid/list.
   - Create/edit in a sheet:
     - name, slug (auto), short and full description, price, details (origin, size, weight, notes)
     - images: drag to reorder; resized in the browser to 3 WebP widths, then uploaded to R2
     - stock, status (draft/active/archived), sort order
   - Live card + quick-look preview. Archive (don't delete) products referenced by orders.
4. **Orders**
   - Table: order #, date, email, items, total (discount/tax/shipping breakdown), status (paid/fulfilled/refunded/attention).
   - Actions: mark fulfilled + carrier + tracking number (this sends the "Shipped" email); "Open in Stripe" (addresses live there).
   - Filters; CSV export.
5. **Users**
   - Email, sign-up date, paid status, course progress %.
   - Grant/revoke paid access (comps).
6. **Subscribers**
   - Email, status, source, date. Search, filter, manual unsubscribe, CSV export.
7. **Analytics**
   - Range: 7d / 30d / 90d / custom.
   - **Funnel:** unique sessions, session requests and conversion, newsletter signups, event link clicks, breath-interaction rate, form start→submit.
   - **Store:** shop views → quick-looks → add-to-bag → checkout → purchases; revenue; AOV; member vs. non-member orders.
   - **Course:** preview views → course checkouts → purchases; per-lesson start/completion and drop-off block; breath-exercise completions.
   - A uPlot daily chart.
   - Aggregate in SQL, not on the client.

## 10. Data model (D1 / Drizzle)
```
user, session, account, verification       -- Better Auth managed

events            id, title, description, starts_at, ends_at, timezone, venue_name, address,
                  city, price_text NULL, link_url NULL, image_url NULL,
                  status('draft'|'published'), created_at, updated_at
session_requests  id, created_at, name, email, phone, message,
                  status('new'|'contacted'|'scheduled'|'closed') DEFAULT 'new',
                  starred DEFAULT 0, notes NULL, session_id NULL,
                  utm_source/utm_medium/utm_campaign NULL, referrer NULL
subscribers       id, email UNIQUE (lowercased), status('subscribed'|'unsubscribed'),
                  unsubscribe_token UNIQUE, source, created_at, updated_at
health_ack        user_id PK, acknowledged_at
entitlements      id, user_id, type('course'), source('stripe'|'comp'),
                  stripe_session_id NULL, granted_at, revoked_at NULL
products          id, slug UNIQUE, name, short_desc, description, price_cents, currency('usd'),
                  details JSON, images JSON (ordered R2 keys), stock,
                  status('draft'|'active'|'archived'), sort_order, created_at, updated_at
orders            id, stripe_session_id UNIQUE, user_id NULL, email,
                  subtotal_cents, discount_cents, shipping_cents, tax_cents, total_cents,
                  status('paid'|'fulfilled'|'refunded'|'attention'), carrier NULL, tracking NULL,
                  created_at, fulfilled_at NULL
order_items       id, order_id, product_id, name_snapshot, unit_price_cents, quantity
lessons           id, slug, title, sort_order, duration_min, is_preview, bunny_video_id
lesson_progress   user_id, lesson_id, last_block, video_position_s, completed_at NULL,
                  updated_at   PK(user_id, lesson_id)
lesson_responses  user_id, lesson_id, block_id, response JSON, updated_at
                  PK(user_id, lesson_id, block_id)
processed_webhooks stripe_event_id PK, processed_at
rate_limits       key PK (hashed ip+route+hour), count, expires_at
email_log         id, type, to_email, related_id NULL, resend_id NULL,
                  status('sent'|'failed'), created_at
analytics_events  id, created_at, session_id, type, path, meta JSON NULL, referrer NULL,
                  utm_source/utm_medium/utm_campaign NULL, device
```
Index the common filters: status, created_at, starts_at, (created_at, type).

**Analytics:**
- No cookies, no third-party scripts. `session_id` is a random id kept in `sessionStorage`. Events go via `navigator.sendBeacon`, with types allowlisted.
- Drop events from obvious bots (UA match on common crawler and headless signatures) so funnel numbers stay honest.
- Exclude admins' own traffic: if the request carries the Access cookie, don't log it.
- Event types:
  - `page_view`, `breath_start`
  - `session_form_start`, `session_request_submit`, `newsletter_submit`, `event_link_click`
  - `shop_view`, `product_quickview`, `add_to_cart`, `checkout_start`, `purchase`
  - `course_preview_view`, `course_checkout_start`, `course_purchase`
  - `lesson_start`, `lesson_complete`, `breath_exercise_complete`

## 11. Emails
React Email templates, styled like the site: light theme, system font stack, one accent color, plain-text alternative. Log every send in `email_log`.

| Email | Trigger | To |
|---|---|---|
| Confirm email | Sign-up, or sign-in before confirming | User |
| Reset password | Forgot-password request | User |
| You already have an account | Sign-up with a registered address (the page never says so) | User |
| Course welcome | Webhook grants a course entitlement | Buyer (link to lesson 1, what to expect, health note) |
| Shipped + tracking | Admin marks order fulfilled | Order email (items, carrier, tracking link) |
| Newsletter welcome | New or resubscribed signup | Subscriber (what to expect, one-click unsubscribe) |
| Private session received | Request submitted | Requester ("we'll reply within X days", their message echoed) |
| Admin alert | New private-session request or new order | `ALERT_EMAILS` |

- Newsletter emails include an unsubscribe link and a physical mailing address placeholder (`MAILING_ADDRESS`), for CAN-SPAM.
- Preview all templates locally via the React Email dev server.

## 12. Config & secrets
- Bindings: `DB` (D1), `PRODUCT_IMAGES` (R2).
- Secrets:
  - `TURNSTILE_SECRET_KEY`, `RESEND_API_KEY`, `ALERT_EMAILS`
  - `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD`
  - `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_MEMBER_COUPON_ID`
  - `COURSE_PRICE_CENTS`, `FLAT_SHIPPING_CENTS`
  - `BUNNY_LIBRARY_ID`, `BUNNY_TOKEN_KEY`
  - `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- Config: `BRAND_NAME`, `DOMAIN`, `MAILING_ADDRESS`, `REPLY_WINDOW_DAYS`.
- Public: `PUBLIC_TURNSTILE_SITE_KEY`.
- **Environments:** `local`, `staging`, `production`, each with its own D1 database, R2 bucket, Stripe keys (test mode for local/staging) and Access app. Configure via `wrangler.toml` `[env.*]` blocks.
- Provide `.dev.vars.example` and a README covering:
  - local dev (`wrangler dev`, local D1, migrations)
  - Stripe test mode + `stripe listen`
  - creating the 10% coupon
  - Google OAuth setup
  - Bunny token auth
  - seed data: sample events, requests, 3 crystals, 3 mock lessons

## 13. Performance budgets (mobile, 4× CPU throttle)
- **Landing:** Lighthouse ≥95, LCP <1.8 s, CLS <0.05, INP <150 ms, JS ≤35 KB gz (excluding Turnstile). The background holds 60 fps with <2 ms main-thread time per frame.
- **Shop:** JS ≤45 KB gz (SSR grid; quick-look + cart are islands).
- **Lesson:** JS ≤80 KB gz excluding the video player.
- **Admin:** initial JS ≤150 KB gz. Focus Mode and sheet animations hold 60 fps.

## 14. Observability & backups
- Turn on Workers Logs. Use structured JSON logs (`level`, `route`, `request_id`, error details). Never log emails, tokens or IPs at info level.
- Surface webhook failures, email failures and orders in `attention` status as a badge in the admin sidebar.
- D1 Time Travel covers point-in-time recovery. Also add a weekly scheduled Worker (cron trigger) that exports D1 to R2 as SQL.

## 15. Testing & CI
- **Vitest (unit):**
  - price/discount/tax-code calculation
  - entitlement checks
  - rate limiter
  - zod schemas
  - webhook handlers with fixture events (including replay/idempotency)
  - Access JWT verification
- **Playwright (e2e)** against `wrangler dev` with Stripe test mode:
  - landing forms
  - guest checkout
  - paid-user checkout showing 10% off
  - course purchase → access granted
  - refund → access revoked
  - direct-URL access to paid lessons and signed video URLs denied for free users
  - admin blocked without Access
  - Focus Mode keyboard navigation
- **axe-core** checks on every public page in both themes. **Lighthouse CI** asserts the §13 budgets.
- **GitHub Actions:**
  - every PR: lint → typecheck → unit → build → e2e → Lighthouse CI
  - merge to `main`: deploy to staging
  - manual promote: deploy to production
  - D1 migrations run as a deploy step

## 16. Build phases
Build in order. Each phase ends with its tests passing and a short summary of what changed.
1. **Foundation:** repo, tooling, CI, environments, design tokens, themes, typography, components, breath engine + background.
2. **Landing:** all sections, events (read), newsletter, private sessions, emails, analytics beacon, SEO.
3. **Auth & accounts:** Better Auth (email + password, Google), `/signin`, `/signup`, `/forgot-password`, `/reset-password`, `/account`, `/api/me`, the caching rule.
4. **Store:** products, quick-look, cart, Stripe Checkout, webhook, orders, member discount, emails.
5. **Course:** preview + paid views, blocks, Bunny signed URLs, progress, responses, health acknowledgement, course purchase.
6. **Admin:** shell, Requests + Focus Mode, Events, Products, Orders, Users, Subscribers, Analytics.
7. **Polish:** motion pass, accessibility pass, performance budgets, empty/error states, README.

## 17. Acceptance criteria
- [ ] The background breathes in both themes. The theme switch crossfades. Reduced-motion and no-WebGL fallbacks work. "One breath" runs a guided cycle.
- [ ] Events published in the admin appear on `/` within 60 s; drafts and past events never show.
- [ ] Newsletter: signup, dedupe, resubscribe and unsubscribe all work.
- [ ] Private-session requests are stored, trigger an email alert, and are blocked for bots.
- [ ] Sign-in works with email + password and Google. Sign-up and password reset work by email. Account page shows status and orders; account deletion works.
- [ ] Guest checkout works at full price. Paid users automatically get 10% off. Prices and stock are validated server-side.
- [ ] Shipping (flat, US only) and tax are handled in Stripe Checkout. No address or card data in our DB.
- [ ] The webhook creates orders, decrements stock, and grants/revokes course access. Replayed events are ignored.
- [ ] Quick-look works via click, keyboard and the touch bottom sheet, and never opens on hover.
- [ ] Paid lessons and signed video URLs are inaccessible without an entitlement (test via direct URL).
- [ ] Course progress and responses persist across devices. "Continue where you left off" works.
- [ ] The health acknowledgement appears before the first breath exercise.
- [ ] Admin: Requests Focus Mode, events, product CRUD with images, orders + fulfill, users + comps, subscribers, analytics matching raw data, CSV exports.
- [ ] Admin is unreachable without Access; the API rejects requests without a valid JWT.
- [ ] Cached pages never show another user's state. Member prices and the avatar appear correctly after load.
- [ ] All 6 emails send with correct content and are logged.
- [ ] JSON-LD validates (Rich Results Test). Sitemap lists published events and active products.
- [ ] axe reports zero serious/critical issues in both themes. Videos have captions.
- [ ] No medical/healing claims in copy (§4).
- [ ] CI is green. Staging deploys on merge.
- [ ] No banned dark patterns (§4). Budgets in §13 are met. Deploys with one `wrangler deploy` per environment.

## 18. Out of scope (v1)
Admin course editor, multiple courses, subscriptions, sending newsletters, international shipping, reviews, discount codes beyond the member coupon, inventory reservations during checkout, on-site event ticketing.
