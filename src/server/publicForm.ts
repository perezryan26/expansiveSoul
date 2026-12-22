// The one pipeline every public form goes through (SPEC §6), in order:
// honeypot → Turnstile → zod → rate limit → handler (insert, analytics, emails).
import { env } from 'cloudflare:workers';
import type * as z from 'zod/mini';
import { getDb, type Db } from '../db';
import { fieldErrors, formEnvelopeSchema, type Attribution } from '../lib/schemas';
import { clientIp, fakeOk, isRateLimited, json, verifyTurnstile } from './guard';
import { errorFields, log, requestId } from './log';

const MAX_BODY = 16_384;

export interface FormContext {
  db: Db;
  request: Request;
  attribution: Attribution;
}

export async function handlePublicForm<S extends z.ZodMiniType>(
  request: Request,
  route: string,
  schema: S,
  /** May return its own Response (cookies, a specific error); otherwise it's `{ ok: true }`. */
  handle: (data: z.infer<S>, ctx: FormContext) => Promise<unknown>,
  times = 1,
): Promise<Response> {
  const rid = requestId(request);
  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return json({ ok: false, error: 'too_large' }, 413);
    body = JSON.parse(text);
  } catch {
    return json({ ok: false, error: 'bad_request' }, 400);
  }

  const envelope = formEnvelopeSchema.safeParse(body);
  if (!envelope.success) return json({ ok: false, error: 'bad_request' }, 400);

  // 1. Honeypot: bots get a fake 200 and nothing is stored.
  if (envelope.data.website) {
    log('info', 'form.honeypot', { route, request_id: rid });
    return fakeOk();
  }

  // 2. Turnstile.
  if (!(await verifyTurnstile(envelope.data.turnstileToken, route))) {
    return json({ ok: false, error: 'verification_failed' }, 403);
  }

  // 3. Validate.
  const parsed = schema.safeParse(body);
  if (!parsed.success) return json({ ok: false, errors: fieldErrors(parsed.error) }, 400);

  // 4. Rate limit: N per hashed IP per route per hour.
  const db = getDb(env.DB);
  if (await isRateLimited(db, clientIp(request), route, times)) {
    log('info', 'form.rate_limited', { route, request_id: rid });
    return json({ ok: false, error: 'rate_limited' }, 429);
  }

  // 5–7. Insert, analytics, emails (emails via waitUntil inside the handler).
  try {
    const res = await handle(parsed.data, {
      db,
      request,
      attribution: envelope.data.attribution ?? {},
    });
    if (res instanceof Response) return res;
  } catch (e) {
    log('error', 'form.failed', { route, request_id: rid, ...errorFields(e) });
    return json({ ok: false, error: 'server_error' }, 500);
  }
  return json({ ok: true });
}
