'use client';

import { useLayoutEffect, useRef, type RefObject } from 'react';

const TRAVEL_MS = 420;
const EASING = 'cubic-bezier(0.16, 1, 0.3, 1)';

/** When rows change order, each travels from the place it had to the place it now has. */
export function useRowTravel(body: RefObject<HTMLElement | null>, order: string) {
  const places = useRef(new Map<string, number>());

  useLayoutEffect(() => {
    const rows = body.current?.querySelectorAll<HTMLElement>('[data-row]') ?? [];
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const next = new Map<string, number>();
    for (const row of rows) {
      const id = row.dataset['row'] ?? '';
      const top = row.offsetTop;
      const before = places.current.get(id);
      next.set(id, top);
      if (still || before === undefined || before === top) continue;
      row.animate([{ transform: `translate3d(0, ${before - top}px, 0)` }, { transform: 'none' }], {
        duration: TRAVEL_MS,
        easing: EASING,
      });
    }
    places.current = next;
  }, [body, order]);
}
