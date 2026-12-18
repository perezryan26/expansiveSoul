/** @jsxImportSource preact */
import { newsletterSchema } from '../../lib/schemas';
import Honeypot from './Honeypot';
import { useForm } from './useForm';

export default function NewsletterForm({ siteKey }: { siteKey: string }) {
  const { status, errors, formError, onSubmit, clear, widget, ready } = useForm({
    endpoint: '/api/newsletter',
    schema: newsletterSchema,
    siteKey,
  });

  if (status === 'success') {
    return (
      <div class="newsletter-done" role="status" style={{ viewTransitionName: 'newsletter' }}>
        <p class="h3">You’re in the loop.</p>
        <p class="muted">
          TODO: copy. We’ll write when there are new dates. Check your inbox for a welcome note.
        </p>
      </div>
    );
  }

  return (
    <form
      class="newsletter"
      method="post"
      noValidate
      onSubmit={onSubmit}
      style={{ viewTransitionName: 'newsletter' }}
    >
      <label for="nl-email" class="newsletter-label">
        Stay in the loop
      </label>
      <p id="nl-hint" class="caption">
        New dates and the occasional practice. No noise; leave any time.
      </p>
      <div class="newsletter-row">
        <input
          id="nl-email"
          name="email"
          type="email"
          inputmode="email"
          autocomplete="email"
          placeholder="you@example.com"
          class="input"
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? 'nl-hint nl-err' : 'nl-hint'}
          onInput={() => clear('email')}
          required
        />
        <button class="btn btn-primary" type="submit" disabled={!ready || status === 'submitting'}>
          {status === 'submitting' ? 'Joining…' : 'Stay in the loop'}
        </button>
      </div>
      {(errors.email || formError) && (
        <p id="nl-err" class="field-error" role="alert">
          {errors.email ?? formError}
        </p>
      )}
      <Honeypot />
      <div ref={widget} class="turnstile" />
    </form>
  );
}
