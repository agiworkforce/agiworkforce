'use client';

import { useMemo, useState } from 'react';

export type AnswerKind = 'error' | 'notice';

export interface PlacedAnswer {
  /** The controls whose press it answers. */
  place: string;
  kind: AnswerKind;
  text: string;
}

/** The answer to the last press, shown at the controls it belongs to rather than atop the page. */
export function useActionAnswer() {
  const [answer, setAnswer] = useState<PlacedAnswer | null>(null);
  const actions = useMemo(
    () => ({
      say: (place: string, kind: AnswerKind, text: string) => setAnswer({ place, kind, text }),
      clear: () => setAnswer(null),
    }),
    [],
  );
  return { answer, ...actions };
}

/** Stays mounted while empty: a screen reader reads a notice only in a region it already knows. */
export function ActionAnswer({ answer, place }: { answer: PlacedAnswer | null; place: string }) {
  const here = answer?.place === place ? answer : null;
  const notice = here?.kind === 'notice' ? here.text : null;
  return (
    <>
      <p role="status" className={notice ? 'text-sm text-muted-foreground' : 'sr-only'}>
        {notice}
      </p>
      {here?.kind === 'error' ? (
        <p role="alert" className="text-sm text-danger">
          {here.text}
        </p>
      ) : null}
    </>
  );
}
