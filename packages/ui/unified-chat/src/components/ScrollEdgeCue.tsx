import React, { useCallback, useEffect, useRef, useState } from 'react';

import { cn } from '../lib/utils';

const EDGE_TOLERANCE_PX = 1;

interface ScrollEdges {
  start: boolean;
  end: boolean;
  /** More content above the visible part. */
  top: boolean;
  /** More content below the visible part. */
  bottom: boolean;
}

export function useScrollEdges<T extends HTMLElement>(): {
  ref: React.RefObject<T | null>;
  edges: ScrollEdges;
} {
  const ref = useRef<T>(null);
  const [edges, setEdges] = useState<ScrollEdges>({
    start: false,
    end: false,
    top: false,
    bottom: false,
  });

  const measure = useCallback(() => {
    const element = ref.current;
    if (!element) return;
    const offset = Math.abs(element.scrollLeft);
    const next = {
      start: offset > EDGE_TOLERANCE_PX,
      end: offset + element.clientWidth < element.scrollWidth - EDGE_TOLERANCE_PX,
      top: element.scrollTop > EDGE_TOLERANCE_PX,
      bottom: element.scrollTop + element.clientHeight < element.scrollHeight - EDGE_TOLERANCE_PX,
    };
    setEdges((current) =>
      current.start === next.start &&
      current.end === next.end &&
      current.top === next.top &&
      current.bottom === next.bottom
        ? current
        : next,
    );
  }, []);

  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    measure();
    element.addEventListener('scroll', measure, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(element);
    if (element.firstElementChild) observer?.observe(element.firstElementChild);
    return () => {
      element.removeEventListener('scroll', measure);
      observer?.disconnect();
    };
  }, [measure]);

  return { ref, edges };
}

const CUE_CLASS =
  'pointer-events-none absolute inset-y-0 z-[var(--z-content-raised)] w-6 from-background to-transparent';

export function ScrollEdgeCues({ edges }: { edges: ScrollEdges }) {
  return (
    <>
      {edges.start ? (
        <span
          aria-hidden="true"
          data-scroll-cue="start"
          className={cn(CUE_CLASS, 'start-0 bg-gradient-to-r rtl:bg-gradient-to-l')}
        />
      ) : null}
      {edges.end ? (
        <span
          aria-hidden="true"
          data-scroll-cue="end"
          className={cn(CUE_CLASS, 'end-0 bg-gradient-to-l rtl:bg-gradient-to-r')}
        />
      ) : null}
    </>
  );
}
