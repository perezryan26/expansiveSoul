// Fills a separate local database (.wrangler/demo) with made-up but consistent data, so the
// site and admin look lived-in. Local only: never point this at staging or production.
// Orders, requests, subscribers and members come from the same simulated visits as the
// analytics, so the admin's numbers agree with each other. `pnpm demo` runs it, then the site.
import { execFileSync } from 'node:child_process';
import { randomBytes, scryptSync } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';

const DIR = '.wrangler/demo';
const DAY = 86_400_000;
const NOW = Date.now();
const DAYS = 90;
const SHIPPING = 600;

// Small seeded generator: the same site every time, only the dates move.
let seed = 7;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const chance = (p) => rand() < p;
const int = (a, b) => a + Math.floor(rand() * (b - a + 1));
const pick = (list) => list[int(0, list.length - 1)];

const rows = {};
let n = 0;
const add = (table, row) => {
  const r = { id: `demo-${++n}`, ...row };
  (rows[table] ??= []).push(r);
  return r;
};

// ---- What the shop sells and what's on the calendar.
const PRODUCTS = [
  [
    'amethyst-cluster',
    'Amethyst cluster',
    3800,
    12,
    'active',
    'amethyst',
    'A small violet cluster from Uruguay.',
    'Deep violet points on a grey matrix. Traditionally associated with calm and clear thinking.',
    {
      origin: 'Artigas, Uruguay',
      size: 'About 6 × 4 cm',
      weight: 'About 120 g',
      notes: 'Natural; small variations in color and shape.',
    },
  ],
  [
    'rose-quartz-palm-stone',
    'Rose quartz palm stone',
    2400,
    18,
    'active',
    'rose-quartz',
    'A smooth, soft-pink stone that fits your hand.',
    'Hand-polished rose quartz. Traditionally associated with kindness. Nice to hold during a few slow breaths.',
    {
      origin: 'Madagascar',
      size: 'About 5 × 4 cm',
      weight: 'About 80 g',
      notes: 'Polished by hand.',
    },
  ],
  [
    'clear-quartz-point',
    'Clear quartz point',
    2900,
    0,
    'active',
    'clear-quartz',
    'A single clear point from Arkansas.',
    'A natural point with a few rainbow inclusions. Traditionally associated with focus.',
    { origin: 'Arkansas, USA', size: 'About 7 cm tall', weight: 'About 60 g' },
  ],
  [
    'smoky-quartz-freeform',
    'Smoky quartz freeform',
    4600,
    5,
    'active',
    'smoky-quartz',
    'Warm brown quartz with a polished face.',
    'One face is polished and the rest is left as it was found. Traditionally associated with steadiness.',
    {
      origin: 'Minas Gerais, Brazil',
      size: 'About 8 × 5 cm',
      weight: 'About 210 g',
      notes: 'Stands on its own.',
    },
  ],
  [
    'amethyst-tumbled-set',
    'Tumbled amethyst, set of three',
    1800,
    26,
    'active',
    'amethyst',
    'Three small stones in a cotton pouch.',
    'Small, rounded and easy to carry. Colors run from pale lilac to deep violet.',
    {
      origin: 'Rio Grande do Sul, Brazil',
      size: 'About 2 cm each',
      weight: 'About 45 g in all',
      notes: 'Comes in a cotton pouch.',
    },
  ],
  [
    'clear-quartz-cluster',
    'Clear quartz cluster',
    6400,
    3,
    'active',
    'clear-quartz',
    'A bright cluster for a shelf or windowsill.',
    'A group of slim, clear points on a shared base. Each piece is one of a kind.',
    { origin: 'Arkansas, USA', size: 'About 9 × 7 cm', weight: 'About 340 g' },
  ],
  [
    'rose-quartz-sphere',
    'Rose quartz sphere',
    5200,
    6,
    'draft',
    'rose-quartz',
    'A polished sphere on a wooden ring.',
    'Soft pink with faint white veils.',
    { origin: 'Madagascar', size: 'About 5 cm across' },
  ],
].map(([slug, name, price, stock, status, art, short, description, details], i) =>
  add('products', {
    slug,
    name,
    short_desc: short,
    description,
    price_cents: price,
    details: JSON.stringify(details),
    images: JSON.stringify(
      i % 2
        ? [`/products/${art}-2.svg`, `/products/${art}-1.svg`]
        : [`/products/${art}-1.svg`, `/products/${art}-2.svg`],
    ),
    stock,
    status,
    sort_order: i + 1,
    created_at: NOW - 120 * DAY,
  }),
);
const onSale = PRODUCTS.filter((p) => p.status === 'active');

