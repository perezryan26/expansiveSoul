/** Cloudflare Access's own sign-out page; it revokes the session, then returns to the home page. */
export const accessLogout = (origin: string) =>
  `/cdn-cgi/access/logout?returnTo=${encodeURIComponent(`${origin}/`)}`;
