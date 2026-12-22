// Client analytics (SPEC §10): random session id in sessionStorage, sendBeacon.
import type { AnalyticsEventType, Attribution } from './schemas';

const SID = 'es.sid';
const ATTR = 'es.attr';
let memorySid = '';

function store(key: string, value?: string) {
  try {
    if (value === undefined) return sessionStorage.getItem(key);
    sessionStorage.setItem(key, value);
  } catch {
    /* storage blocked: fall back to memory for this page */
  }
  return null;
}

export function sessionId() {
  let id = store(SID) ?? memorySid;
  if (!id) {
    // randomUUID needs HTTPS and Safari 15.4+; analytics must never break the page without it.
    id =
      crypto.randomUUID?.() ??
      Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(36)).join('-');
    memorySid = id;
    store(SID, id);
  }
  return id;
}

/** First-touch UTM + external referrer for this session (origin + path, no query). */
export function attribution(): Attribution {
  const saved = store(ATTR);
  if (saved) return { ...JSON.parse(saved), sessionId: sessionId() };
  const q = new URLSearchParams(location.search);
  const a: Attribution = {};
  for (const [param, key] of [
    ['utm_source', 'utmSource'],
    ['utm_medium', 'utmMedium'],
    ['utm_campaign', 'utmCampaign'],
  ] as const) {
    const v = q.get(param);
    if (v) a[key] = v.slice(0, 100);
  }
  try {
    const ref = document.referrer && new URL(document.referrer);
    if (ref && ref.origin !== location.origin)
      a.referrer = (ref.origin + ref.pathname).slice(0, 500);
  } catch {
    /* malformed referrer */
  }
  store(ATTR, JSON.stringify(a));
  return { ...a, sessionId: sessionId() };
}

export function track(type: AnalyticsEventType, meta?: Record<string, string | number | boolean>) {
  const body = JSON.stringify({ ...attribution(), type, path: location.pathname, meta });
  const blob = new Blob([body], { type: 'application/json' });
  if (!navigator.sendBeacon?.('/api/event', blob)) {
    fetch('/api/event', {
      method: 'POST',
      body,
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
    }).catch(() => {});
  }
}
