'use client';

import { useEffect, useRef } from 'react';
import styles from './squares.module.css';

const SQUARE = 40;
/** How much of its light a square keeps after one second, and where it counts as out. */
const KEPT = 0.2;
const OUT = 0.02;
const FRAME_LIMIT_S = 0.05;

/**
 * Squared paper behind a section. The squares near the pointer light up and go out again; with no
 * pointer, no script or reduced motion it is simply paper.
 */
export function Squares({ className }: { className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const surface = canvas.current;
    const area = surface?.parentElement?.parentElement;
    const pen = surface?.getContext('2d');
    if (!surface || !area || !pen) return;
    if (!window.matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) {
      return;
    }

    const lit = new Map<string, { column: number; row: number; light: number }>();
    let frame = 0;
    let last = 0;
    let previous = '';

    const draw = (now: number) => {
      const step = Math.min(FRAME_LIMIT_S, last ? (now - last) / 1000 : 0.016);
      last = now;
      const { width, height } = surface;
      const left = (((width - SQUARE) / 2) % SQUARE) - SQUARE;
      pen.clearRect(0, 0, width, height);
      pen.fillStyle = getComputedStyle(surface).color;
      for (const [key, square] of lit) {
        square.light *= KEPT ** step;
        if (square.light < OUT) lit.delete(key);
        else {
          pen.globalAlpha = square.light;
          pen.fillRect(
            left + square.column * SQUARE + 1,
            square.row * SQUARE,
            SQUARE - 1,
            SQUARE - 1,
          );
        }
      }
      pen.globalAlpha = 1;
      frame = lit.size ? requestAnimationFrame(draw) : 0;
      if (!frame) last = 0;
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      const box = surface.getBoundingClientRect();
      if (surface.width !== Math.round(box.width) || surface.height !== Math.round(box.height)) {
        surface.width = Math.round(box.width);
        surface.height = Math.round(box.height);
      }
      const left = (((surface.width - SQUARE) / 2) % SQUARE) - SQUARE;
      const column = Math.floor((event.clientX - box.left - left) / SQUARE);
      const row = Math.floor((event.clientY - box.top) / SQUARE);
      const here = `${column}:${row}`;
      if (here === previous || row < 0 || row * SQUARE > surface.height) return;
      previous = here;
      for (const [x, y, light] of [
        [0, 0, 1],
        [1, 0, 0.42],
        [0, 1, 0.42],
        [-1, 0, 0.24],
        [0, -1, 0.24],
      ] as const) {
        const key = `${column + x}:${row + y}`;
        lit.set(key, {
          column: column + x,
          row: row + y,
          light: Math.max(light, lit.get(key)?.light ?? 0),
        });
      }
      if (!frame) frame = requestAnimationFrame(draw);
    };

    area.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      area.removeEventListener('pointermove', onMove);
    };
  }, []);

  return (
    <div className={[styles['squares'], className].filter(Boolean).join(' ')} aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  );
}
