import type { Db } from '../db';
import CourseWelcome, { subject } from '../emails/CourseWelcome';
import { LESSONS } from '../content/course/lessons';
import { BRAND_NAME, SITE_URL } from '../lib/site';
import { sendEmail } from './email';

/** Course welcome (SPEC §11). Never throws; logged in email_log. */
export async function courseWelcome(db: Db, to: string, userId: string) {
  const props = {
    brand: BRAND_NAME,
    lessonUrl: `${SITE_URL}/course/${LESSONS[0]?.slug ?? ''}`,
    healthUrl: `${SITE_URL}/legal/health`,
  };
  await sendEmail(db, {
    type: 'course_welcome',
    to,
    subject: subject(props),
    element: CourseWelcome(props),
    relatedId: userId,
  });
}
