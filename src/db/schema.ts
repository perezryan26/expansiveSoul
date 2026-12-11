// D1 schema (SPEC §10). Timestamps are integer epoch milliseconds (UTC).
// Tables are added phase by phase; Better Auth tables arrive in Phase 3.
import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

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
