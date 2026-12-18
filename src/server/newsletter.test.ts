import { env } from 'cloudflare:test';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { getDb } from '../db';
import { subscribers } from '../db/schema';
import { subscribe, unsubscribe } from './newsletter';

describe('newsletter', () => {
  it('lowercases and dedupes: second signup is a no-op', async () => {
    const db = getDb(env.DB);
    const first = await subscribe(db, 'Avery@Example.com', 'landing');
    expect(first?.email).toBe('avery@example.com');
    expect(await subscribe(db, 'avery@example.COM', 'landing')).toBeNull();
    expect(await db.select().from(subscribers)).toHaveLength(1);
  });

  it('unsubscribes by token, then resubscribes on a new signup with the same token', async () => {
    const db = getDb(env.DB);
    const sub = await subscribe(db, 'sam@example.com', 'landing');
    expect(sub).not.toBeNull();
    expect(await unsubscribe(db, sub!.unsubscribeToken)).toBe(true);
    const [left] = await db.select().from(subscribers).where(eq(subscribers.id, sub!.id));
    expect(left.status).toBe('unsubscribed');

    const again = await subscribe(db, 'sam@example.com', 'landing');
    expect(again?.status).toBe('subscribed');
    expect(again?.unsubscribeToken).toBe(sub!.unsubscribeToken);
  });

  it('rejects unknown tokens', async () => {
    expect(await unsubscribe(getDb(env.DB), 'nope')).toBe(false);
  });

  it('issues unguessable unique tokens', async () => {
    const db = getDb(env.DB);
    const a = await subscribe(db, 'a@example.com', 'landing');
    const b = await subscribe(db, 'b@example.com', 'landing');
    expect(a!.unsubscribeToken).toMatch(/^[\w-]{32}$/);
    expect(a!.unsubscribeToken).not.toBe(b!.unsubscribeToken);
  });
});
