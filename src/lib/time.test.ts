import { describe, expect, it } from 'vitest';
import { utcToZoned, zonedToUtc } from './time';

describe('zoned time', () => {
  it('round-trips wall time in a zone, across DST', () => {
    // Chicago is UTC-6 in winter, UTC-5 in summer.
    expect(new Date(zonedToUtc('2026-01-15T18:30', 'America/Chicago')).toISOString()).toBe(
      '2026-01-16T00:30:00.000Z',
    );
    expect(new Date(zonedToUtc('2026-07-15T18:30', 'America/Chicago')).toISOString()).toBe(
      '2026-07-15T23:30:00.000Z',
    );
    for (const s of ['2026-01-15T18:30', '2026-07-15T09:05', '2026-11-01T12:00'])
      expect(utcToZoned(zonedToUtc(s, 'America/Chicago'), 'America/Chicago')).toBe(s);
    expect(utcToZoned(Date.UTC(2026, 0, 1, 12), 'Asia/Kolkata')).toBe('2026-01-01T17:30');
  });
});
