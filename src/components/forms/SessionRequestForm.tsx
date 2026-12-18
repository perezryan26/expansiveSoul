/** @jsxImportSource preact */
import { useEffect, useRef } from 'preact/hooks';
import { track } from '../../lib/analytics';
import { sessionRequestSchema } from '../../lib/schemas';
import Field from './Field';
import Honeypot from './Honeypot';
import { useForm } from './useForm';

export default function SessionRequestForm({
  siteKey,
  replyWindowDays,
}: {
  siteKey: string;
  replyWindowDays: number;
}) {
  const { status, errors, formError, onSubmit, clear, widget, ready } = useForm({
    endpoint: '/api/session-request',
    schema: sessionRequestSchema,
    siteKey,
  });
  const started = useRef(false);
  const done = useRef<HTMLDivElement>(null);

  // The thank-you is much shorter than the form: bring it into view and focus it.
  useEffect(() => {
    if (status !== 'success' || !done.current) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    done.current.focus({ preventScroll: true });
    done.current.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
  }, [status]);
  const onStart = () => {
    if (started.current) return;
    started.current = true;
    track('session_form_start');
  };

  if (status === 'success') {
    const days = replyWindowDays === 1 ? 'a day' : `${replyWindowDays} days`;
    return (
      <div
        ref={done}
        class="card session-done"
        role="status"
        tabindex={-1}
        style={{ viewTransitionName: 'session-form' }}
      >
        <p class="h3">
          Thank you. <span class="serif">Breathe easy.</span>
        </p>
        <p class="muted">
          TODO: copy. Your request is with us, and we’ll reply within {days}. A copy is on its way
          to your inbox.
        </p>
      </div>
    );
  }

  return (
    <form
      class="card session-form"
      method="post"
      noValidate
      onSubmit={onSubmit}
      onFocus={onStart}
      style={{ viewTransitionName: 'session-form' }}
    >
      <div class="session-grid">
        <Field
          name="name"
          label="Name"
          autocomplete="name"
          maxlength={100}
          error={errors.name}
          onEdit={clear}
          required
        />
        <Field
          name="email"
          label="Email"
          type="email"
          inputmode="email"
          autocomplete="email"
          maxlength={200}
          error={errors.email}
          onEdit={clear}
          required
        />
        <Field
          name="phone"
          label="Phone"
          type="tel"
          inputmode="tel"
          autocomplete="tel"
          maxlength={30}
          error={errors.phone}
          onEdit={clear}
          required
        />
        <div class="span">
          <Field
            name="message"
            label="What would you like to explore?"
            multiline
            rows={5}
            maxlength={2000}
            error={errors.message}
            onEdit={clear}
            required
          />
        </div>
      </div>
      <Honeypot />
      <div ref={widget} class="turnstile" />
      {formError && (
        <p class="field-error" role="alert">
          {formError}
        </p>
      )}
      <div class="session-actions">
        <button
          class="btn btn-primary btn-lg"
          type="submit"
          disabled={!ready || status === 'submitting'}
        >
          {status === 'submitting' ? 'Sending…' : 'Request a session'}
        </button>
        <p class="caption">We reply personally, usually within {replyWindowDays} days.</p>
      </div>
    </form>
  );
}
