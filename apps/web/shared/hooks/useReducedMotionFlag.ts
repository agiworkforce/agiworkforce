'use client';

import { useEffect, useState } from 'react';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** `null` until the preference has been read on the client, so nothing moves on a guess. */
export function useReducedMotionFlag(): boolean | null {
  const [reduced, setReduced] = useState<boolean | null>(null);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') {
      setReduced(false);
      return;
    }
    const query = window.matchMedia(REDUCED_MOTION_QUERY);
    const read = () =>
      setReduced(query.matches || document.documentElement.dataset['motion'] === 'reduced');
    read();
    query.addEventListener('change', read);
    return () => query.removeEventListener('change', read);
  }, []);
  return reduced;
}
