// Client-safe constants. Per-environment values (BRAND_NAME, DOMAIN, …) live in
// wrangler.toml vars and are read server-side via src/lib/site.ts.

/** Ambient breath cycle (SPEC §5.1). One source for shader, CSS glow and pacers. */
export const INHALE_MS = 5000;
export const HOLD_TOP_MS = 500;
export const EXHALE_MS = 5000;
export const HOLD_BOTTOM_MS = 500;

/** Hero "one breath": the top hold is longer so the "Hold…" cue can be read. */
export const GUIDED_HOLD_MS = 2000;

/** Theme crossfade durations (SPEC §5.2). */
export const THEME_SHADER_LERP_MS = 1200;
export const THEME_UI_TRANSITION_MS = 400;

/** Paid course members' store discount (SPEC §1.1). Must match the Stripe coupon. */
export const MEMBER_DISCOUNT_PCT = 10;
/** Cart limits: distinct lines (they ride in Checkout metadata) and units per line. */
export const CART_MAX_LINES = 10;
export const CART_MAX_QTY = 10;

/** Admin signs out after this long without activity; a warning shows for the last stretch. */
export const ADMIN_IDLE_MS = 30 * 60_000;
export const ADMIN_IDLE_WARN_MS = 60_000;
/** While active, the browser tells the server at most this often. */
export const ADMIN_PING_MS = 60_000;
