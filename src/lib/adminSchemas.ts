// Admin inputs (SPEC §9), shared by the admin island's forms and /api/admin/*.
import * as z from 'zod/mini';

const req = (label: string, max: number) =>
  z
    .string()
    .check(
      z.trim(),
      z.minLength(1, `${label} is required.`),
      z.maxLength(max, `${label} is too long.`),
    );
const opt = (max: number) => z.nullish(z.string().check(z.trim(), z.maxLength(max, 'Too long.')));
const detail = (max: number) =>
  z.optional(z.string().check(z.trim(), z.maxLength(max, 'Too long.')));
const url = z.nullish(
  z.string().check(
    z.trim(),
    z.maxLength(500),
    z.refine(
      (v) => !v || /^(https:\/\/|http:\/\/localhost[:/])\S+$/.test(v),
      'Use a full https:// link.',
    ),
  ),
);
const validZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

export const eventInput = z
  .object({
    title: req('Title', 200),
    description: req('Description', 2000),
    startsAt: z.int(),
    endsAt: z.int(),
    timezone: z.string().check(z.refine(validZone, 'Pick a valid timezone.')),
    venueName: req('Venue', 200),
    address: req('Address', 300),
    city: req('City', 100),
    priceText: opt(100),
    linkUrl: url,
    imageUrl: url,
    status: z.enum(['draft', 'published']),
  })
  .check(
    z.refine((e) => e.endsAt > e.startsAt, { message: 'Ends after it starts.', path: ['endsAt'] }),
  );
export type EventInput = z.infer<typeof eventInput>;

/** Uploaded image keys (content-hashed, 960w variant) or local placeholder paths. */
const imageKey = z
  .string()
  .check(z.regex(/^(images\/[a-f0-9]{16}-960\.webp|\/[\w./-]{1,200})$/, 'Bad image.'));

export const productInput = z.object({
  name: req('Name', 120),
  slug: z
    .string()
    .check(
      z.regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Lowercase letters, numbers and dashes.'),
      z.maxLength(80),
    ),
  shortDesc: req('Short description', 200),
  description: req('Description', 5000),
  priceCents: z.int().check(z.gte(0), z.lte(10_000_000)),
  details: z.object({
    origin: detail(200),
    size: detail(200),
    weight: detail(200),
    notes: detail(500),
  }),
  images: z.array(imageKey).check(z.maxLength(12)),
  stock: z.int().check(z.gte(0), z.lte(100_000)),
  status: z.enum(['draft', 'active', 'archived']),
  sortOrder: z.int().check(z.gte(-10_000), z.lte(10_000)),
});
export type ProductInput = z.infer<typeof productInput>;

export const requestPatch = z.object({
  status: z.optional(z.enum(['new', 'contacted', 'scheduled', 'closed'])),
  starred: z.optional(z.boolean()),
  notes: z.optional(z.string().check(z.maxLength(5000))),
});

export const CARRIERS = ['USPS', 'UPS', 'FedEx', 'DHL', 'Other'] as const;
export const fulfillInput = z.object({
  carrier: z.enum(CARRIERS),
  tracking: req('Tracking number', 100),
});

export const compInput = z.object({ paid: z.boolean() });
export const subscriberPatch = z.object({ status: z.literal('unsubscribed') });

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

/** Carrier tracking page, when we know the carrier's URL pattern. */
export function trackingUrl(carrier: string, tracking: string) {
  const t = encodeURIComponent(tracking);
  const urls: Record<string, string> = {
    USPS: `https://tools.usps.com/go/TrackConfirmAction?tLabels=${t}`,
    UPS: `https://www.ups.com/track?tracknum=${t}`,
    FedEx: `https://www.fedex.com/fedextrack/?trknbr=${t}`,
    DHL: `https://www.dhl.com/us-en/home/tracking.html?tracking-id=${t}`,
  };
  return urls[carrier] ?? null;
}
