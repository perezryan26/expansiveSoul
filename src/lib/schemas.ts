// Shared client/server validation (SPEC §2: zod). Messages are user-facing copy.
// zod/mini: same validation as classic zod, but tree-shakes to a few KB in islands.
import * as z from 'zod/mini';
import { CART_MAX_LINES, CART_MAX_QTY } from '../config';

// type="email" inputs already strip whitespace in the browser.
const email = z
  .email({ error: 'Please enter a valid email.' })
  .check(z.maxLength(200, 'That email looks too long.'));

/** Loose international phone: digits plus + ( ) - . and spaces, 7–15 digits. */
const phone = z.string().check(
  z.trim(),
  z.minLength(1, 'Please add a phone number.'),
  z.maxLength(30, 'That number looks too long.'),
  z.regex(/^\+?[\d\s().-]+$/, 'Please use digits, spaces, and + ( ) - only.'),
  z.refine((v) => {
    const digits = v.replace(/\D/g, '').length;
    return digits >= 7 && digits <= 15;
  }, 'Please check the number.'),
);

const text = (min: string, max: number, maxMsg: string) =>
  z.string().check(z.trim(), z.minLength(1, min), z.maxLength(max, maxMsg));

export const sessionRequestSchema = z.object({
  name: text('Please share your name.', 100, 'Please keep it under 100 characters.'),
  email,
  phone,
  message: text(
    'A few words about what you’re looking for helps.',
    2000,
    'Please keep it under 2000 characters.',
  ),
});
export type SessionRequestInput = z.infer<typeof sessionRequestSchema>;

export const newsletterSchema = z.object({ email });
export type NewsletterInput = z.infer<typeof newsletterSchema>;

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
const newPassword = z
  .string()
  .check(
    z.minLength(PASSWORD_MIN, `Please use at least ${PASSWORD_MIN} characters.`),
    z.maxLength(PASSWORD_MAX, `Please keep it under ${PASSWORD_MAX} characters.`),
  );
const next = z.optional(z.string().check(z.maxLength(200)));

export const signInSchema = z.object({
  email,
  password: z
    .string()
    .check(
      z.minLength(1, 'Please enter your password.'),
      z.maxLength(PASSWORD_MAX, 'That password looks too long.'),
    ),
  next,
});
export const signUpSchema = z.object({ email, password: newPassword, next });
export const forgotPasswordSchema = z.object({ email });
export const resetPasswordSchema = z.object({
  password: newPassword,
  token: z.string().check(z.minLength(1), z.maxLength(200)),
});

/** Where to land after sign-in: a same-site path only, else /account. */
export const safeNext = (next?: string | null) =>
  next && /^\/(?![/\\])/.test(next) ? next : '/account';

export const cartCheckoutSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().check(z.minLength(1), z.maxLength(64)),
        quantity: z.int().check(z.gte(1), z.lte(CART_MAX_QTY)),
      }),
    )
    .check(z.minLength(1), z.maxLength(CART_MAX_LINES)),
});
export type CartCheckoutInput = z.infer<typeof cartCheckoutSchema>;

const blockId = z.string().check(z.minLength(1), z.maxLength(64));

/** Course autosave (SPEC §8.3). The server checks ids against content and entitlement. */
export const progressSchema = z.object({
  lessonId: blockId,
  lastBlock: z.optional(blockId),
  videoPositionS: z.optional(z.int().check(z.gte(0), z.lte(86_400))),
  completed: z.optional(z.boolean()),
});
export type ProgressInput = z.infer<typeof progressSchema>;

export const reflectionResponse = z.object({
  text: z.string().check(z.maxLength(5000, 'Please keep it under 5000 characters.')),
});
/** Chosen option per question (null = unanswered). */
export const checkResponse = z.object({
  answers: z.array(z.nullable(z.int().check(z.gte(0), z.lte(9)))).check(z.maxLength(3)),
});
export const responseSchema = z.object({
  blockId,
  response: z.union([reflectionResponse, checkResponse]),
});
export type ResponseInput = z.infer<typeof responseSchema>;

const short = (max: number) => z.optional(z.string().check(z.maxLength(max)));

/** First-touch attribution the client attaches to forms and beacons. */
export const attributionSchema = z.object({
  sessionId: short(64),
  utmSource: short(100),
  utmMedium: short(100),
  utmCampaign: short(100),
  referrer: short(500),
});
export type Attribution = z.infer<typeof attributionSchema>;

/** Fields every public form posts alongside its own (SPEC §6 server rules). */
export const formEnvelopeSchema = z.object({
  /** Honeypot. Humans never see or fill it. */
  website: z.optional(z.string()),
  turnstileToken: short(4096),
  attribution: z.optional(attributionSchema),
});

export const ANALYTICS_EVENT_TYPES = [
  'page_view',
  'breath_start',
  'session_form_start',
  'session_request_submit',
  'newsletter_submit',
  'event_link_click',
  'shop_view',
  'product_quickview',
  'add_to_cart',
  'checkout_start',
  'purchase',
  'course_preview_view',
  'course_checkout_start',
  'course_purchase',
  'lesson_start',
  'lesson_complete',
  'breath_exercise_complete',
] as const;
export type AnalyticsEventType = (typeof ANALYTICS_EVENT_TYPES)[number];

export const analyticsEventSchema = z.extend(attributionSchema, {
  sessionId: z.string().check(z.minLength(8), z.maxLength(64)),
  type: z.enum(ANALYTICS_EVENT_TYPES),
  path: z.string().check(z.maxLength(300)),
  meta: z.optional(
    z
      .record(
        z.string().check(z.maxLength(40)),
        z.union([z.string().check(z.maxLength(200)), z.number(), z.boolean()]),
      )
      .check(z.refine((m) => Object.keys(m).length <= 10)),
  ),
});

/** Field → first message, for inline form errors. */
export function fieldErrors(error: z.core.$ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form');
    out[key] ??= issue.message;
  }
  return out;
}
