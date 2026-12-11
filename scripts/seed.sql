-- Local/staging seed (SPEC §12). Idempotent: fixed ids, INSERT OR REPLACE.
-- Dates are relative to now so upcoming events stay upcoming.
-- Later phases append products and lessons.

INSERT OR REPLACE INTO events (id, title, description, starts_at, ends_at, timezone, venue_name, address, city, price_text, link_url, status) VALUES
  ('seed-event-1', 'TODO: Morning breath circle', 'TODO: copy. A gentle, guided group session for all levels.',
   (unixepoch('now', '+9 days', 'start of day', '+15 hours') * 1000), (unixepoch('now', '+9 days', 'start of day', '+16 hours', '+30 minutes') * 1000),
   'America/Chicago', 'Riverside Studio', '123 Placeholder St', 'Austin, TX', '$25', 'https://example.com/rsvp', 'published'),
  ('seed-event-2', 'TODO: Breath & sound evening', 'TODO: copy. Slow breathing paired with live sound.',
   (unixepoch('now', '+23 days', 'start of day', '+25 hours') * 1000), (unixepoch('now', '+23 days', 'start of day', '+27 hours') * 1000),
   'America/Chicago', 'The Quiet Room', '456 Example Ave', 'Austin, TX', 'Free', NULL, 'published'),
  ('seed-event-3', 'TODO: Weekend workshop', 'TODO: copy. Two half-days to build a daily practice.',
   (unixepoch('now', '+41 days', 'start of day', '+17 hours') * 1000), (unixepoch('now', '+41 days', 'start of day', '+22 hours') * 1000),
   'America/Los_Angeles', 'Canyon House', '789 Sample Rd', 'Los Angeles, CA', '$140', 'https://example.com/workshop', 'published'),
  ('seed-event-draft', 'TODO: Draft event (never shown)', 'Draft.',
   (unixepoch('now', '+5 days') * 1000), (unixepoch('now', '+5 days', '+1 hour') * 1000),
   'America/Chicago', 'Draft Venue', '1 Draft St', 'Austin, TX', NULL, NULL, 'draft'),
  ('seed-event-past', 'TODO: Past event (never shown)', 'Past.',
   (unixepoch('now', '-5 days') * 1000), (unixepoch('now', '-5 days', '+1 hour') * 1000),
   'America/Chicago', 'Past Venue', '1 Past St', 'Austin, TX', NULL, NULL, 'published');

INSERT OR REPLACE INTO session_requests (id, created_at, name, email, phone, message, status, starred) VALUES
  ('seed-req-1', (unixepoch('now', '-2 hours') * 1000), 'Avery Example', 'avery@example.com', '+1 512 555 0101',
   'TODO: I''ve been curious about breathwork for stress. Is a private session a good place to start?', 'new', 0),
  ('seed-req-2', (unixepoch('now', '-1 day') * 1000), 'Jordan Sample', 'jordan@example.com', '+44 20 7946 0958',
   'TODO: Looking for something for my team of six.', 'contacted', 1),
  ('seed-req-3', (unixepoch('now', '-6 days') * 1000), 'Sam Placeholder', 'sam@example.com', '(512) 555-0199',
   'TODO: Would love a weekly session.', 'scheduled', 0);

-- Products (SPEC §12: 3 crystals). Upsert, not REPLACE: order_items reference these rows.
-- Copy follows SPEC §4: origin, look, size, tradition. Never healing or energy claims.
INSERT INTO products (id, slug, name, short_desc, description, price_cents, details, images, stock, status, sort_order)
VALUES
  ('seed-prod-amethyst', 'amethyst-cluster', 'TODO: Amethyst cluster',
   'TODO: copy. A small violet cluster from Uruguay.',
   'TODO: copy. Deep violet points on a grey matrix. Traditionally associated with calm and clear thinking. Each piece is unique, so yours will differ a little from the photos.',
   3800, '{"origin":"Artigas, Uruguay","size":"About 6 × 4 cm","weight":"About 120 g","notes":"Natural; small variations in color and shape."}',
   '["/products/amethyst-1.svg","/products/amethyst-2.svg"]', 12, 'active', 1),
  ('seed-prod-rose', 'rose-quartz-palm-stone', 'TODO: Rose quartz palm stone',
   'TODO: copy. A smooth, soft-pink stone that fits your hand.',
   'TODO: copy. Hand-polished rose quartz from Madagascar. Traditionally associated with kindness. Nice to hold during a few slow breaths.',
   2400, '{"origin":"Madagascar","size":"About 5 × 4 cm","weight":"About 80 g","notes":"Polished by hand."}',
   '["/products/rose-quartz-1.svg","/products/rose-quartz-2.svg"]', 8, 'active', 2),
  ('seed-prod-clear', 'clear-quartz-point', 'TODO: Clear quartz point',
   'TODO: copy. A single clear point from Arkansas.',
   'TODO: copy. A natural clear quartz point with a few rainbow inclusions. Traditionally associated with focus.',
   2900, '{"origin":"Arkansas, USA","size":"About 7 cm tall","weight":"About 60 g"}',
   '["/products/clear-quartz-1.svg","/products/clear-quartz-2.svg"]', 0, 'active', 3),
  ('seed-prod-draft', 'smoky-quartz-draft', 'TODO: Draft product',
   'Never shown publicly.', 'Draft.', 1000, '{}', '["/products/smoky-quartz-1.svg"]', 5, 'draft', 4)
ON CONFLICT(id) DO UPDATE SET
  slug = excluded.slug, name = excluded.name, short_desc = excluded.short_desc,
  description = excluded.description, price_cents = excluded.price_cents, details = excluded.details,
  images = excluded.images, stock = excluded.stock, status = excluded.status, sort_order = excluded.sort_order;
