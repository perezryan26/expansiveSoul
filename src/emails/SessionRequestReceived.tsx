import { Text } from '@react-email/components';
import Layout, { s } from './_components/Layout';

export interface SessionRequestReceivedProps {
  brand: string;
  name: string;
  message: string;
  replyWindowDays: number;
}

export const subject = (p: SessionRequestReceivedProps) => `We received your request · ${p.brand}`;

export default function SessionRequestReceived(p: SessionRequestReceivedProps) {
  const days = p.replyWindowDays === 1 ? '1 day' : `${p.replyWindowDays} days`;
  return (
    <Layout brand={p.brand} preview={`Thank you, ${p.name}. We’ll reply within ${days}.`}>
      <Text style={s.h1}>Thank you, {p.name}.</Text>
      <Text style={s.p}>
        TODO: copy. We’ve received your request for a private session and will reply within {days}.
      </Text>
      <Text style={s.muted}>Your message</Text>
      <Text style={s.quote}>{p.message}</Text>
      <Text style={s.p}>Until then, be gentle with yourself.</Text>
    </Layout>
  );
}

SessionRequestReceived.PreviewProps = {
  brand: 'Expansive Soul',
  name: 'Avery',
  message:
    'I’ve been curious about breathwork for stress. Is a private session a good place to start?',
  replyWindowDays: 3,
} satisfies SessionRequestReceivedProps;
