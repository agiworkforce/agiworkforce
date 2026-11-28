'use client';

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

export interface AutoProceed {
  remaining: number | null;
  stop: () => void;
}

function pageVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState !== 'hidden';
}

export function useAutoProceed({
  seconds,
  active,
  onElapse,
  cardRef,
}: {
  seconds: number;
  active: boolean;
  onElapse: () => void;
  cardRef: RefObject<HTMLElement | null>;
}): AutoProceed {
  const [remaining, setRemaining] = useState(seconds);
  const [stopped, setStopped] = useState(false);
  const [visible, setVisible] = useState(pageVisible);
  const elapsed = useRef(false);
  const onElapseRef = useRef(onElapse);
  useEffect(() => {
    onElapseRef.current = onElapse;
  }, [onElapse]);

  const running = active && !stopped && seconds > 0;
  const stop = useCallback(() => setStopped(true), []);

  useEffect(() => {
    if (!running) return;
    const onVisibility = () => setVisible(pageVisible());
    const onInput = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && cardRef.current?.contains(target)) return;
      setStopped(true);
    };
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('input', onInput, true);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('input', onInput, true);
    };
  }, [cardRef, running]);

  useEffect(() => {
    if (!running || !visible) return;
    const timer = setInterval(() => {
      setRemaining((current) => Math.max(0, current - 1));
    }, 1_000);
    return () => clearInterval(timer);
  }, [running, visible]);

  useEffect(() => {
    if (!running || remaining > 0 || elapsed.current) return;
    elapsed.current = true;
    onElapseRef.current();
  }, [remaining, running]);

  return { remaining: running ? remaining : null, stop };
}
