// Wall-clock time in an IANA zone <-> epoch ms (admin event editor; SPEC §10 stores UTC + zone).

function offsetMs(utc: number, tz: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(utc)
      .map((p) => [p.type, Number(p.value)]),
  ) as Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', number>;
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return asUtc - Math.floor(utc / 1000) * 1000;
}

/** `2026-03-08T09:30` as wall time in `tz` → epoch ms. */
export function zonedToUtc(local: string, tz: string) {
  const [d = '', t = '00:00'] = local.split('T');
  const [y = 0, mo = 1, day = 1] = d.split('-').map(Number);
  const [h = 0, mi = 0] = t.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, day, h, mi);
  // Two passes settle DST edges (the offset at the guess vs at the answer).
  let utc = guess - offsetMs(guess, tz);
  utc = guess - offsetMs(utc, tz);
  return utc;
}

/** Epoch ms → `YYYY-MM-DDTHH:mm` wall time in `tz` (for datetime-local inputs). */
export function utcToZoned(ms: number, tz: string) {
  const local = new Date(ms + offsetMs(ms, tz));
  return local.toISOString().slice(0, 16);
}
