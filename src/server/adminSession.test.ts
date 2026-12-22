import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { getDb } from '../db';
import { adminSessions } from '../db/schema';
import { touchAdminSession } from './adminSession';

const MIN = 60_000;
const T0 = 1_800_000_000_000;
const token = (claims: object) => `h.${btoa(JSON.stringify(claims))}.s`;
const at = (ms: number) => token({ iat: ms / 1000 });

describe('admin idle timeout', () => {
  it('keeps an active session alive well past 30 minutes', async () => {
    const db = getDb(env.DB);
    for (let m = 0; m <= 120; m += 29)
      expect(await touchAdminSession(db, at(T0), T0 + m * MIN), `${m} min`).toBe(true);
  });

  it('refuses an idle session, and keeps refusing it once its row is cleaned up', async () => {
    const db = getDb(env.DB);
    expect(await touchAdminSession(db, at(T0), T0)).toBe(true);
    const later = T0 + 33 * MIN;
    expect(await touchAdminSession(db, at(T0), later)).toBe(false);
    // A new sign-in works, and clears the old row.
    expect(await touchAdminSession(db, at(later), later)).toBe(true);
    expect(await db.select().from(adminSessions)).toHaveLength(1);
    expect(await touchAdminSession(db, at(T0), later)).toBe(false);
  });

  it('refuses an unseen old token and one without an issue time', async () => {
    const db = getDb(env.DB);
    expect(await touchAdminSession(db, at(T0), T0 + 60 * MIN)).toBe(false);
    expect(await touchAdminSession(db, token({}), T0)).toBe(false);
  });

  it('stores a hash, never the token', async () => {
    const db = getDb(env.DB);
    await touchAdminSession(db, at(T0), T0);
    const [row] = await db.select().from(adminSessions);
    expect(row?.id).toMatch(/^[0-9a-f]{64}$/);
  });
});
