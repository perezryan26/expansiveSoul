/** @jsxImportSource preact */
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
  forgotPasswordSchema,
  PASSWORD_MIN,
  resetPasswordSchema,
  safeNext,
  signInSchema,
  signUpSchema,
} from '../../lib/schemas';
import Field from './Field';
import Honeypot from './Honeypot';
import { useForm } from './useForm';

type Form = ReturnType<typeof useForm>;
type Props = { siteKey: string };

const LINK_ERRORS: Record<string, string> = {
  link_expired: 'That link has expired. Sign in below and we’ll email you a new one.',
  account_not_linked:
    'That email has an account that was never confirmed. Choose “Forgot password?” to confirm it, then Google will work too.',
};

/** Static pages: `?next=` and `?error=` are read on the client. */
function useQuery() {
  const [query, setQuery] = useState({ next: '/account', error: '' });
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    setQuery({ next: safeNext(q.get('next')), error: q.get('error') ?? '' });
  }, []);
  return query;
}

/** Keep the destination when moving between sign-in and sign-up. */
const withNext = (path: string, next: string) =>
  next === '/account' ? path : `${path}?next=${encodeURIComponent(next)}`;

function Email({ form }: { form: Form }) {
  return (
    <Field
      name="email"
      label="Email"
      type="email"
      inputmode="email"
      autocomplete="email"
      maxlength={200}
      error={form.errors.email}
      onEdit={form.clear}
    />
  );
}

function Password({
  form,
  ...rest
}: {
  form: Form;
  label: string;
  autocomplete: 'current-password' | 'new-password';
}) {
  const [shown, setShown] = useState(false);
  return (
    <div class="password">
      <Field
        name="password"
        {...(shown ? { type: 'text' as const } : { type: 'password' as const })}
        autocapitalize="none"
        spellcheck={false}
        error={form.errors.password}
        onEdit={form.clear}
        {...rest}
      />
      <button
        type="button"
        class="password-toggle link caption"
        aria-pressed={shown}
        aria-label="Show password"
        onClick={() => setShown(!shown)}
      >
        {shown ? 'Hide' : 'Show'}
      </button>
    </div>
  );
}

/** Honeypot, Turnstile, the form-level error and the button: the end of every form here. */
function Submit({ form, label, busy }: { form: Form; label: string; busy: string }) {
  const working = form.status !== 'idle';
  return (
    <>
      <Honeypot />
      <div ref={form.widget} class="turnstile" />
      {form.formError && (
        <p class="field-error" role="alert">
          {form.formError}
        </p>
      )}
      <button class="btn btn-primary btn-lg" type="submit" disabled={!form.ready || working}>
        {working ? busy : label}
      </button>
    </>
  );
}

function Done({ title, children }: { title: string; children: ComponentChildren }) {
  return (
    <div class="stack auth-done" role="status" style={{ '--stack': 'var(--s-3)' }}>
      <p class="h3">{title}</p>
      <p class="muted">{children}</p>
    </div>
  );
}

function Google({ next, ready }: { next: string; ready: boolean }) {
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  async function go() {
    setState('busy');
    try {
      const res = await fetch('/api/auth/sign-in/social', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'google',
          callbackURL: next,
          errorCallbackURL: '/signin',
        }),
      });
      const { url } = (await res.json()) as { url?: string };
      if (!url) throw new Error();
      location.href = url;
    } catch {
      setState('failed');
    }
  }
  return (
    <>
      <button
        type="button"
        class="btn btn-secondary btn-lg"
        onClick={go}
        disabled={!ready || state === 'busy'}
      >
        {state === 'busy' ? 'Opening Google…' : 'Continue with Google'}
      </button>
      {state === 'failed' && (
        <p class="field-error" role="alert">
          Google sign-in isn’t available right now. Please use your email instead.
        </p>
      )}
      <p class="divider caption">or</p>
    </>
  );
}

