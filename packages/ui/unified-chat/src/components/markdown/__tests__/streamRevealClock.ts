import { act } from 'react';
import { afterEach, beforeEach, vi } from 'vitest';
import { agiStreamReveal } from '@agiworkforce/design-tokens';

export const REVEAL_FRAME_MS = 16;
const SETTLE_MS = agiStreamReveal.idleFlushMs + agiStreamReveal.stepMs;
const REVEAL_SPAN = /<span data-stream-reveal="">([^<]*)<\/span>/g;

export function installRevealClock(): void {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
}

export function passFrame(): void {
  act(() => {
    vi.advanceTimersByTime(REVEAL_FRAME_MS);
  });
}

export function settleReveal(): void {
  act(() => {
    vi.advanceTimersByTime(SETTLE_MS);
  });
}

export async function passTime(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

export function withoutRevealSpans(html: string): string {
  return html.replace(REVEAL_SPAN, '$1');
}
