'use client';

import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';

const MOVE_MS = 200;

export function useBoxMove(
  boxRef: RefObject<HTMLElement | null>,
  onStartPage: boolean,
): { leave: () => void } {
  const leftAtRef = useRef<number | null>(null);

  const leave = useCallback(() => {
    leftAtRef.current = boxRef.current?.getBoundingClientRect().top ?? null;
  }, [boxRef]);

  useLayoutEffect(() => {
    const leftAt = leftAtRef.current;
    if (onStartPage || leftAt === null) return;
    leftAtRef.current = null;
    const box = boxRef.current;
    if (!box?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const by = leftAt - box.getBoundingClientRect().top;
    if (by === 0) return;
    box.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], {
      duration: MOVE_MS,
      easing: 'cubic-bezier(0.2, 0, 0, 1)',
    });
  }, [boxRef, onStartPage]);

  return { leave };
}
