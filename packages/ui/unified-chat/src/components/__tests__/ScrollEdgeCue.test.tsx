import { fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { ScrollEdgeCues, useScrollEdges } from '../ScrollEdgeCue';

function Strip() {
  const { ref, edges } = useScrollEdges<HTMLDivElement>();
  return (
    <div className="relative">
      <div ref={ref} data-testid="strip">
        <div />
      </div>
      <ScrollEdgeCues edges={edges} />
    </div>
  );
}

function sizeStrip(element: HTMLElement, scrollWidth: number, clientWidth: number) {
  Object.defineProperty(element, 'scrollWidth', { configurable: true, value: scrollWidth });
  Object.defineProperty(element, 'clientWidth', { configurable: true, value: clientWidth });
}

describe('scroll edge cues', () => {
  afterEach(() => {
    delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
  });

  it('shows no cue when everything fits', () => {
    const { container } = render(<Strip />);
    expect(container.querySelector('[data-scroll-cue]')).toBeNull();
  });

  it('shows the end cue while there is more to scroll, then the start cue at the far end', () => {
    const { container, getByTestId } = render(<Strip />);
    const strip = getByTestId('strip');
    sizeStrip(strip, 600, 300);

    fireEvent.scroll(strip);
    expect(container.querySelector('[data-scroll-cue="end"]')).not.toBeNull();
    expect(container.querySelector('[data-scroll-cue="start"]')).toBeNull();

    strip.scrollLeft = 300;
    fireEvent.scroll(strip);
    expect(container.querySelector('[data-scroll-cue="end"]')).toBeNull();
    expect(container.querySelector('[data-scroll-cue="start"]')).not.toBeNull();
  });
});
