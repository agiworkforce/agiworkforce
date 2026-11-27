import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { agiStreamReveal } from '@agiworkforce/design-tokens';

import { nextRevealCut } from './streamReveal';

const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export function revealClock(): number {
  return globalThis.performance?.now() ?? Date.now();
}

export function useStreamReveal(content: string, isStreaming: boolean): string {
  const [revealed, setRevealed] = useState(content);
  const snap = !isStreaming || !content.startsWith(revealed);
  if (snap && revealed !== content) setRevealed(content);
  const visible = snap ? content : revealed;

  const contentRef = useRef(content);
  const revealedRef = useRef(visible);
  const lastStepRef = useRef(Number.NEGATIVE_INFINITY);
  const lastArrivalRef = useRef(revealClock());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current === null) return;
    clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  const advance = useCallback(function advance() {
    timerRef.current = null;
    const latest = contentRef.current;
    const current = revealedRef.current;
    if (current.length >= latest.length || !latest.startsWith(current)) return;
    const now = revealClock();
    let cut = nextRevealCut(
      latest,
      current.length,
      agiStreamReveal.preferredBoundaryShare,
      agiStreamReveal.maxHoldChars,
    );
    if (
      cut <= current.length &&
      now - lastArrivalRef.current >= agiStreamReveal.idleFlushMs &&
      now - lastStepRef.current >= agiStreamReveal.stepMs
    ) {
      cut = latest.length;
    }
    if (cut > current.length) {
      const next = latest.slice(0, cut);
      revealedRef.current = next;
      lastStepRef.current = now;
      setRevealed(next);
      if (cut < latest.length) timerRef.current = setTimeout(advance, agiStreamReveal.stepMs);
      return;
    }
    const idleIn = lastArrivalRef.current + agiStreamReveal.idleFlushMs - now;
    const stepIn = lastStepRef.current + agiStreamReveal.stepMs - now;
    timerRef.current = setTimeout(advance, Math.max(0, idleIn, stepIn));
  }, []);

  useClientLayoutEffect(() => {
    revealedRef.current = visible;
  }, [visible]);

  useClientLayoutEffect(() => {
    contentRef.current = content;
    lastArrivalRef.current = revealClock();
    if (!isStreaming) {
      clearTimer();
      return;
    }
    if (revealedRef.current.length >= content.length) return;
    const wait = lastStepRef.current + agiStreamReveal.stepMs - revealClock();
    if (wait <= 0) {
      clearTimer();
      advance();
      return;
    }
    if (timerRef.current === null) timerRef.current = setTimeout(advance, wait);
  }, [content, isStreaming, advance, clearTimer]);

  useEffect(() => clearTimer, [clearTimer]);

  return visible;
}
