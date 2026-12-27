'use client';

import { useEffect, useState } from 'react';

/** The longest a part of the page is held back for an answer that decides where it stands. */
export const BOUNDED_WAIT_MS = 3000;

/** Waits for an answer, but only so long: a read that hangs cannot keep the rest off the screen. */
export function useBoundedWait(waiting: boolean): { waits: boolean; gaveUp: boolean } {
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setTimeout(() => setGaveUp(true), BOUNDED_WAIT_MS);
    return () => clearTimeout(timer);
  }, [waiting]);
  return { waits: waiting && !gaveUp, gaveUp };
}
