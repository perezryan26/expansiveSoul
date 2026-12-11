import { Button, Text } from '@react-email/components';
import Layout, { s } from './_components/Layout';

export interface MagicLinkProps {
  brand: string;
  url: string;
  minutes: number;
}

export const subject = (p: MagicLinkProps) => `Your sign-in link · ${p.brand}`;

export default function MagicLink(p: MagicLinkProps) {
  return (
    <Layout
      brand={p.brand}
      preview={`Sign in with one tap. The link works for ${p.minutes} minutes.`}
    >
      <Text style={s.h1}>Sign in</Text>
      <Text style={s.p}>Tap the button to sign in. No password needed.</Text>
      <Button href={p.url} style={s.button}>
        Sign in to {p.brand}
      </Button>
      <Text style={{ ...s.muted, marginTop: 24 }}>
        The link works once, for {p.minutes} minutes. If you didn’t ask for it, you can ignore this
        email.
      </Text>
    </Layout>
  );
}

MagicLink.PreviewProps = {
  brand: 'Expansive Soul',
  url: 'https://DOMAIN/api/auth/magic-link/verify?token=preview',
  minutes: 5,
} satisfies MagicLinkProps;
