// Course access (SPEC §8): server-side gating, signed Bunny URLs, the lessons mirror.
import { and, eq, isNull } from 'drizzle-orm';
import type Stripe from 'stripe';
import { env } from 'cloudflare:workers';
import { getDb, type Db } from '../db';
import { getSession } from './auth';
import { isPaid } from './entitlements';
import { entitlements, lessons } from '../db/schema';
import { LESSONS, type Block, type Lesson } from '../content/course/lessons';

/** The blocks a user may receive. Non-preview content never reaches non-paid users. */
export const visibleBlocks = (lesson: Lesson, paid: boolean): Block[] =>
  paid ? lesson.blocks : lesson.blocks.filter((b) => b.preview);

export const hasPreview = (lesson: Lesson) => lesson.blocks.some((b) => b.preview);

export function findBlock(blockId: string) {
  for (const lesson of LESSONS) {
    const block = lesson.blocks.find((b) => b.id === blockId);
    if (block) return { lesson, block };
  }
  return null;
}

/** Keep the lessons row in step with content. Runs in the same batch as progress writes. */
export const upsertLesson = (db: Db, l: Lesson) => {
  const row = {
    slug: l.slug,
    title: l.title,
    sortOrder: LESSONS.findIndex((x) => x.id === l.id),
    durationMin: l.durationMin,
    isPreview: hasPreview(l),
    bunnyVideoId: l.blocks.find((b) => b.type === 'video')?.bunnyVideoId ?? null,
  };
  return db
    .insert(lessons)
    .values({ id: l.id, ...row })
    .onConflictDoUpdate({ target: lessons.id, set: row });
};

/** Bunny Stream embed token auth: sha256_hex(key + videoId + expires). */
export async function bunnyEmbedUrl(
  o: { libraryId: string; tokenKey: string; videoId: string },
  ttlS = 15 * 60,
  nowS = Math.floor(Date.now() / 1000),
) {
  const expires = nowS + ttlS;
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(o.tokenKey + o.videoId + expires),
  );
  const token = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const u = new URL(`https://iframe.mediadelivery.net/embed/${o.libraryId}/${o.videoId}`);
  // Captions on by default (SPEC §5.7); each video needs an English caption track in Bunny.
  u.search = new URLSearchParams({
    token,
    expires: String(expires),
    preload: 'false',
    captions: 'en',
  }).toString();
  return u.href;
}

/** A paid course Checkout Session for this user, or null. */
export function courseSession(s: Stripe.Checkout.Session) {
  if (s.payment_status !== 'paid' || s.metadata?.kind !== 'course' || !s.client_reference_id)
    return null;
  const pi =
    typeof s.payment_intent === 'string' ? s.payment_intent : (s.payment_intent?.id ?? null);
  return { userId: s.client_reference_id, sessionId: s.id, paymentIntentId: pi };
}

/**
 * Grant the course for a paid session. Both the webhook and the return to /course call
 * this; stripe_session_id is unique, so only the first inserts (and sends the welcome).
 */
export const grantCourse = (db: Db, c: NonNullable<ReturnType<typeof courseSession>>) =>
  db
    .insert(entitlements)
    .values({
      userId: c.userId,
      type: 'course',
      source: 'stripe',
      stripeSessionId: c.sessionId,
      stripePaymentIntentId: c.paymentIntentId,
    })
    .onConflictDoNothing()
    .returning({ id: entitlements.id });

/** Revoke course access bought with this payment (full refund). */
export const revokeCourse = (db: Db, paymentIntentId: string) =>
  db
    .update(entitlements)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(entitlements.stripePaymentIntentId, paymentIntentId),
        eq(entitlements.source, 'stripe'),
        isNull(entitlements.revokedAt),
      ),
    )
    .returning({ userId: entitlements.userId });

/** For paid-only APIs: the user id, or the response to send instead (401/403). */
export async function paidUser(request: Request): Promise<{ db: Db; userId: string } | Response> {
  const session = await getSession(request);
  if (!session) return Response.json({ ok: false, error: 'signed_out' }, { status: 401 });
  const db = getDb(env.DB);
  if (!(await isPaid(db, session.user.id)))
    return Response.json({ ok: false, error: 'not_paid' }, { status: 403 });
  return { db, userId: session.user.id };
}
