// D1 schema (SPEC §10). Timestamps are integer epoch milliseconds (UTC).
// Tables are added phase by phase. D1 enforces foreign keys.
import { sql } from 'drizzle-orm';
import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

const id = () =>
  text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const ms = (name: string) => integer(name, { mode: 'timestamp_ms' });
const now = (name: string) =>
  ms(name)
    .notNull()
    .default(sql`(unixepoch('subsec') * 1000)`);
const utm = {
  utmSource: text('utm_source'),
  utmMedium: text('utm_medium'),
  utmCampaign: text('utm_campaign'),
};

export const events = sqliteTable(
  'events',
  {
    id: id(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    startsAt: ms('starts_at').notNull(),
    endsAt: ms('ends_at').notNull(),
    /** IANA zone, e.g. America/Chicago. Times display in this zone. */
    timezone: text('timezone').notNull(),
    venueName: text('venue_name').notNull(),
    address: text('address').notNull(),
    city: text('city').notNull(),
    priceText: text('price_text'),
    linkUrl: text('link_url'),
    imageUrl: text('image_url'),
    status: text('status', { enum: ['draft', 'published'] })
      .notNull()
      .default('draft'),
    createdAt: now('created_at'),
    updatedAt: now('updated_at'),
  },
  (t) => [index('events_status_starts_idx').on(t.status, t.startsAt)],
);

export const sessionRequests = sqliteTable(
  'session_requests',
  {
    id: id(),
    createdAt: now('created_at'),
    name: text('name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').notNull(),
    message: text('message').notNull(),
    status: text('status', { enum: ['new', 'contacted', 'scheduled', 'closed'] })
      .notNull()
      .default('new'),
    starred: integer('starred', { mode: 'boolean' }).notNull().default(false),
    notes: text('notes'),
    /** Analytics session id (sessionStorage), for funnel joins. */
    sessionId: text('session_id'),
    ...utm,
    referrer: text('referrer'),
  },
  (t) => [
    index('session_requests_status_idx').on(t.status),
    index('session_requests_created_idx').on(t.createdAt),
  ],
);

export const subscribers = sqliteTable(
  'subscribers',
  {
    id: id(),
    /** Always lowercased. */
    email: text('email').notNull().unique(),
    status: text('status', { enum: ['subscribed', 'unsubscribed'] })
      .notNull()
      .default('subscribed'),
    unsubscribeToken: text('unsubscribe_token').notNull().unique(),
    source: text('source').notNull(),
    createdAt: now('created_at'),
    updatedAt: now('updated_at'),
  },
  (t) => [
    index('subscribers_status_idx').on(t.status),
    index('subscribers_created_idx').on(t.createdAt),
  ],
);

export const rateLimits = sqliteTable('rate_limits', {
  /** Salted SHA-256 of ip + route + hour bucket. Never the raw IP. */
  key: text('key').primaryKey(),
  count: integer('count').notNull(),
  expiresAt: ms('expires_at').notNull(),
});

/** Admin idle timeout: when each Access session was last used. */
export const adminSessions = sqliteTable('admin_sessions', {
  /** SHA-256 of the Access token. Never the token. */
  id: text('id').primaryKey(),
  lastSeenAt: ms('last_seen_at').notNull(),
});

export const emailLog = sqliteTable(
  'email_log',
  {
    id: id(),
    type: text('type').notNull(),
    toEmail: text('to_email').notNull(),
    relatedId: text('related_id'),
    resendId: text('resend_id'),
    status: text('status', { enum: ['sent', 'failed'] }).notNull(),
    createdAt: now('created_at'),
  },
  (t) => [
    index('email_log_status_idx').on(t.status),
    index('email_log_created_idx').on(t.createdAt),
  ],
);

export const analyticsEvents = sqliteTable(
  'analytics_events',
  {
    id: id(),
    createdAt: now('created_at'),
    sessionId: text('session_id').notNull(),
    type: text('type').notNull(),
    path: text('path').notNull(),
    meta: text('meta', { mode: 'json' }).$type<Record<string, string | number | boolean>>(),
    referrer: text('referrer'),
    ...utm,
    device: text('device', { enum: ['mobile', 'tablet', 'desktop'] }).notNull(),
  },
  (t) => [index('analytics_events_created_type_idx').on(t.createdAt, t.type)],
);

// ---- Better Auth (shape owned by Better Auth; ids and dates are set by it).
const authDates = {
  createdAt: ms('created_at').notNull(),
  updatedAt: ms('updated_at').notNull(),
};

export const user = sqliteTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
  image: text('image'),
  ...authDates,
});

const userId = () =>
  text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' });

export const session = sqliteTable(
  'session',
  {
    id: text('id').primaryKey(),
    expiresAt: ms('expires_at').notNull(),
    token: text('token').notNull().unique(),
    /** Always empty: IP tracking is disabled (SPEC §2). */
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: userId(),
    ...authDates,
  },
  (t) => [index('session_user_idx').on(t.userId)],
);

export const account = sqliteTable(
  'account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: userId(),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: ms('access_token_expires_at'),
    refreshTokenExpiresAt: ms('refresh_token_expires_at'),
    scope: text('scope'),
    password: text('password'),
    ...authDates,
  },
  (t) => [index('account_user_idx').on(t.userId)],
);

export const verification = sqliteTable(
  'verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: ms('expires_at').notNull(),
    ...authDates,
  },
  (t) => [index('verification_identifier_idx').on(t.identifier)],
);

