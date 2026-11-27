import React, { useLayoutEffect, useRef } from 'react';
import { agiStreamReveal } from '@agiworkforce/design-tokens';

import { STREAM_REVEAL_ATTRIBUTE } from './rehypeStreamReveal';
import { revealClock } from './useStreamReveal';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const FADE_KEYFRAMES: Keyframe[] = [{ opacity: 0 }, { opacity: 1 }];
const FADE_DURATION_MS = Number.parseFloat(agiStreamReveal.fadeDuration);

function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.(REDUCED_MOTION_QUERY).matches ?? false;
}

export function StreamRevealSpan({ at, children }: { at: number; children?: React.ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || typeof element.animate !== 'function' || prefersReducedMotion()) return;
    const elapsed = Math.max(0, revealClock() - at);
    if (elapsed >= FADE_DURATION_MS) return;
    const animation = element.animate(FADE_KEYFRAMES, {
      duration: FADE_DURATION_MS,
      easing: agiStreamReveal.fadeCurve,
      fill: 'backwards',
    });
    animation.currentTime = elapsed;
    return () => animation.cancel();
  }, [at]);

  return (
    <span ref={ref} {...{ [STREAM_REVEAL_ATTRIBUTE]: '' }}>
      {children}
    </span>
  );
}
