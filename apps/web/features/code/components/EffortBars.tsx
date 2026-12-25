/*
 * Ported from T3 Code, apps/web/src/components/chat/EffortGlyph.tsx, commit 34ac4de3
 * (https://github.com/pingdotgg/t3code). Changed: the level mapping reads this product's
 * effort ladder, and the Fast glyph, the size option and the composer hooks are left out.
 *
 * MIT License
 *
 * Copyright (c) 2026 T3 Tools Inc.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import type { DeveloperReasoningEffort } from '@agiworkforce/local-runtime-contract';

const GLYPH_HEIGHT = 14;
const BASELINE_INSET = 2;
const BAR_WIDTH = 2;
const BAR_STEP = 4;
const REST_OPACITY = 0.4;
const OFF_LEVEL = 'none' satisfies DeveloperReasoningEffort;

/** One bar for each level that reasons, filled up to `current`; the off level fills none. */
export function effortBars(
  levels: readonly DeveloperReasoningEffort[],
  current: DeveloperReasoningEffort | undefined,
): { count: number; filled: number } | null {
  const reasoning: readonly DeveloperReasoningEffort[] = levels.filter(
    (level) => level !== OFF_LEVEL,
  );
  if (reasoning.length < 2 || current === undefined || !levels.includes(current)) return null;
  return { count: reasoning.length, filled: reasoning.indexOf(current) + 1 };
}

/** Bar heights that rise by one whole-pixel step, from about half height up to `maxBar`. */
function barHeights(count: number, maxBar: number): number[] {
  const step = Math.max(1, Math.round(maxBar / 2 / Math.max(count - 1, 1)));
  return Array.from({ length: count }, (_, index) => maxBar - (count - 1 - index) * step);
}

export function EffortBars({ count, filled }: { count: number; filled: number }) {
  const width = BAR_STEP * count - BAR_WIDTH;
  const maxBar = GLYPH_HEIGHT - BASELINE_INSET;
  return (
    <svg
      aria-hidden="true"
      width={width}
      height={GLYPH_HEIGHT}
      viewBox={`0 0 ${width} ${GLYPH_HEIGHT}`}
      data-effort-filled={filled}
      data-effort-count={count}
    >
      {barHeights(count, maxBar).map((barHeight, index) => (
        <rect
          key={index}
          x={index * BAR_STEP}
          y={maxBar - barHeight}
          width={BAR_WIDTH}
          height={barHeight}
          fill="currentColor"
          opacity={index < filled ? 1 : REST_OPACITY}
        />
      ))}
    </svg>
  );
}
