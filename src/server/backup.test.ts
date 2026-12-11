import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { backupD1, dumpSql } from './backup';

const tables = async () =>
  (
    await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
    ).all<{ name: string }>()
  ).results.map((t) => t.name);

it('round-trips: dump, drop everything, load the dump, dump again', async () => {
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES ('u1', 'O''Brien', 'o@example.com', 1, 1, 1)",
    ),
    env.DB.prepare(
      "INSERT INTO session_requests (id, name, email, phone, message, status, starred, notes, created_at) VALUES ('r1', 'A', 'a@example.com', '1', 'line one\nline ''two''\r\nthree', 'new', 0, NULL, 5)",
    ),
  ]);
  const before = await dumpSql(env.DB);
  expect(before.split('\n').filter((l) => l.startsWith('INSERT')).length).toBeGreaterThanOrEqual(2);
  expect(before).not.toMatch(/line one\n/); // one statement per line

  const names = await tables();
  await env.DB.batch([
    env.DB.prepare('PRAGMA defer_foreign_keys = true'),
    ...names.map((n) => env.DB.prepare(`DROP TABLE "${n}"`)),
  ]);
  expect(await tables()).toEqual([]);
  await env.DB.exec(before);

  expect(await dumpSql(env.DB)).toBe(before);
  const row = await env.DB.prepare("SELECT message FROM session_requests WHERE id = 'r1'").first<{
    message: string;
  }>();
  expect(row?.message).toBe("line one\nline 'two'\r\nthree");
});

it('writes a gzipped dump to the private bucket', async () => {
  const key = await backupD1(env, new Date('2026-12-14T03:00:00Z'));
  expect(key).toBe('backups/2026-12-14.sql.gz');
  const obj = await env.BACKUPS.get(key);
  const sql = await new Response(obj?.body?.pipeThrough(new DecompressionStream('gzip'))).text();
  expect(sql).toContain('CREATE TABLE');
});