const TZ = 'America/Chicago';
/** Local wall-clock time in Chicago, `days` from today. ponytail: ignores DST changes in between. */
const chicago = (days, hour) => {
  const d = new Date(NOW + days * DAY);
  const off = Number(
    new Intl.DateTimeFormat('en-US', { timeZone: TZ, timeZoneName: 'longOffset' })
      .formatToParts(d)
      .find((p) => p.type === 'timeZoneName')
      .value.slice(3, 6),
  );
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + (hour - off) * 3_600_000;
};
const events = [
  [
    6,
    9,
    1.25,
    'Morning breath circle',
    'A gentle, guided hour for all levels. Come as you are and leave a little slower.',
    'Riverside Studio',
    '210 River St',
    '$25',
    'published',
  ],
  [
    13,
    19,
    1.5,
    'Breath and sound evening',
    'Slow breathing with live singing bowls. Lie down, close your eyes and listen.',
    'The Quiet Room',
    '48 Alder Ave',
    '$35',
    'published',
  ],
  [
    20,
    9,
    1.25,
    'Morning breath circle',
    'A gentle, guided hour for all levels. Come as you are and leave a little slower.',
    'Riverside Studio',
    '210 River St',
    '$25',
    'published',
  ],
  [
    27,
    18,
    1,
    'Breathwork for beginners',
    'Never tried it? Start here. We go through the basics and practice together.',
    'Community Hall',
    '15 Park Rd',
    'Free',
    'published',
  ],
  [
    41,
    10,
    5,
    'A day to slow down',
    'Two guided practices, a long lunch and time outdoors. Small group.',
    'Canyon House',
    '7 Ridge Ln',
    '$140',
    'published',
  ],
  [
    55,
    10,
    2,
    'Partner breathing workshop',
    'Still deciding on the venue.',
    'To be confirmed',
    'To be confirmed',
    '$60',
    'draft',
  ],
  [
    -8,
    9,
    1.25,
    'Morning breath circle',
    'A gentle, guided hour for all levels.',
    'Riverside Studio',
    '210 River St',
    '$25',
    'published',
  ],
  [
    -29,
    19,
    1.5,
    'Breath and sound evening',
    'Slow breathing with live singing bowls.',
    'The Quiet Room',
    '48 Alder Ave',
    '$35',
    'published',
  ],
].map(([days, hour, hours, title, description, venue_name, address, price_text, status]) =>
  add('events', {
    title,
    description,
    starts_at: chicago(days, hour),
    ends_at: chicago(days, hour) + hours * 3_600_000,
    timezone: TZ,
    venue_name,
    address,
    city: 'Austin, TX',
    price_text,
    link_url: price_text === 'Free' ? null : 'https://example.com/tickets',
    status,
    created_at: NOW - 60 * DAY,
  }),
);

