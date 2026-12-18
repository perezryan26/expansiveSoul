// Weekly D1 → R2 export as SQL (SPEC §14). D1 Time Travel covers point-in-time recovery;
// this is the off-database copy. Restore: gunzip, then `wrangler d1 execute DB --file`.
import { log } from './log';

const q = (v: unknown): string => {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number' || typeof v === 'bigint') return String(v);
  if (v instanceof ArrayBuffer || Array.isArray(v))
    return `X'${[...new Uint8Array(v as ArrayBuffer | number[])].map((b) => b.toString(16).padStart(2, '0')).join('')}'`;
  // One statement per line, even for multi-line text: newlines become char(10)/char(13).
  return `'${String(v)
    .replace(/'/g, "''")
    .replace(/\r/g, "' || char(13) || '")
    .replace(/\n/g, "' || char(10) || '")}'`;
};

/** The whole database as SQL: schema first, then rows; FK checks deferred to the end of the import. */
export async function dumpSql(db: D1Database) {
  const { results: objects } = await db
    .prepare(
      // Tables before indexes; skip SQLite/D1 internals (d1_migrations is kept so a restore knows its version).
      "SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY type = 'table' DESC, name",
    )
    .all<{ type: string; name: string; sql: string }>();
  const out = ['PRAGMA defer_foreign_keys = true;'];
  // Schema as stored is multi-line; its newlines are only whitespace.
  for (const o of objects) out.push(`${o.sql.replace(/\s*\n\s*/g, ' ')};`);
  for (const t of objects.filter((o) => o.type === 'table')) {
    // ponytail: whole table in one query; page by rowid if a table outgrows Worker memory.
    const { results } = await db
      .prepare(`SELECT * FROM "${t.name}"`)
      .all<Record<string, unknown>>();
    for (const row of results) {
      const cols = Object.keys(row);
      out.push(
        `INSERT INTO "${t.name}" (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols.map((c) => q(row[c])).join(', ')});`,
      );
    }
  }
  return out.join('\n') + '\n';
}

/** Write `backups/YYYY-MM-DD.sql.gz` to the private BACKUPS bucket. Old copies expire by bucket lifecycle rule. */
export async function backupD1(env: { DB: D1Database; BACKUPS: R2Bucket }, now = new Date()) {
  const key = `backups/${now.toISOString().slice(0, 10)}.sql.gz`;
  try {
    const sql = await dumpSql(env.DB);
    const gz = await new Response(
      new Blob([sql]).stream().pipeThrough(new CompressionStream('gzip')),
    ).arrayBuffer();
    await env.BACKUPS.put(key, gz, {
      httpMetadata: { contentType: 'application/sql', contentEncoding: 'gzip' },
    });
    log('info', 'backup.done', { key, bytes: gz.byteLength });
    return key;
  } catch (err) {
    log('error', 'backup.failed', { key, error: String(err) });
    throw err;
  }
}
