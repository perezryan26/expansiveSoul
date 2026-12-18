// Structured JSON logs for Workers Logs (SPEC §14).
// Never put emails, tokens or IPs in info-level fields.
type Level = 'debug' | 'info' | 'warn' | 'error';

export function log(level: Level, msg: string, fields: Record<string, unknown> = {}) {
  const line = JSON.stringify({ level, msg, ...fields });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export const errorFields = (e: unknown) =>
  e instanceof Error ? { error: e.message, stack: e.stack } : { error: String(e) };

export const requestId = (req: Request) => req.headers.get('cf-ray') ?? crypto.randomUUID();
