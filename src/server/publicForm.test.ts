import { env } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../db';
import { rateLimits, subscribers } from '../db/schema';
import { newsletterSchema } from '../lib/schemas';
import { handlePublicForm } from './publicForm';

const turnstile = (success: boolean) =>
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ success }));

const post = (body: unknown) =>
  new Request('https://x/api/newsletter', {
    method: 'POST',
    headers: { 'cf-connecting-ip': '203.0.113.7' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

const insertSub = vi.fn(async (data: { email: string }) => {
  await getDb(env.DB)
    .insert(subscribers)
    .values({ email: data.email, source: 't', unsubscribeToken: data.email });
});

const run = (body: unknown) =>
  handlePublicForm(post(body), 'newsletter', newsletterSchema, insertSub);

afterEach(() => {
  vi.restoreAllMocks();
  insertSub.mockClear();
});

describe('public form pipeline', () => {
  it('honeypot: fake 200, nothing stored, Turnstile not even called', async () => {
    const fetch = turnstile(true);
    const res = await run({
      email: 'bot@example.com',
      website: 'http://spam',
      turnstileToken: 't',
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(fetch).not.toHaveBeenCalled();
    expect(insertSub).not.toHaveBeenCalled();
    expect(await getDb(env.DB).select().from(rateLimits)).toHaveLength(0);
  });

  it('Turnstile failure: 403 before validation', async () => {
    turnstile(false);
    const res = await run({ email: 'not-an-email', turnstileToken: 't' });
    expect(res.status).toBe(403);
    expect(insertSub).not.toHaveBeenCalled();
  });

  it('missing token: 403 without calling Cloudflare', async () => {
    const fetch = turnstile(true);
    expect((await run({ email: 'a@example.com' })).status).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('invalid input: 400 with field errors, nothing stored, rate limit untouched', async () => {
    turnstile(true);
    const res = await run({ email: 'nope', turnstileToken: 't' });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { errors: Record<string, string> }).errors.email).toBeTruthy();
    expect(insertSub).not.toHaveBeenCalled();
    expect(await getDb(env.DB).select().from(rateLimits)).toHaveLength(0);
  });

  it('valid: handler runs; sixth attempt in the hour is rate limited', async () => {
    turnstile(true);
    for (let i = 0; i < 5; i++) {
      expect((await run({ email: `p${i}@example.com`, turnstileToken: 't' })).status).toBe(200);
    }
    expect((await run({ email: 'p6@example.com', turnstileToken: 't' })).status).toBe(429);
    expect(insertSub).toHaveBeenCalledTimes(5);
  });

  it('malformed or oversized bodies are rejected', async () => {
    expect((await run('{not json')).status).toBe(400);
    expect((await run({ email: 'x'.repeat(20_000) })).status).toBe(413);
  });

  it('handler errors become a calm 500', async () => {
    turnstile(true);
    insertSub.mockRejectedValueOnce(new Error('boom'));
    const res = await run({ email: 'a@example.com', turnstileToken: 't' });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ ok: false, error: 'server_error' });
  });
});
