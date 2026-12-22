import { Button, Text } from '@react-email/components';
import Layout, { s } from './_components/Layout';

/** The three account emails: one sentence, one button. */
const COPY = {
  confirm: {
    subject: 'Confirm your email',
    body: 'Confirm your email to finish creating your account.',
    button: 'Confirm email',
    note: 'If you didn’t create an account, please don’t press the button. You can ignore this email.',
  },
  reset: {
    subject: 'Reset your password',
    body: 'Choose a new password for your account.',
    button: 'Choose a new password',
    note: 'If you didn’t ask for this, you can ignore this email. Your password stays the same.',
  },
  exists: {
    subject: 'You already have an account',
    body: 'Someone, most likely you, tried to create an account with this email, but you already have one. Sign in as usual, or choose a new password if you don’t remember it.',
    button: 'Choose a new password',
    note: 'If this wasn’t you, you can ignore this email. Nothing has changed.',
  },
} as const;

export interface AuthLinkProps {
  kind: keyof typeof COPY;
  brand: string;
  url: string;
}

export const subject = (p: AuthLinkProps) => `${COPY[p.kind].subject} · ${p.brand}`;

export default function AuthLink(p: AuthLinkProps) {
  const c = COPY[p.kind];
  return (
    <Layout brand={p.brand} preview={c.body}>
      <Text style={s.h1}>{c.subject}</Text>
      <Text style={s.p}>{c.body}</Text>
      <Button href={p.url} style={s.button}>
        {c.button}
      </Button>
      <Text style={{ ...s.muted, marginTop: 24 }}>
        {p.kind !== 'exists' && 'The link works for one hour. '}
        {c.note}
      </Text>
    </Layout>
  );
}

AuthLink.PreviewProps = {
  kind: 'confirm',
  brand: 'Expansive Soul',
  url: 'https://DOMAIN/api/verify-email?token=preview',
} satisfies AuthLinkProps;
