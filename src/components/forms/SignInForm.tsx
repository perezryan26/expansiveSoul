/** @jsxImportSource preact */
import { useEffect, useState } from 'preact/hooks';
import { safeNext, signInSchema } from '../../lib/schemas';
import Field from './Field';
import Honeypot from './Honeypot';
import { useForm } from './useForm';

/** Magic link (through the public form pipeline) or Google, both landing on `?next=`. */
export default function SignInForm({ siteKey }: { siteKey: string }) {
  const { status, errors, formError, onSubmit, clear, widget, ready } = useForm({
    endpoint: '/api/signin',
    schema: signInSchema,
    siteKey,
  });
  const [next, setNext] = useState('/account');
  const [linkError, setLinkError] = useState(false);
  const [google, setGoogle] = useState<'idle' | 'busy' | 'failed'>('idle');

  // Static page: read the query on the client.
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    setNext(safeNext(q.get('next')));
    setLinkError(q.has('error'));
  }, []);

  async function withGoogle() {
    setGoogle('busy');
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
      setGoogle('failed');
    }
  }

  if (status === 'success') {
    return (
      <div class="signin-done" role="status" tabindex={-1} style={{ viewTransitionName: 'signin' }}>
        <p class="h3">Check your inbox.</p>
        <p class="muted">
          We sent you a sign-in link. It works once, for 5 minutes. You can close this tab.
        </p>
      </div>
    );
  }

  return (
    <div class="stack signin" style={{ '--stack': 'var(--s-6)', viewTransitionName: 'signin' }}>
      {linkError && (
        <p class="field-error" role="alert">
          That link has expired or was already used. Request a new one below.
        </p>
      )}
      <button
        type="button"
        class="btn btn-secondary btn-lg"
        onClick={withGoogle}
        disabled={!ready || google === 'busy'}
      >
        {google === 'busy' ? 'Opening Google…' : 'Continue with Google'}
      </button>
      {google === 'failed' && (
        <p class="field-error" role="alert">
          Google sign-in isn’t available right now. Try the email link instead.
        </p>
      )}
      <p class="divider caption">or</p>
      <form class="stack" method="post" noValidate onSubmit={onSubmit}>
        <Field
          name="email"
          label="Email"
          type="email"
          inputmode="email"
          autocomplete="email"
          maxlength={200}
          error={errors.email}
          onEdit={clear}
        />
        <input type="hidden" name="next" value={next} />
        <Honeypot />
        <div ref={widget} class="turnstile" />
        {formError && (
          <p class="field-error" role="alert">
            {formError}
          </p>
        )}
        <button
          class="btn btn-primary btn-lg"
          type="submit"
          disabled={!ready || status === 'submitting'}
        >
          {status === 'submitting' ? 'Sending…' : 'Email me a sign-in link'}
        </button>
        <p class="caption">No password. New here? The same link creates your account.</p>
      </form>
    </div>
  );
}
