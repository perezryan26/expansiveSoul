import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { getDb } from '../db';
import { entitlements, user } from '../db/schema';
import { isPaid } from './entitlements';

const db = getDb(env.DB);
const at = new Date();

async function makeUser(id: string) {
  await db
    .insert(user)
    .values({ id, name: '', email: `${id}@example.com`, createdAt: at, updatedAt: at });
}

describe('isPaid', () => {
  it('is false with no entitlement, true with an active one, false once revoked', async () => {
    await makeUser('u1');
    expect(await isPaid(db, 'u1')).toBe(false);

    await db.insert(entitlements).values({ userId: 'u1', type: 'course', source: 'comp' });
    expect(await isPaid(db, 'u1')).toBe(true);

    await db.update(entitlements).set({ revokedAt: new Date() });
    expect(await isPaid(db, 'u1')).toBe(false);
  });

  it('is per user', async () => {
    await makeUser('u1');
    await makeUser('u2');
    await db.insert(entitlements).values({ userId: 'u1', type: 'course', source: 'stripe' });
    expect(await isPaid(db, 'u2')).toBe(false);
  });

  it('deleting a user deletes their entitlements (FK cascade)', async () => {
    await makeUser('u1');
    await db.insert(entitlements).values({ userId: 'u1', type: 'course', source: 'comp' });
    await db.delete(user);
    expect(await db.select().from(entitlements)).toEqual([]);
  });
});
