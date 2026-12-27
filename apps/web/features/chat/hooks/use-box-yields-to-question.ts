import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';

/** How long an emptied message box stays before it makes room for the question again. */
export const WRITING_PAUSE_MS = 1000;

/**
 * An empty message box gives its place to a question. One that holds words, files
 * or a word still being composed stays below it, so nothing written is ever out of sight.
 */
export function useBoxYieldsToQuestion(asked: boolean, holdsDraft: boolean) {
  const [yielded, setYielded] = useState(false);
  const [composing, setComposing] = useState(false);
  const keptRef = useRef(false);
  const inUse = holdsDraft || composing;

  useLayoutEffect(() => {
    if (!asked || inUse) {
      keptRef.current = asked;
      setYielded(false);
      return undefined;
    }
    if (!keptRef.current) {
      setYielded(true);
      return undefined;
    }
    const timer = setTimeout(() => setYielded(true), WRITING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [asked, inUse]);

  const composition = useMemo(
    () => ({
      onCompositionStart: () => setComposing(true),
      onCompositionEnd: () => setComposing(false),
    }),
    [],
  );
  const takeBack = useCallback(() => setYielded(false), []);
  return { yielded: asked && yielded && !inUse, takeBack, composition };
}

/** A key that writes, pressed while the question itself holds the keyboard. */
export function writesOn(event: KeyboardEvent): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return false;
  return event.key.length === 1 && event.key !== ' ';
}