// ---- Access (SPEC §1.1): paid = an unrevoked course entitlement.
export const entitlements = sqliteTable(
  'entitlements',
  {
    id: id(),
    userId: userId(),
    type: text('type', { enum: ['course'] }).notNull(),
    source: text('source', { enum: ['stripe', 'comp'] }).notNull(),
    /** Unique: the webhook and the return to /course may both grant; the first wins. */
    stripeSessionId: text('stripe_session_id').unique(),
    /** For refunds (charge.refunded carries the payment intent). */
    stripePaymentIntentId: text('stripe_payment_intent_id'),
    grantedAt: now('granted_at'),
    revokedAt: ms('revoked_at'),
  },
  (t) => [
    index('entitlements_user_idx').on(t.userId),
    index('entitlements_payment_intent_idx').on(t.stripePaymentIntentId),
  ],
);

// ---- Store (SPEC §7, §10). Prices are integer cents.
export interface ProductDetails {
  origin?: string;
  size?: string;
  weight?: string;
  notes?: string;
}

export const products = sqliteTable(
  'products',
  {
    id: id(),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    shortDesc: text('short_desc').notNull(),
    description: text('description').notNull(),
    priceCents: integer('price_cents').notNull(),
    currency: text('currency', { enum: ['usd'] })
      .notNull()
      .default('usd'),
    details: text('details', { mode: 'json' }).$type<ProductDetails>().notNull().default({}),
    /** Ordered image keys: R2 keys, or /paths for local placeholders. */
    images: text('images', { mode: 'json' }).$type<string[]>().notNull().default([]),
    stock: integer('stock').notNull().default(0),
    status: text('status', { enum: ['draft', 'active', 'archived'] })
      .notNull()
      .default('draft'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: now('created_at'),
    updatedAt: now('updated_at'),
  },
  (t) => [index('products_status_sort_idx').on(t.status, t.sortOrder)],
);

export const orders = sqliteTable(
  'orders',
  {
    id: id(),
    stripeSessionId: text('stripe_session_id').notNull().unique(),
    /** For refunds (charge.refunded carries the payment intent). */
    stripePaymentIntentId: text('stripe_payment_intent_id'),
    /** Kept for tax records when the account is deleted (SPEC §1.1). */
    userId: text('user_id').references(() => user.id, { onDelete: 'set null' }),
    email: text('email').notNull(),
    subtotalCents: integer('subtotal_cents').notNull(),
    discountCents: integer('discount_cents').notNull(),
    shippingCents: integer('shipping_cents').notNull(),
    taxCents: integer('tax_cents').notNull(),
    totalCents: integer('total_cents').notNull(),
    status: text('status', { enum: ['paid', 'fulfilled', 'refunded', 'attention'] }).notNull(),
    receiptUrl: text('receipt_url'),
    carrier: text('carrier'),
    tracking: text('tracking'),
    createdAt: now('created_at'),
    fulfilledAt: ms('fulfilled_at'),
  },
  (t) => [
    index('orders_status_idx').on(t.status),
    index('orders_created_idx').on(t.createdAt),
    index('orders_user_idx').on(t.userId),
    index('orders_payment_intent_idx').on(t.stripePaymentIntentId),
  ],
);

export const orderItems = sqliteTable(
  'order_items',
  {
    id: id(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    productId: text('product_id')
      .notNull()
      .references(() => products.id),
    nameSnapshot: text('name_snapshot').notNull(),
    unitPriceCents: integer('unit_price_cents').notNull(),
    quantity: integer('quantity').notNull(),
  },
  (t) => [index('order_items_order_idx').on(t.orderId)],
);

export const processedWebhooks = sqliteTable('processed_webhooks', {
  stripeEventId: text('stripe_event_id').primaryKey(),
  processedAt: now('processed_at'),
});

// ---- Course (SPEC §8, §10). Content lives in src/content/course/; `lessons` mirrors
// its metadata (upserted on write, see src/server/course.ts) so progress can join on it.
export const lessons = sqliteTable('lessons', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  sortOrder: integer('sort_order').notNull(),
  durationMin: integer('duration_min').notNull(),
  isPreview: integer('is_preview', { mode: 'boolean' }).notNull(),
  bunnyVideoId: text('bunny_video_id'),
});

const lessonId = () =>
  text('lesson_id')
    .notNull()
    .references(() => lessons.id);

export const healthAck = sqliteTable('health_ack', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  acknowledgedAt: now('acknowledged_at'),
});

export const lessonProgress = sqliteTable(
  'lesson_progress',
  {
    userId: userId(),
    lessonId: lessonId(),
    lastBlock: text('last_block'),
    videoPositionS: integer('video_position_s').notNull().default(0),
    completedAt: ms('completed_at'),
    updatedAt: now('updated_at'),
  },
  (t) => [primaryKey({ columns: [t.userId, t.lessonId] })],
);

export const lessonResponses = sqliteTable(
  'lesson_responses',
  {
    userId: userId(),
    lessonId: lessonId(),
    blockId: text('block_id').notNull(),
    response: text('response', { mode: 'json' }).$type<unknown>().notNull(),
    updatedAt: now('updated_at'),
  },
  (t) => [primaryKey({ columns: [t.userId, t.lessonId, t.blockId] })],
);

// ---- Ops (SPEC §14): webhook events that failed, for the admin sidebar badge.
// A later successful retry shows up in processed_webhooks, which clears the badge.
export const webhookFailures = sqliteTable(
  'webhook_failures',
  {
    id: id(),
    stripeEventId: text('stripe_event_id').notNull(),
    type: text('type').notNull(),
    createdAt: now('created_at'),
  },
  (t) => [index('webhook_failures_created_idx').on(t.createdAt)],
);
