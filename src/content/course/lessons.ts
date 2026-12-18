// Course content (SPEC §8.1). Typed config: the server decides which blocks a user
// may receive (see src/server/course.ts). Lesson titles and outcomes are a first draft;
// the teaching inside each lesson (blocks marked TODO) comes from the teacher.

/** Seconds per phase. */
export interface PacerPattern {
  inhale: number;
  holdTop: number;
  exhale: number;
  holdBottom: number;
}

interface BlockBase {
  /** Stable: progress and responses are keyed on it. */
  id: string;
  /** Preview blocks render for everyone; the rest never leave the server for non-paid users. */
  preview?: boolean;
}

export type Block = BlockBase &
  (
    | { type: 'video'; title: string; bunnyVideoId: string }
    | { type: 'text'; body: string[]; quote?: string }
    | { type: 'breath'; title: string; pattern: PacerPattern; rounds: number }
    | { type: 'reflection'; prompt: string }
    | {
        type: 'check';
        questions: { q: string; options: { label: string; feedback: string }[] }[];
      }
    | { type: 'takeaway'; points: string[] }
  );

export interface Lesson {
  id: string;
  slug: string;
  title: string;
  /** One sentence for the "What you'll learn" card. */
  outcome: string;
  durationMin: number;
  /** Public by design: the honest preview of a locked lesson. */
  outline: string[];
  blocks: Block[];
}

/** Public instructor trailer for the /course hero. */
export const TRAILER_VIDEO_ID = 'TODO-bunny-trailer-id';

const box: PacerPattern = { inhale: 4, holdTop: 4, exhale: 4, holdBottom: 4 };
const longExhale: PacerPattern = { inhale: 4, holdTop: 0, exhale: 6, holdBottom: 2 };

export const LESSONS: Lesson[] = [
  {
    id: 'lesson-1',
    slug: 'arriving',
    title: 'Arriving in your breath',
    outcome: 'Notice how you breathe right now, without changing a thing.',
    durationMin: 12,
    outline: ['Welcome', 'Noticing your breath', 'A first slow round', 'Reflection'],
    blocks: [
      {
        id: 'l1-welcome',
        preview: true,
        type: 'video',
        title: 'Welcome',
        bunnyVideoId: 'TODO-bunny-l1-welcome',
      },
      {
        id: 'l1-intro',
        preview: true,
        type: 'text',
        body: [
          'TODO: copy. Before we change anything, we notice. Many people find that simply paying attention to the breath is already a small pause in the day.',
          'TODO: copy. Find a comfortable seat. There is nothing to get right here.',
        ],
        quote: 'TODO: copy. Notice first. Everything else can wait.',
      },
      {
        id: 'l1-notice',
        type: 'text',
        body: [
          'TODO: copy (members). Place a hand on your belly and one on your chest. Which one moves first?',
        ],
      },
      {
        id: 'l1-breath',
        type: 'breath',
        title: 'A first slow round',
        pattern: longExhale,
        rounds: 3,
      },
      {
        id: 'l1-reflect',
        type: 'reflection',
        prompt: 'TODO: copy. What did you notice in your body during that round?',
      },
      {
        id: 'l1-check',
        type: 'check',
        questions: [
          {
            q: 'TODO: copy. Where did you feel your breath most?',
            options: [
              {
                label: 'Belly',
                feedback: 'TODO: copy. Many people find belly breathing feels slower.',
              },
              { label: 'Chest', feedback: 'TODO: copy. That’s common, especially on busy days.' },
              { label: 'Not sure', feedback: 'TODO: copy. That’s fine. Noticing takes practice.' },
            ],
          },
        ],
      },
      {
        id: 'l1-takeaway',
        type: 'takeaway',
        points: [
          'TODO: copy. Noticing comes first.',
          'TODO: copy. A longer exhale can feel calming.',
        ],
      },
    ],
  },
  {
    id: 'lesson-2',
    slug: 'box-breathing',
    title: 'Finding a steady rhythm',
    outcome: 'Practice an even, four-part rhythm you can come back to anywhere.',
    durationMin: 15,
    outline: ['Why rhythm helps', 'Box breathing', 'Reflection', 'Quick check'],
    blocks: [
      {
        id: 'l2-video',
        type: 'video',
        title: 'Why rhythm helps',
        bunnyVideoId: 'TODO-bunny-l2',
      },
      {
        id: 'l2-text',
        type: 'text',
        body: ['TODO: copy (members). Four equal sides: in, hold, out, hold.'],
        quote: 'TODO: copy. Steady, not forced.',
      },
      { id: 'l2-breath', type: 'breath', title: 'Box breathing', pattern: box, rounds: 4 },
      {
        id: 'l2-reflect',
        type: 'reflection',
        prompt: 'TODO: copy. When in your day could a steady rhythm help?',
      },
      {
        id: 'l2-check',
        type: 'check',
        questions: [
          {
            q: 'TODO: copy. How did the holds feel?',
            options: [
              { label: 'Easy', feedback: 'TODO: copy. Lovely. Keep them gentle.' },
              {
                label: 'Long',
                feedback: 'TODO: copy. Shorten them any time. Comfort comes first.',
              },
            ],
          },
        ],
      },
      {
        id: 'l2-takeaway',
        type: 'takeaway',
        points: ['TODO: copy. Rhythm gives the mind something simple to follow.'],
      },
    ],
  },
  {
    id: 'lesson-3',
    slug: 'everyday-practice',
    title: 'Making it yours',
    outcome: 'Build a two-minute practice that fits into an ordinary day.',
    durationMin: 14,
    outline: ['Small and often', 'A two-minute practice', 'Your plan'],
    blocks: [
      {
        id: 'l3-video',
        type: 'video',
        title: 'Small and often',
        bunnyVideoId: 'TODO-bunny-l3',
      },
      {
        id: 'l3-breath',
        type: 'breath',
        title: 'A two-minute practice',
        pattern: longExhale,
        rounds: 10,
      },
      {
        id: 'l3-reflect',
        type: 'reflection',
        prompt: 'TODO: copy. When will you take your two minutes tomorrow?',
      },
      {
        id: 'l3-takeaway',
        type: 'takeaway',
        points: ['TODO: copy. Two minutes, most days, is plenty to begin.'],
      },
    ],
  },
];

export const lessonBySlug = (slug: string) => LESSONS.find((l) => l.slug === slug);
