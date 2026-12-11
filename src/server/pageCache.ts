/** Cached pages (SPEC §3): `/`, `/shop`, `/shop/[slug]`, never /shop/success. They must never read the session. */
export const CACHED = /^\/(shop(\/(?!success$)[^/]+)?)?$/;

/** Drop cached pages after an admin edit (this colo; the 60 s TTL covers the rest). */
export async function purgePages(origin: string, paths: string[]) {
  const cache = await caches.open('pages');
  await Promise.all(paths.map((p) => cache.delete(new Request(origin + p))));
}
