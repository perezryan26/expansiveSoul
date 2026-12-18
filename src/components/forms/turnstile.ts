// Cloudflare Turnstile, explicit render, loaded lazily by the first form that needs it.
// `interaction-only`: invisible unless Cloudflare actually needs the visitor to act.

interface TurnstileApi {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let loading: Promise<TurnstileApi> | null = null;

function load(): Promise<TurnstileApi> {
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile'));
    s.onerror = () => {
      loading = null;
      reject(new Error('turnstile'));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export interface TurnstileHandle {
  /** Resolves with a fresh token (waits for the widget if needed). */
  token(): Promise<string>;
  /** Tokens are single-use: call after every submit attempt. */
  reset(): void;
  destroy(): void;
}

export function mountTurnstile(el: HTMLElement, siteKey: string): TurnstileHandle {
  let current = '';
  let waiters: ((t: string) => void)[] = [];
  let id: string | null = null;
  let destroyed = false;

  const set = (t: string) => {
    current = t;
    if (t) {
      waiters.forEach((w) => w(t));
      waiters = [];
    }
  };

  load()
    .then((ts) => {
      if (destroyed) return;
      id = ts.render(el, {
        sitekey: siteKey,
        appearance: 'interaction-only',
        theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
        size: 'flexible',
        'refresh-expired': 'auto',
        callback: set,
        'expired-callback': () => set(''),
        'error-callback': () => set(''),
      });
    })
    .catch(() => {
      /* offline or blocked: submit will fail verification with a clear message */
    });

  return {
    token: () =>
      current
        ? Promise.resolve(current)
        : new Promise((resolve, reject) => {
            waiters.push(resolve);
            setTimeout(() => reject(new Error('turnstile_timeout')), 15_000);
          }),
    reset() {
      current = '';
      if (id && window.turnstile) window.turnstile.reset(id);
    },
    destroy() {
      destroyed = true;
      if (id && window.turnstile) window.turnstile.remove(id);
    },
  };
}
