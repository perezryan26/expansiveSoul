/** @jsxImportSource preact */
import { useState } from 'preact/hooks';
import { saveResponse } from '../../lib/course';

interface Question {
  q: string;
  options: { label: string; feedback: string }[];
}

/** 1–3 questions with instant, kind feedback. Not graded; answers are saved. */
export default function Check({
  blockId,
  questions,
  initial,
}: {
  blockId: string;
  questions: Question[];
  initial: (number | null)[];
}) {
  const [answers, setAnswers] = useState(() => questions.map((_, i) => initial[i] ?? null));
  const choose = (qi: number, oi: number) => {
    const next = answers.map((a, i) => (i === qi ? oi : a));
    setAnswers(next);
    saveResponse(blockId, { answers: next }, () => {});
  };
  return (
    <div class="check stack" style="--stack: var(--s-6)">
      {questions.map((q, qi) => {
        const a = answers[qi];
        return (
          <fieldset class="check-q stack" style="--stack: var(--s-3)" key={qi}>
            <legend class="h3">{q.q}</legend>
            <div class="check-options">
              {q.options.map((o, oi) => (
                <label class="check-option" key={oi}>
                  <input
                    type="radio"
                    name={`${blockId}-${qi}`}
                    checked={a === oi}
                    onChange={() => choose(qi, oi)}
                  />
                  {o.label}
                </label>
              ))}
            </div>
            <p class="check-feedback" role="status">
              {a === null || a === undefined ? '' : q.options[a]?.feedback}
            </p>
          </fieldset>
        );
      })}
    </div>
  );
}