export function SignIn({ siteKey }: Props) {
  const { next, error } = useQuery();
  const form = useForm({ endpoint: '/api/signin', schema: signInSchema, siteKey });
  useEffect(() => {
    if (form.status === 'success') location.assign(next);
  }, [form.status]);

  return (
    <div class="stack" style={{ '--stack': 'var(--s-6)' }}>
      {error && (
        <p class="field-error" role="alert">
          {LINK_ERRORS[error] ?? 'That didn’t work. Please try signing in again.'}
        </p>
      )}
      <Google next={next} ready={form.ready} />
      <form class="stack" method="post" noValidate onSubmit={form.onSubmit}>
        <Email form={form} />
        <Password form={form} label="Password" autocomplete="current-password" />
        <a class="link caption auth-link" href="/forgot-password">
          Forgot password?
        </a>
        <input type="hidden" name="next" value={next} />
        <Submit form={form} label="Sign in" busy="Signing in…" />
      </form>
      <p class="caption auth-switch">
        New here?{' '}
        <a class="link auth-link" href={withNext('/signup', next)}>
          Create an account
        </a>
      </p>
    </div>
  );
}

export function SignUp({ siteKey }: Props) {
  const { next } = useQuery();
  const form = useForm({ endpoint: '/api/signup', schema: signUpSchema, siteKey });
  if (form.status === 'success')
    return (
      <Done title="Check your inbox.">
        We sent you an email to finish creating your account. The link works for one hour.
      </Done>
    );
  return (
    <div class="stack" style={{ '--stack': 'var(--s-6)' }}>
      <Google next={next} ready={form.ready} />
      <form class="stack" method="post" noValidate onSubmit={form.onSubmit}>
        <Email form={form} />
        <Password
          form={form}
          label={`Password (at least ${PASSWORD_MIN} characters)`}
          autocomplete="new-password"
        />
        <input type="hidden" name="next" value={next} />
        <Submit form={form} label="Create account" busy="Creating…" />
      </form>
      <p class="caption auth-switch">
        Already have an account?{' '}
        <a class="link auth-link" href={withNext('/signin', next)}>
          Sign in
        </a>
      </p>
    </div>
  );
}

export function ForgotPassword({ siteKey }: Props) {
  const form = useForm({ endpoint: '/api/forgot-password', schema: forgotPasswordSchema, siteKey });
  if (form.status === 'success')
    return (
      <Done title="Check your inbox.">
        If that email has an account, a link to choose a new password is on its way. It works for
        one hour.
      </Done>
    );
  return (
    <form class="stack" method="post" noValidate onSubmit={form.onSubmit}>
      <Email form={form} />
      <Submit form={form} label="Email me a reset link" busy="Sending…" />
      <p class="caption auth-switch">
        <a class="link auth-link" href="/signin">
          Back to sign in
        </a>
      </p>
    </form>
  );
}

export function ResetPassword({ siteKey }: Props) {
  const [token, setToken] = useState<string>();
  const form = useForm({ endpoint: '/api/reset-password', schema: resetPasswordSchema, siteKey });
  // The token comes in the fragment; take it out of the address bar and history.
  useEffect(() => {
    setToken(location.hash.slice(1));
    history.replaceState(null, '', location.pathname);
  }, []);

  if (form.status === 'success')
    return (
      <Done title="Your password is changed.">
        <a class="link" href="/signin">
          Sign in with your new password
        </a>
      </Done>
    );
  if (token === '')
    return (
      <p class="muted">
        This link is incomplete or was already opened.{' '}
        <a class="link" href="/forgot-password">
          Request a new one
        </a>
      </p>
    );
  return (
    <form class="stack" method="post" noValidate onSubmit={form.onSubmit}>
      <Password
        form={form}
        label={`New password (at least ${PASSWORD_MIN} characters)`}
        autocomplete="new-password"
      />
      <input type="hidden" name="token" value={token ?? ''} />
      <Submit form={form} label="Save password" busy="Saving…" />
      <p class="caption auth-switch">
        <a class="link auth-link" href="/forgot-password">
          Request a new link
        </a>
      </p>
    </form>
  );
}
