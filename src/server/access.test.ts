import { beforeAll, describe, expect, it, vi } from 'vitest';
import { verifyAccessJwt } from './access';

const team = 'team.cloudflareaccess.com';
const aud = 'app-aud';
const b64 = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const enc = (o: object) => b64(new TextEncoder().encode(JSON.stringify(o)));

let pair: CryptoKeyPair;
let jwks: string;
async function sign(claims: object, kid = 'k1', key = pair.privateKey) {
  const h = enc({ alg: 'RS256', kid, typ: 'JWT' });
  const p = enc(claims);
  const sig = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(`${h}.${p}`),
  );
  return `${h}.${p}.${b64(sig)}`;
}
const now = 1_800_000_000;
const good = { aud: [aud], iss: `https://${team}`, exp: now + 300, email: 'admin@example.com' };

beforeAll(async () => {
  pair = (await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  const pub = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey;
  jwks = JSON.stringify({ keys: [{ ...pub, kid: 'k1' }] });
});

describe('verifyAccessJwt', () => {
  const cfg = () => ({ teamDomain: team, aud, jwks });

  it('accepts a valid token and returns the email', async () => {
    expect(await verifyAccessJwt(await sign(good), cfg(), now)).toBe('admin@example.com');
  });

  it('rejects missing, malformed, expired, wrong-audience, wrong-issuer and unknown-key tokens', async () => {
    expect(await verifyAccessJwt(null, cfg(), now)).toBeNull();
    expect(await verifyAccessJwt('not.a.jwt', cfg(), now)).toBeNull();
    expect(await verifyAccessJwt(await sign({ ...good, exp: now - 1 }), cfg(), now)).toBeNull();
    expect(await verifyAccessJwt(await sign({ ...good, aud: ['other'] }), cfg(), now)).toBeNull();
    expect(
      await verifyAccessJwt(await sign({ ...good, iss: 'https://evil.example' }), cfg(), now),
    ).toBeNull();
    expect(await verifyAccessJwt(await sign(good, 'k2'), cfg(), now)).toBeNull();
  });

  it('rejects a token signed by another key, or with a tampered payload', async () => {
    const other = (await crypto.subtle.generateKey(
      {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      true,
      ['sign', 'verify'],
    )) as CryptoKeyPair;
    expect(await verifyAccessJwt(await sign(good, 'k1', other.privateKey), cfg(), now)).toBeNull();
    const [h, , s] = (await sign(good)).split('.');
    const forged = `${h}.${enc({ ...good, email: 'intruder@example.com' })}.${s}`;
    expect(await verifyAccessJwt(forged, cfg(), now)).toBeNull();
  });

  it('is closed when Access is not configured', async () => {
    expect(await verifyAccessJwt(await sign(good), { teamDomain: '', aud: '' }, now)).toBeNull();
  });

  it('fetches the team certs when no inline JWKS is given', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(jwks));
    expect(
      await verifyAccessJwt(await sign(good), { teamDomain: `https://${team}/`, aud }, now),
    ).toBe('admin@example.com');
    expect(f).toHaveBeenCalledWith(`https://${team}/cdn-cgi/access/certs`);
    f.mockRestore();
  });
});
