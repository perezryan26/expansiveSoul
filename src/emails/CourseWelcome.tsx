import { Button, Link, Text } from '@react-email/components';
import Layout, { s } from './_components/Layout';

export interface CourseWelcomeProps {
  brand: string;
  lessonUrl: string;
  healthUrl: string;
}

export const subject = (p: CourseWelcomeProps) => `Welcome to the course · ${p.brand}`;

/** Sent once when the webhook (or the return to /course) grants the course (SPEC §11). */
export default function CourseWelcome(p: CourseWelcomeProps) {
  return (
    <Layout brand={p.brand} preview="Your course is ready whenever you are.">
      <Text style={s.h1}>You’re in. Take your time.</Text>
      <Text style={s.p}>
        TODO: copy. The course is three short lessons. Start with the first; after that, go in any
        order and come back as often as you like.
      </Text>
      <Button href={p.lessonUrl} style={s.button}>
        Start lesson 1
      </Button>
      <Text style={s.p}>
        TODO: copy. Your membership also includes 10% off in the shop, always. Sign in and the
        member price appears on its own.
      </Text>
      <Text style={s.muted}>
        Breath exercises are gentle and optional. Stop if you feel dizzy or unwell, and check with
        your doctor first if you have a health condition.{' '}
        <Link href={p.healthUrl} style={s.link}>
          Read the health note
        </Link>
        .
      </Text>
    </Layout>
  );
}

CourseWelcome.PreviewProps = {
  brand: 'Expansive Soul',
  lessonUrl: 'https://DOMAIN/course/arriving',
  healthUrl: 'https://DOMAIN/legal/health',
} satisfies CourseWelcomeProps;
