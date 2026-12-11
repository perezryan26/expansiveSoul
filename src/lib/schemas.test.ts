import { describe, expect, it } from 'vitest';
import {
  analyticsEventSchema,
  fieldErrors,
  newsletterSchema,
  safeNext,
  sessionRequestSchema,
} from './schemas';

const valid = {
  name: 'Avery',
  email: 'avery@example.com',
  phone: '+1 (512) 555-0101',
  message: 'Hello',
};

describe('sessionRequestSchema', () => {
  it('accepts a valid request and trims text', () => {
    const r = sessionRequestSchema.safeParse({ ...valid, name: '  Avery  ' });
    expect(r.success && r.data.name).toBe('Avery');
  });

  it.each([
    ['name', ''],
    ['name', '   '],
    ['name', 'x'.repeat(101)],
    ['email', 'not-an-email'],
    ['email', `${'x'.repeat(195)}@example.com`],
    ['phone', ''],
    ['phone', '555'], // too few digits
    ['phone', '+1 512 abc 0101'],
    ['phone', '1'.repeat(31)],
    ['message', ''],
    ['message', 'x'.repeat(2001)],
  ])('rejects %s = %j with a field message', (field, value) => {
    const r = sessionRequestSchema.safeParse({ ...valid, [field]: value });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error)[field]).toBeTypeOf('string');
  });

  it.each(['+44 20 7946 0958', '(512) 555-0199', '512.555.0199', '+61412345678'])(
    'accepts international phone %s',
    (phone) => expect(sessionRequestSchema.safeParse({ ...valid, phone }).success).toBe(true),
  );
});

describe('safeNext', () => {
  it('keeps same-site paths and rejects everything else', () => {
    expect(safeNext('/course/breath-basics?x=1')).toBe('/course/breath-basics?x=1');
    for (const bad of [
      null,
      undefined,
      '',
      'https://evil.example',
      '//evil.example',
      '/\\evil.example',
      'javascript:alert(1)',
    ])
      expect(safeNext(bad)).toBe('/account');
  });
});

describe('newsletterSchema', () => {
  it('validates email', () => {
    expect(newsletterSchema.safeParse({ email: 'a@b.co' }).success).toBe(true);
    expect(newsletterSchema.safeParse({ email: 'nope' }).success).toBe(false);
  });
});

describe('analyticsEventSchema', () => {
  const base = { sessionId: 'abcdefgh-1234', type: 'page_view', path: '/' };
  it('allows only listed event types', () => {
    expect(analyticsEventSchema.safeParse(base).success).toBe(true);
    expect(analyticsEventSchema.safeParse({ ...base, type: 'drop_table' }).success).toBe(false);
  });
  it('bounds meta', () => {
    const big = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`k${i}`, i]));
    expect(analyticsEventSchema.safeParse({ ...base, meta: big }).success).toBe(false);
    expect(analyticsEventSchema.safeParse({ ...base, meta: { event_id: 'x' } }).success).toBe(true);
  });
});
