'use client';

import { useEffect, type RefObject } from 'react';

/** The card must be at least this much on screen... */
export const IMPRESSION_MIN_VISIBLE_RATIO = 0.5;
/** ...for this long without a break. */
export const IMPRESSION_MIN_VISIBLE_MS = 1_000;

/**
 * Calls `onImpression` once the element has stayed at least half visible for a
 * second in a visible tab. Leaving the viewport, or hiding the tab, restarts
 * the second. Without `IntersectionObserver` nothing is ever recorded: no
 * measurement, no event.
 */
export function useVisibleImpression(
  ref: RefObject<Element | null>,
  enabled: boolean,
  onImpression: () => void,
): void {
  useEffect(() => {
    const element = ref.current;
    if (!enabled || !element || typeof IntersectionObserver === 'undefined') return;
    let intersecting = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const clear = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    };
    const evaluate = () => {
      if (!intersecting || document.visibilityState === 'hidden') {
        clear();
        return;
      }
      timer ??= setTimeout(() => {
        timer = null;
        observer.disconnect();
        document.removeEventListener('visibilitychange', evaluate);
        onImpression();
      }, IMPRESSION_MIN_VISIBLE_MS);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        const latest = entries[entries.length - 1];
        intersecting =
          latest !== undefined &&
          latest.isIntersecting &&
          latest.intersectionRatio >= IMPRESSION_MIN_VISIBLE_RATIO;
        evaluate();
      },
      { threshold: [IMPRESSION_MIN_VISIBLE_RATIO] },
    );
    observer.observe(element);
    document.addEventListener('visibilitychange', evaluate);
    return () => {
      clear();
      observer.disconnect();
      document.removeEventListener('visibilitychange', evaluate);
    };
  }, [ref, enabled, onImpression]);
}
