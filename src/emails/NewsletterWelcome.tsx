import { Link, Text } from '@react-email/components';
import Layout, { s } from './_components/Layout';

export interface NewsletterWelcomeProps {
  brand: string;
  siteUrl: string;
  unsubscribeUrl: string;
  mailingAddress: string;
}

export const subject = (p: NewsletterWelcomeProps) => `You’re on the list · ${p.brand}`;

export default function NewsletterWelcome(p: NewsletterWelcomeProps) {
  return (
    <Layout
      brand={p.brand}
      preview="What to expect from us, and how to leave any time."
      footer={
        <>
          <Text style={s.muted}>
            You signed up at{' '}
            <Link href={p.siteUrl} style={s.link}>
              {p.siteUrl.replace(/^https?:\/\//, '')}
            </Link>
            .{' '}
            <Link href={p.unsubscribeUrl} style={s.link}>
              Unsubscribe
            </Link>{' '}
            with one click, any time.
          </Text>
          <Text style={s.muted}>{p.mailingAddress}</Text>
        </>
      }
    >
      <Text style={s.h1}>Welcome. Take a breath.</Text>
      <Text style={s.p}>
        TODO: copy. Thanks for joining. We write rarely, and only when there is something worth your
        attention.
      </Text>
      <Text style={s.p}>
        TODO: copy. Expect new event dates, an occasional practice to try, and news about the
        course.
      </Text>
    </Layout>
  );
}

NewsletterWelcome.PreviewProps = {
  brand: 'Expansive Soul',
  siteUrl: 'https://DOMAIN',
  unsubscribeUrl: 'https://DOMAIN/unsubscribe?token=preview',
  mailingAddress: 'TODO: mailing address',
} satisfies NewsletterWelcomeProps;
