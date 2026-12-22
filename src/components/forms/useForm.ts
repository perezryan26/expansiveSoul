import { useEffect, useRef, useState } from 'preact/hooks';
import type * as z from 'zod/mini';
import { attribution } from '../../lib/analytics';
import { fieldErrors } from '../../lib/schemas';
import { mountTurnstile, type TurnstileHandle } from './turnstile';

export type Status = 'idle' | 'submitting' | 'success';

const MESSAGES: Record<string, string> = {
  verification_failed: 'We couldn’t verify this browser. Please try again.',
  rate_limited: 'That’s a few too many tries for now. Please try again in an hour.',
  server_error: 'Something went wrong on our side. Please try again in a moment.',
  bad_credentials:
    'That email and password don’t match. If you haven’t set a password yet, choose “Forgot password?”.',
  unconfirmed: 'Please confirm your email first. We just sent you a new link.',
  link_expired: 'This link has expired or was already used. Please request a new one.',
  network: 'You seem to be offline. Please check your connection and try again.',
};

/** Animate a state change with the View Transitions API where available. */
function transition(update: () => void) {
  const doc = document as Document & { startViewTransition?: (cb: () => Promise<void>) => unknown };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!doc.startViewTransition || reduced) return update();
  // Preact renders on a microtask; a macrotask later the new DOM is in place.
  doc.startViewTransition(async () => {
    update();
    await new Promise((r) => setTimeout(r));
  });
}

/**
 * Shared public-form logic: client zod validation, Turnstile token, honeypot,
 * attribution, inline field errors, and the success morph.
 */
export function useForm<S extends z.ZodMiniType<Record<string, string>>>(opts: {
  endpoint: string;
  schema: S;
  siteKey: string;
}) {
  const [status, setStatus] = useState<Status>('idle');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  // Server-rendered markup must not submit natively before hydration.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const widget = useRef<HTMLDivElement>(null);
  const ts = useRef<TurnstileHandle | null>(null);

  useEffect(() => {
    if (!widget.current) return;
    ts.current = mountTurnstile(widget.current, opts.siteKey);
    return () => ts.current?.destroy();
  }, [opts.siteKey]);

  async function onSubmit(e: Event & { currentTarget: HTMLFormElement }) {
    e.preventDefault();
    if (status === 'submitting') return;
    const form = e.currentTarget;
    const values = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const { website, ...fields } = values;

    const parsed = opts.schema.safeParse(fields);
    if (!parsed.success) {
      const errs = fieldErrors(parsed.error);
      setErrors(errs);
      setFormError('');
      form.querySelector<HTMLElement>(`[name="${Object.keys(errs)[0]}"]`)?.focus();
      return;
    }

    setErrors({});
    setFormError('');
    setStatus('submitting');
    try {
      const turnstileToken = await ts.current?.token().catch(() => '');
      const res = await fetch(opts.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...parsed.data,
          website,
          turnstileToken,
          attribution: attribution(),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        errors?: Record<string, string>;
      };
      if (res.ok && body.ok) {
        transition(() => setStatus('success'));
        return;
      }
      ts.current?.reset();
      setStatus('idle');
      if (body.errors) setErrors(body.errors);
      else setFormError(MESSAGES[body.error ?? ''] ?? MESSAGES.server_error);
    } catch {
      ts.current?.reset();
      setStatus('idle');
      setFormError(MESSAGES.network);
    }
  }

  /** Clear a field's error as soon as the visitor edits it. */
  const clear = (name: string) => {
    if (!errors[name]) return;
    setErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== name)));
  };

  return { status, errors, formError, onSubmit, clear, widget, ready };
}
