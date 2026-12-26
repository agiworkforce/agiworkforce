import { useCallback, useLayoutEffect, useRef, useState } from 'react';

/** How long a person must stop writing before the message box makes room for a question. */
export const WRITING_PAUSE_MS = 1000;

/**
 * The message box gives its place to a question, except under the hands of a
 * person who is writing: it then stays below the question until they pause.
 */
export function useBoxYieldsToQuestion(
  asked: boolean,
  message: string,
): { yielded: boolean; takeBack: () => void } {
  const [yielded, setYielded] = useState(false);
  const lastMessageRef = useRef(message);
  const lastEditAtRef = useRef(0);

  useLayoutEffect(() => {
    if (lastMessageRef.current !== message) {
      lastMessageRef.current = message;
      lastEditAtRef.current = Date.now();
    }
    if (!asked) {
      setYielded(false);
      return undefined;
    }
    const wait = message.trim() ? lastEditAtRef.current + WRITING_PAUSE_MS - Date.now() : 0;
    if (wait <= 0) {
      setYielded(true);
      return undefined;
    }
    const timer = setTimeout(() => setYielded(true), wait);
    return () => clearTimeout(timer);
  }, [asked, message]);

  const takeBack = useCallback(() => setYielded(false), []);
  return { yielded: asked && yielded, takeBack };
}

/** A key that writes, pressed while the question itself holds the keyboard. */
export function writesOn(event: KeyboardEvent, draft: string): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return false;
  if (event.key.length !== 1) return false;
  return event.key !== ' ' || draft.trim() !== '';
}