// ---- People. All invented; example.com addresses and 555-01xx numbers can't reach anyone.
const FIRST = [
  'Maya',
  'Theo',
  'Priya',
  'Lucas',
  'Elena',
  'Sam',
  'Noor',
  'Jonah',
  'Camille',
  'Diego',
  'Ruth',
  'Kai',
  'Amara',
  'Felix',
  'Hana',
  'Owen',
  'Leila',
  'Marcus',
  'Ines',
  'Tomas',
  'Wren',
  'Asha',
  'Caleb',
  'Yuki',
];
const LAST = [
  'Bennett',
  'Okafor',
  'Reyes',
  'Lindqvist',
  'Shah',
  'Moreau',
  'Castillo',
  'Nguyen',
  'Hart',
  'Kowalski',
  'Adler',
  'Brooks',
  'Silva',
  'Tanaka',
  'Doyle',
  'Farouk',
];
let person = 0;
const someone = () => {
  const i = person++;
  const first = FIRST[i % FIRST.length];
  const last = LAST[(i * 5 + Math.floor(i / FIRST.length)) % LAST.length];
  const again = i >= FIRST.length * LAST.length ? i : '';
  return { name: `${first} ${last}`, email: `${first}.${last}${again}@example.com`.toLowerCase() };
};
const MESSAGES = [
  'I’ve been curious about breathwork for a while and would like to start one to one. Evenings are best for me.',
  'I came to the morning circle last month and loved it. Could we set up something regular?',
  'I have a hard time winding down after work. Is this something you could help me build a routine for?',
  'Looking for a session for my team of eight, ideally at our office. What would that involve?',
  'I’m brand new to this and a little nervous. Do you do online sessions?',
  'My partner and I would like to do a session together. Is that possible?',
  'I sing in a choir and want to get more comfortable with slow, steady breathing.',
  'I’d like to give a session to my sister for her birthday. Do you offer gift sessions?',
  'I finished the course and would like to go a bit further with some guidance.',
  'I’m pregnant and want to ask what’s suitable before booking anything.',
];
const NOTES = [
  'Prefers Tuesday evenings.',
  'Asked about online. Sent times.',
  'Booked for next week.',
  null,
  null,
];
const SOURCES = [
  [0.34, null, null, null, null],
  [0.24, 'https://www.google.com/', null, null, null],
  [0.22, 'https://www.instagram.com/', 'instagram', 'social', 'bio-link'],
  [0.12, null, 'newsletter', 'email', 'monthly-note'],
  [0.08, 'https://www.youtube.com/', 'youtube', 'social', 'free-practice'],
];
const LESSONS = [
  [
    'lesson-1',
    'arriving',
    'Arriving in your breath',
    12,
    1,
    ['l1-welcome', 'l1-breath', 'l1-reflect'],
  ],
  [
    'lesson-2',
    'box-breathing',
    'Finding a steady rhythm',
    15,
    0,
    ['l2-video', 'l2-breath', 'l2-reflect'],
  ],
  ['lesson-3', 'everyday-practice', 'Making it yours', 14, 0, ['l3-video', 'l3-breath']],
];
LESSONS.forEach(([id, slug, title, duration_min, is_preview], sort_order) =>
  add('lessons', { id, slug, title, sort_order, duration_min, is_preview }),
);

const members = [];
const makeUser = (who, at) =>
  add('user', { ...who, email_verified: 1, created_at: at, updated_at: at });
const makeMember = (who, at, source = 'stripe') => {
  const u = makeUser(who, at);
  add('entitlements', {
    user_id: u.id,
    type: 'course',
    source,
    stripe_session_id: source === 'stripe' ? `cs_demo_course_${u.id}` : null,
    granted_at: at,
  });
  members.push({ ...u, at });
  return u;
};
const progress = (u, lesson, at, done) => {
  const [lesson_id, , , , , blocks] = lesson;
  (rows.lesson_progress ??= []).push({
    user_id: u.id,
    lesson_id,
    last_block: done ? blocks.at(-1) : pick(blocks),
    completed_at: done ? at : null,
    updated_at: at,
  });
};

