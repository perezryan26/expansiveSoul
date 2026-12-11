// Client: lesson autosave (SPEC §8.3). Debounced; pending writes flush on pagehide.
// Shared by the lesson page script and the block islands (one module instance per page).
import type { ProgressInput } from './schemas';

type Status = 'saving' | 'saved' | 'error';
const DEBOUNCE_MS = 1200;

const timers = new Map<string, ReturnType<typeof setTimeout>>();
const pending = new Map<string, () => Promise<void>>();

function post(url: string, body: unknown, keepalive = false) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    credentials: 'same-origin',
    keepalive,
  }).then((r) => {
    if (!r.ok) throw new Error(String(r.status));
  });
}

function debounced(key: string, url: string, body: () => unknown, onStatus?: (s: Status) => void) {
  clearTimeout(timers.get(key));
  const run = (keepalive = false) => {
    pending.delete(key);
    onStatus?.('saving');
    return post(url, body(), keepalive).then(
      () => onStatus?.('saved'),
      () => onStatus?.('error'),
    );
  };
  pending.set(key, () => run(true));
  timers.set(
    key,
    setTimeout(() => void run(), DEBOUNCE_MS),
  );
}

addEventListener('pagehide', () => {
  for (const [key, flush] of pending) {
    clearTimeout(timers.get(key));
    void flush();
  }
});

let progress: ProgressInput | null = null;

/** Merge into this lesson's progress and save soon (or now, for completion). */
export function saveProgress(lessonId: string, patch: Omit<ProgressInput, 'lessonId'>) {
  progress = { ...(progress?.lessonId === lessonId ? progress : {}), ...patch, lessonId };
  debounced('progress', '/api/course/progress', () => progress);
  if (patch.completed) {
    clearTimeout(timers.get('progress'));
    void pending.get('progress')?.();
  }
}

export function saveResponse(blockId: string, response: unknown, onStatus: (s: Status) => void) {
  debounced(`response:${blockId}`, '/api/course/response', () => ({ blockId, response }), onStatus);
}

// Health acknowledgement: asked once per user, before the first breath exercise.
let acked = false;
/** Islands pass the server's answer; once true it stays true for the page. */
export const setHealthAcked = (v: boolean) => (acked ||= v);
export const healthAcked = () => acked;
export const ackHealth = () =>
  post('/api/course/health-ack', {}).then(() => {
    acked = true;
  });
