// Cloudflare Access JWT verification (SPEC §9.1). Access already guards /admin* at the
// edge; this is defence in depth: no valid `Cf-Access-Jwt-Assertion`, no admin.
interface Jwk extends JsonWebKey {
  kid?: string;
}
interface AccessConfig {
  teamDomain: string;
  aud: string;
  /** Inline JWKS JSON (tests). Otherwise fetched from the team's certs endpoint. */
  jwks?: string;
}

const b64url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const json = <T>(s: string) => JSON.parse(new TextDecoder().decode(b64url(s))) as T;

let cache: { url: string; keys: Jwk[]; at: number } | undefined;
const KEYS_TTL_MS = 60 * 60 * 1000;

async function keysFor(c: AccessConfig, team: string): Promise<Jwk[]> {
  if (c.jwks) return (JSON.parse(c.jwks) as { keys: Jwk[] }).keys;
  const url = `https://${team}/cdn-cgi/access/certs`;
  if (cache?.url === url && Date.now() - cache.at < KEYS_TTL_MS) return cache.keys;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Access certs ${res.status}`);
  const { keys } = (await res.json()) as { keys: Jwk[] };
  cache = { url, keys, at: Date.now() };
  return keys;
}

/** The admin's email if `token` is a valid Access JWT for this app, else null. Never throws. */
export async function verifyAccessJwt(
  token: string | null,
  c: AccessConfig,
  nowS = Math.floor(Date.now() / 1000),
): Promise<string | null> {
  const team = c.teamDomain.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  if (!token || !team || !c.aud) return null;
  try {
    const [h, p, sig] = token.split('.');
    if (!h || !p || !sig) return null;
    const header = json<{ alg?: string; kid?: string }>(h);
    if (header.alg !== 'RS256') return null;
    const jwk = (await keysFor(c, team)).find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey(
      'jwk',
      { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    const ok = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      b64url(sig),
      new TextEncoder().encode(`${h}.${p}`),
    );
    if (!ok) return null;
    const claims = json<{
      aud?: string | string[];
      iss?: string;
      exp?: number;
      nbf?: number;
      email?: string;
    }>(p);
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!aud.includes(c.aud) || claims.iss !== `https://${team}`) return null;
    if (!claims.exp || claims.exp <= nowS || (claims.nbf && claims.nbf > nowS + 60)) return null;
    return claims.email ?? '';
  } catch {
    return null;
  }
}

/** When a token was issued (epoch ms). Only for tokens `verifyAccessJwt` has accepted; 0 if none. */
export const issuedAt = (token: string | null) =>
  token ? (json<{ iat?: number }>(token.split('.')[1] ?? '').iat ?? 0) * 1000 : 0;
