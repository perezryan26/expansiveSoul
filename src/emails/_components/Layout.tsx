import { Body, Container, Head, Hr, Html, Preview, Section, Text } from '@react-email/components';
import type { CSSProperties, ReactNode } from 'react';

// Light theme, system font stack, one accent (SPEC §11).
export const ACCENT = '#2450B8';
const font =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, system-ui, Helvetica, Arial, sans-serif";

export const s = {
  h1: {
    fontSize: 26,
    lineHeight: '32px',
    fontWeight: 600,
    letterSpacing: '-0.02em',
    color: '#0F1B2D',
    margin: '0 0 16px',
  },
  p: { fontSize: 16, lineHeight: '25px', color: '#0F1B2D', margin: '0 0 16px' },
  muted: { fontSize: 13, lineHeight: '20px', color: '#4A5872', margin: '0 0 8px' },
  link: { color: ACCENT, textDecoration: 'underline' },
  button: {
    display: 'inline-block',
    backgroundColor: ACCENT,
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: 500,
    padding: '12px 24px',
    borderRadius: 999,
    textDecoration: 'none',
  },
  quote: {
    fontSize: 15,
    lineHeight: '24px',
    color: '#0F1B2D',
    backgroundColor: '#F7F9FC',
    borderRadius: 12,
    padding: '16px 20px',
    margin: '0 0 16px',
    whiteSpace: 'pre-wrap',
  },
} satisfies Record<string, CSSProperties>;

interface Props {
  brand: string;
  preview: string;
  children: ReactNode;
  /** Extra footer lines (unsubscribe, mailing address). */
  footer?: ReactNode;
}

export default function Layout({ brand, preview, children, footer }: Props) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: '#F7F9FC', fontFamily: font, margin: 0, padding: '32px 0' }}>
        <Container style={{ maxWidth: 560, margin: '0 auto', padding: '0 20px' }}>
          <Text style={{ ...s.p, fontWeight: 600, letterSpacing: '-0.01em', margin: '0 0 24px' }}>
            {brand}
          </Text>
          <Section
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: 22,
              padding: '32px 28px',
              border: '1px solid #E6EAF0',
            }}
          >
            {children}
          </Section>
          <Hr style={{ borderColor: 'transparent', margin: '16px 0' }} />
          {footer}
        </Container>
      </Body>
    </Html>
  );
}
