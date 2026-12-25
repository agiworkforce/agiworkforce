import { useCallback, useEffect, useState, type RefObject } from 'react';

const SHOWN_MS = { copied: 1600, refused: 8000 };

export const REFUSED_COPY = 'Selected, copy it now';

/**
 * Copies a text and says how it went. Where the browser refuses, the text is selected instead, so
 * one key press still copies it.
 */
export function useCopy(source: RefObject<HTMLElement | null>) {
  const [state, setState] = useState<'idle' | 'copied' | 'refused'>('idle');

  useEffect(() => {
    if (state === 'idle') return;
    const timer = window.setTimeout(() => setState('idle'), SHOWN_MS[state]);
    return () => window.clearTimeout(timer);
  }, [state]);

  const copy = useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        setState('copied');
      } catch {
        const element = source.current;
        if (element instanceof HTMLTextAreaElement) element.select();
        else if (element) window.getSelection()?.selectAllChildren(element);
        setState('refused');
      }
    },
    [source],
  );

  return { state, copy };
}