// ---- Ninety days of visits: a slow climb, busier weekends, evenings over mornings.
for (let day = DAYS - 1; day >= 0; day--) {
  const start = Math.floor(NOW / DAY) * DAY - day * DAY;
  const weekend = [0, 6].includes(new Date(start).getUTCDay());
  const visits = Math.round(
    (22 + (DAYS - day) * 0.42) * (weekend ? 1.3 : 1) * (0.8 + rand() * 0.4),
  );
  for (let v = 0; v < visits; v++) {
    let at = start + int(12, 27) * 3_600_000 + int(0, 3_599_999);
    if (at > NOW - 600_000) continue;
    let r = rand();
    const [, referrer, utm_source, utm_medium, utm_campaign] =
      SOURCES.find(([w]) => (r -= w) < 0) ?? SOURCES[0];
    const from = { referrer, utm_source, utm_medium, utm_campaign };
    const session_id = `demo-visit-${day}-${v}`;
    const device = chance(0.62) ? 'mobile' : chance(0.9) ? 'desktop' : 'tablet';
    const track = (type, path, meta) =>
      add('analytics_events', {
        created_at: Math.min((at += int(4, 50) * 1000), NOW),
        session_id,
        type,
        path,
        meta: meta ? JSON.stringify(meta) : null,
        device,
        ...from,
      });

    const entry = rand();
    if (entry < 0.72) {
      track('page_view', '/');
      if (chance(0.31)) track('breath_start', '/');
      if (chance(0.06)) track('event_link_click', '/', { event_id: pick(events).id });
      if (chance(0.035)) {
        track('newsletter_submit', '/');
        add('subscribers', {
          email: someone().email,
          status: chance(0.06) ? 'unsubscribed' : 'subscribed',
          unsubscribe_token: `demo-token-${n}`,
          source: 'landing',
          created_at: at,
          updated_at: at,
        });
      }
      if (chance(0.03)) {
        track('session_form_start', '/');
        if (chance(0.42)) {
          track('session_request_submit', '/');
          const who = someone();
          const age = (NOW - at) / DAY;
          const status =
            age < 3
              ? 'new'
              : age < 9
                ? pick(['new', 'contacted'])
                : age < 25
                  ? pick(['contacted', 'scheduled'])
                  : pick(['scheduled', 'closed', 'closed']);
          const req = add('session_requests', {
            created_at: at,
            ...who,
            phone: `(512) 555-01${String(int(0, 99)).padStart(2, '0')}`,
            message: MESSAGES[(rows.session_requests?.length ?? 0) % MESSAGES.length],
            status,
            starred: chance(0.2) ? 1 : 0,
            notes: status === 'new' ? null : pick(NOTES),
            session_id,
            ...from,
          });
          add('email_log', {
            type: 'session_request_received',
            to_email: who.email,
            related_id: req.id,
            status: 'sent',
            created_at: at,
          });
        }
      }
    }
    if (entry > 0.86 || chance(0.16)) {
      track('page_view', '/course');
      track('course_preview_view', '/course');
      if (chance(0.34)) {
        track('lesson_start', '/course/arriving', { lesson: 'lesson-1' });
        if (chance(0.4)) track('breath_exercise_complete', '/course/arriving');
      }
      if (chance(0.09)) {
        track('course_checkout_start', '/course');
        if (chance(0.55)) {
          track('course_purchase', '/course');
          makeMember(someone(), at);
        }
      } else if (chance(0.05)) makeUser(someone(), at);
    }
    // A returning member, sometimes: they do lessons and get the shop discount.
    const member = members.length && chance(0.07) ? pick(members) : null;
    if (member) {
      const next = LESSONS.find(
        ([id]) => !rows.lesson_progress?.some((p) => p.user_id === member.id && p.lesson_id === id),
      );
      if (next) {
        track('page_view', `/course/${next[1]}`);
        track('lesson_start', `/course/${next[1]}`, { lesson: next[0] });
        const done = chance(0.78);
        if (done) {
          track('breath_exercise_complete', `/course/${next[1]}`);
          track('lesson_complete', `/course/${next[1]}`, { lesson: next[0] });
        }
        progress(member, next, at, done);
      }
    }
    if (member || (entry > 0.72 && entry <= 0.86) || chance(0.14)) {
      track('page_view', '/shop');
      track('shop_view', '/shop');
      if (!chance(0.58)) continue;
      const items = [pick(onSale)];
      if (chance(0.3)) items.push(pick(onSale.filter((p) => p !== items[0])));
      items.forEach((p) => track('product_quickview', '/shop', { product: p.slug }));
      if (!chance(0.24)) continue;
      const lines = items
        .filter((p) => p.stock > 0)
        .map((p) => ({ p, quantity: chance(0.85) ? 1 : 2 }));
      if (!lines.length) continue;
      lines.forEach((l) =>
        track('add_to_cart', '/shop', { product: l.p.slug, quantity: l.quantity }),
      );
      if (!chance(0.6)) continue;
      track('checkout_start', '/shop', { items: lines.reduce((s, l) => s + l.quantity, 0) });
      if (!chance(0.7)) continue;
      track('purchase', '/shop/success');
      const subtotal = lines.reduce((s, l) => s + l.p.price_cents * l.quantity, 0);
      const discount = member ? Math.round(subtotal * 0.1) : 0;
      const tax = Math.round((subtotal - discount) * 0.0825);
      const age = (NOW - at) / DAY;
      const shipped = age > 3;
      const status = shipped ? (chance(0.05) ? 'refunded' : 'fulfilled') : 'paid';
      const sent = status === 'fulfilled';
      const order = add('orders', {
        // The admin shows the first eight characters.
        id: Math.floor(rand() * 2 ** 32)
          .toString(16)
          .padStart(8, '0'),
        stripe_session_id: `cs_demo_${n}`,
        user_id: member?.id ?? null,
        email: member?.email ?? someone().email,
        subtotal_cents: subtotal,
        discount_cents: discount,
        shipping_cents: SHIPPING,
        tax_cents: tax,
        total_cents: subtotal - discount + SHIPPING + tax,
        status,
        carrier: sent ? 'USPS' : null,
        tracking: sent ? `DEMO${String(n).padStart(8, '0')}` : null,
        created_at: at,
        fulfilled_at: sent ? at + int(1, 2) * DAY : null,
      });
      lines.forEach((l) =>
        add('order_items', {
          order_id: order.id,
          product_id: l.p.id,
          name_snapshot: l.p.name,
          unit_price_cents: l.p.price_cents,
          quantity: l.quantity,
        }),
      );
      if (sent)
        add('email_log', {
          type: 'shipped',
          to_email: order.email,
          related_id: order.id,
          status: 'sent',
          created_at: order.fulfilled_at,
        });
    }
  }
}
// One of each thing that needs a human, so the sidebar badges show.
const waiting = rows.orders.filter((o) => o.status === 'paid');
if (waiting.length > 1) waiting[0].status = 'attention';
add('email_log', {
  type: 'newsletter_welcome',
  to_email: 'bounced@example.com',
  status: 'failed',
  created_at: NOW - DAY,
});

