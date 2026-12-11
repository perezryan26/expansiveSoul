/** Cached pages (SPEC §3): `/`, `/shop`, `/shop/[slug]`, never /shop/success. They must never read the session. */
export const CACHED = /^\/(shop(\/(?!success$)[^/]+)?)?$/;
