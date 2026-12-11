import { env } from 'cloudflare:workers';
import type { APIRoute } from 'astro';
import { getDb } from '../../db';
import { analyticsEventSchema } from '../../lib/schemas';
import { recordEvent, shouldRecord } from '../../server/analytics';

const noContent = () => new Response(null, { status: 204 });

/** Analytics beacon. Always 204: the client never needs an answer. */
export const POST: APIRoute = async ({ request }) => {
  if (!shouldRecord(request)) return noContent();
  const text = await request.text();
  if (text.length > 4096) return noContent();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return noContent();
  }
  const parsed = analyticsEventSchema.safeParse(body);
  if (parsed.success) await recordEvent(getDb(env.DB), request, parsed.data);
  return noContent();
};
