import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { agiStreamReveal } from '@agiworkforce/design-tokens';

import { StreamingMarkdownContent } from '../StreamingMarkdownContent';
import { MarkdownContent } from '../MarkdownContent';
import { installRevealClock } from './streamRevealClock';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FIRST = 'Noise cancelling starts with a microphone. ';
const SECOND = 'A chip then inverts the wave, ';
const THIRD = 'and the speaker plays it back.';
const REVEALED = '[data-stream-reveal]';
const CARET_GLYPHS = /[▋▍▌█|]$/;

interface Animated {
  readonly element: Element;
  readonly cancel: ReturnType<typeof vi.fn>;
}

let animated: Animated[] = [];
let reducedMotion = false;
let root: Root;
let container: HTMLDivElement;

installRevealClock();

beforeEach(() => {
  animated = [];
  reducedMotion = false;
  Element.prototype.animate = vi.fn(function (this: Element) {
    const cancel = vi.fn();
    animated.push({ element: this, cancel });
    return { cancel, currentTime: 0 } as unknown as Animation;
  });
  globalThis.matchMedia = vi.fn((query: string) => ({
    matches: reducedMotion && query.includes('reduce'),
  })) as unknown as typeof globalThis.matchMedia;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  delete (Element.prototype as Partial<Element>).animate;
});

function show(content: string, isStreaming = true) {
  act(() => root.render(<StreamingMarkdownContent content={content} isStreaming={isStreaming} />));
}

function tick() {
  act(() => {
    vi.advanceTimersByTime(agiStreamReveal.stepMs);
  });
}

function prose(): string {
  return container.querySelector('p')?.textContent ?? '';
}

describe('streaming reveal rendering', () => {
  it('fades only the newest step and keeps earlier text in place', () => {
    show('Intro paragraph that was already here.\n\n');
    show(`Intro paragraph that was already here.\n\n${FIRST}`);
    const firstSpans = [...container.querySelectorAll(REVEALED)];
    expect(firstSpans.map((span) => span.textContent).join('')).toBe(FIRST.trim());
    expect(animated.map((entry) => entry.element)).toEqual(firstSpans);
    expect(container.querySelector('p')?.querySelector(REVEALED)).toBeNull();

    show(`Intro paragraph that was already here.\n\n${FIRST}${SECOND}${THIRD}`);
    tick();
    const spans = [...container.querySelectorAll(REVEALED)];
    expect(spans[0]).toBe(firstSpans[0]);
    expect(spans[0]?.firstChild).toBe(firstSpans[0]?.firstChild);
    expect(animated).toHaveLength(2);
    expect(animated[1]?.element).toBe(spans[spans.length - 1]);
    expect(animated[0]?.cancel).not.toHaveBeenCalled();
  });

  it('draws no caret or cursor after the streaming text', () => {
    show(FIRST);
    show(`${FIRST}${SECOND}`);
    expect(container.querySelector('[class*="caret"], [class*="cursor"], [data-caret]')).toBeNull();
    expect(container.textContent).not.toMatch(CARET_GLYPHS);
    expect(container.textContent).toBe(`${FIRST}A chip then inverts the wave,`);
  });

  it('still steps but does not fade when reduced motion is asked for', () => {
    reducedMotion = true;
    show('');
    show(`${FIRST}${SECOND}`);
    const afterFirstStep = prose();
    show(`${FIRST}${SECOND}${THIRD}`);
    expect(prose()).toBe(afterFirstStep);
    tick();
    tick();
    tick();
    expect(prose()).toBe(`${FIRST}${SECOND}${THIRD}`);
    expect(animated).toHaveLength(0);
  });

  it('shows everything received the moment the answer stops', () => {
    show('');
    show(FIRST);
    show(`${FIRST}${SECOND}${THIRD}`);
    expect(prose()).not.toBe(`${FIRST}${SECOND}${THIRD}`);
    show(`${FIRST}${SECOND}${THIRD}`, false);
    expect(prose()).toBe(`${FIRST}${SECOND}${THIRD}`);
    expect(container.querySelector(REVEALED)).toBeNull();
  });

  it('never animates a finished message or a reloaded one', () => {
    show(`${FIRST}${SECOND}${THIRD}`, false);
    expect(container.querySelector(REVEALED)).toBeNull();
    act(() => root.render(<MarkdownContent content={`${FIRST}${SECOND}${THIRD}`} />));
    expect(container.querySelector(REVEALED)).toBeNull();
    act(() => root.unmount());
    root = createRoot(container);
    show(`${FIRST}${SECOND}`);
    expect(prose()).toBe(`${FIRST}${SECOND}`.trim());
    expect(container.querySelector(REVEALED)).toBeNull();
    expect(animated).toHaveLength(0);
  });
});
