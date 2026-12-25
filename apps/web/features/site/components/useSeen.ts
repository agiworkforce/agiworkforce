'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * True once enough of a part has been on screen. A window uses it to play its one action when a
 * visitor can actually see it. With reduced motion it is true at once, so the part rests in its end.
 */
export function useSeen<T extends HTMLElement>(share = 0.4) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || seen) return;
    if (
      typeof IntersectionObserver === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setSeen(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setSeen(true);
      },
      { threshold: share },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [seen, share]);

  return [ref, seen] as const;
}
