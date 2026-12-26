'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { useReducedMotionFlag } from '@shared/hooks/useReducedMotionFlag';
import { agiRibbonMotion } from '@agiworkforce/design-tokens';
import { PRODUCT_BRAND } from '@agiworkforce/types';
import { AgiMark } from '@shared/components/agi/AgiMark';
import { createRibbonMesh, RIBBON_FULLY_LAID } from '@/features/marketing/components/ribbon-mesh';
import { readCurve, readDurationMs, type Easing } from './reveal-curve';

const MARK_MOTION = {
  /** The ribbon starts the welcome this many times faster and eases back to its cruise speed. */
  boost: 2.2,
  boostSettleMs: 2000,
  layFallbackMs: 700,
  flowFallbackMs: 4200,
} as const;

/** Holds the ribbon unlaid until a lay-in time is given. */
export const MARK_NOT_LAID = Number.POSITIVE_INFINITY;

/**
 * The brand mark with the landing's ribbon material circulating around its
 * loop. `layInAt` (a `performance.now()` time) lays the ribbon around the
 * loop from that moment; null shows it fully laid. The moving mark is a
 * button that pauses it, and reduced motion keeps the still image.
 */
export function UpgradeMark({
  markRef,
  layInAt,
}: {
  markRef: RefObject<HTMLButtonElement | null>;
  layInAt: number | null;
}) {
  const [paused, setPaused] = useState(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'static'>('loading');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(paused);
  const layInAtRef = useRef(layInAt);
  const redrawRef = useRef<(() => void) | null>(null);
  const reduceMotion = useReducedMotionFlag();
  const action = paused ? 'Resume symbol animation' : 'Pause symbol animation';

  useEffect(() => {
    pausedRef.current = paused;
    redrawRef.current?.();
  }, [paused]);

  useEffect(() => {
    layInAtRef.current = layInAt;
    redrawRef.current?.();
  }, [layInAt]);

  useEffect(() => {
    const root = markRef.current;
    const canvas = canvasRef.current;
    const image = root?.querySelector('img');
    if (reduceMotion === null) return;
    if (reduceMotion || !root || !canvas || !image || !('WebGLRenderingContext' in window)) {
      setStatus('static');
      return;
    }
    let renderer: ReturnType<typeof createRibbonMesh> | undefined;
    let frame = 0;
    let previous: number | undefined;
    let flowElapsed = 0;
    let visible = true;
    let failed = false;
    let disposed = false;
    const ease: Easing = readCurve(root, '--curve-reveal');
    const layMs = readDurationMs(root, '--duration-reveal', MARK_MOTION.layFallbackMs);
    const flowMs = readDurationMs(root, '--duration-mark-flow', MARK_MOTION.flowFallbackMs);

    const laidAt = (now: number) => {
      const start = layInAtRef.current;
      if (start === null) return RIBBON_FULLY_LAID;
      if (now < start) return 0;
      return ease(Math.min(1, (now - start) / layMs)) * RIBBON_FULLY_LAID;
    };
    const speedAt = (now: number) => {
      const start = layInAtRef.current;
      if (start === null || now < start) return 1;
      const settled = Math.min(1, (now - start) / MARK_MOTION.boostSettleMs);
      return 1 + (MARK_MOTION.boost - 1) * (1 - ease(settled));
    };
    const draw = (now: number) => renderer?.draw(flowElapsed / flowMs, 1, laidAt(now));
    const active = () =>
      renderer && !pausedRef.current && visible && !document.hidden && !failed && !disposed;
    const tick = (now: number) => {
      frame = 0;
      if (!active()) return;
      if (previous !== undefined) flowElapsed += (now - previous) * speedAt(now);
      previous = now;
      draw(now);
      frame = requestAnimationFrame(tick);
    };
    const reconcile = () => {
      if (!active()) {
        cancelAnimationFrame(frame);
        frame = 0;
        previous = undefined;
        draw(performance.now());
      } else if (!frame) {
        frame = requestAnimationFrame(tick);
      }
    };
    const resize = () => {
      const bounds = root.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, agiRibbonMotion.pixelRatioLimit);
      canvas.width = Math.max(1, Math.round(bounds.width * ratio));
      canvas.height = Math.max(1, Math.round(bounds.height * ratio));
      draw(performance.now());
    };
    const fail = () => {
      failed = true;
      reconcile();
      setStatus('static');
    };
    const initialize = () => {
      if (disposed || renderer || !image.naturalWidth) return;
      try {
        renderer = createRibbonMesh(canvas, image);
        resize();
        setStatus('ready');
        reconcile();
      } catch {
        fail();
      }
    };
    const contextLost = (event: Event) => {
      event.preventDefault();
      fail();
    };
    const resizeObserver = new ResizeObserver(resize);
    const intersectionObserver = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      reconcile();
    });
    redrawRef.current = reconcile;
    resizeObserver.observe(root);
    intersectionObserver.observe(root);
    canvas.addEventListener('webglcontextlost', contextLost);
    image.addEventListener('load', initialize);
    image.addEventListener('error', fail);
    document.addEventListener('visibilitychange', reconcile);
    if (image.complete) initialize();

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      redrawRef.current = null;
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      canvas.removeEventListener('webglcontextlost', contextLost);
      image.removeEventListener('load', initialize);
      image.removeEventListener('error', fail);
      document.removeEventListener('visibilitychange', reconcile);
      renderer?.dispose();
    };
  }, [markRef, reduceMotion]);

  const ready = status === 'ready';
  return (
    <button
      type="button"
      ref={markRef}
      className="uw-mark"
      data-motion={status}
      disabled={!ready}
      aria-label={ready ? action : PRODUCT_BRAND}
      title={ready ? action : undefined}
      onClick={() => setPaused((value) => !value)}
    >
      <AgiMark className="uw-mark-image" ariaLabel={PRODUCT_BRAND} />
      <canvas ref={canvasRef} className="uw-mark-canvas" aria-hidden="true" />
    </button>
  );
}
