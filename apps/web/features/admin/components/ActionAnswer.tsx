'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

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

/**
 * Stays mounted while empty: a screen reader reads a notice only in a region it already knows.
 * A button at the edge of the window has its answer outside it, so the answer comes into view.
 */
export function ActionAnswer({ answer, place }: { answer: PlacedAnswer | null; place: string }) {
  const here = answer?.place === place ? answer : null;
  const notice = here?.kind === 'notice' ? here.text : null;
  const shown = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (here) shown.current?.scrollIntoView?.({ block: 'nearest' });
  }, [here]);
  return (
    <>
      <p
        ref={notice ? shown : undefined}
        role="status"
        className={notice ? 'scroll-my-4 text-sm text-muted-foreground' : 'sr-only'}
      >
        {notice}
      </p>
      {here?.kind === 'error' ? (
        <p ref={shown} role="alert" className="scroll-my-4 text-sm text-danger">
          {here.text}
        </p>
      ) : null}
    </>
  );
}
