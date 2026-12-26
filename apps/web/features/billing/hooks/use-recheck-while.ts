'use client';

import { useEffect, useRef } from 'react';

export const RECHECK_INTERVAL_MS = 15_000;

/** Repeats a failed read while its page is seen, so a page that could not load recovers by itself. */
export function useRecheckWhile(failed: boolean, recheck: () => void): void {
  const latest = useRef(recheck);
  useEffect(() => {
    latest.current = recheck;
  });
  useEffect(() => {
    if (!failed) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') latest.current();
    }, RECHECK_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [failed]);
}
