// Shared bits for /api/admin/* (middleware has already verified Access).
import { env } from 'cloudflare:workers';
import type * as z from 'zod/mini';
import { getDb } from '../db';
import { fieldErrors } from '../lib/schemas';
import { json } from './guard';

export const adminDb = () => getDb(env.DB);

/** Parse a JSON body; a 400 with per-field messages when it doesn't fit. */
export async function readBody<S extends z.ZodMiniType>(
  request: Request,
  schema: S,
): Promise<z.infer<S> | Response> {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  return parsed.success
    ? parsed.data
    : json({ ok: false, error: 'invalid', fields: fieldErrors(parsed.error) }, 400);
}

export const notFound = () => json({ ok: false, error: 'not_found' }, 404);