// The member to browse as: lesson 1 done, lesson 2 under way, two orders.
const demo = makeMember(
  { name: 'Demo Member', email: 'member@example.com' },
  NOW - 21 * DAY,
  'comp',
);
progress(demo, LESSONS[0], NOW - 14 * DAY, true);
progress(demo, LESSONS[1], NOW - 2 * DAY, false);
rows.orders
  .filter((o) => !o.user_id && o.status === 'fulfilled')
  .filter((_, i, all) => i === all.length - 2 || i === all.length - 7)
  .forEach((o) => Object.assign(o, { user_id: demo.id, email: demo.email }));
// Better Auth's own password format (scrypt), so the demo signs in like anyone else.
const PASSWORD = 'demo-password';
const salt = randomBytes(16).toString('hex');
const key = scryptSync(PASSWORD, salt, 64, { N: 16384, r: 16, p: 1, maxmem: 2 ** 27 });
add('account', {
  account_id: demo.id,
  provider_id: 'credential',
  user_id: demo.id,
  password: `${salt}:${key.toString('hex')}`,
  created_at: NOW,
  updated_at: NOW,
});

// ---- Self-check, then write it out.
const total = (t) => rows[t].length;
const purchases = rows.analytics_events.filter((e) => e.type === 'purchase').length;
if (purchases !== total('orders'))
  throw new Error(`orders ${total('orders')} ≠ purchases ${purchases}`);

const lit = (v) =>
  v == null ? 'NULL' : typeof v === 'number' ? v : `'${String(v).replaceAll("'", "''")}'`;
const ORDER = [
  'products',
  'events',
  'lessons',
  'user',
  'account',
  'entitlements',
  'lesson_progress',
  'session_requests',
  'subscribers',
  'orders',
  'order_items',
  'email_log',
  'analytics_events',
];
const sql = ORDER.flatMap((table) => {
  const cols = Object.keys(rows[table][0]);
  const out = [];
  for (let i = 0; i < rows[table].length; i += 100)
    out.push(
      `INSERT INTO "${table}" (${cols.join(', ')}) VALUES\n${rows[table]
        .slice(i, i + 100)
        .map((r) => `(${cols.map((c) => lit(r[c])).join(', ')})`)
        .join(',\n')};`,
    );
  return out;
}).join('\n');

rmSync(DIR, { recursive: true, force: true });
mkdirSync(DIR, { recursive: true });
writeFileSync(`${DIR}/data.sql`, sql);
const d1 = (...args) =>
  execFileSync('pnpm', ['exec', 'wrangler', 'd1', ...args, '--local', '--persist-to', DIR], {
    stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, CI: '1', WRANGLER_HIDE_BANNER: 'true' },
  });
d1('migrations', 'apply', 'DB');
d1('execute', 'DB', '--file', `${DIR}/data.sql`);
console.log(ORDER.map((t) => `${t} ${total(t)}`).join(' · '));
console.log(`
Site    http://localhost:4321
Admin   http://localhost:4321/admin
Member  http://localhost:4321/signin  (${demo.email} / ${PASSWORD})
`);
