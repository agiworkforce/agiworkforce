// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { scrollWithinColumn } from './scroll-within-column';

function box(overflowY: string, top: number, height: number, contentHeight: number): HTMLElement {
  const element = document.createElement('div');
  element.style.overflowY = overflowY;
  element.getBoundingClientRect = () => ({ top, bottom: top + height, height }) as DOMRect;
  Object.defineProperty(element, 'clientHeight', { value: height });
  Object.defineProperty(element, 'scrollHeight', { value: contentHeight });
  return element;
}

afterEach(() => {
  document.body.replaceChildren();
});

function nest(...elements: HTMLElement[]): void {
  document.body.append(elements[0]!);
  elements.reduce((parent, child) => {
    parent.append(child);
    return child;
  });
}

describe('scrollWithinColumn', () => {
  it('moves the column and leaves a dialog with hidden overflow where it is', () => {
    const dialog = box('hidden', 0, 800, 856);
    const column = box('auto', 56, 700, 3000);
    const target = box('visible', 956, 100, 100);
    target.style.scrollMarginTop = '16px';
    nest(dialog, column, target);

    scrollWithinColumn(target, 'start');

    expect(column.scrollTop).toBe(956 - 56 - 16);
    expect(dialog.scrollTop).toBe(0);
  });

  it('centres in the column past a box that only scrolls sideways', () => {
    const column = box('auto', 0, 600, 3000);
    const table = box('auto', 900, 100, 100);
    const target = box('visible', 930, 40, 40);
    nest(column, table, target);

    scrollWithinColumn(target, 'center');

    expect(column.scrollTop).toBe(930 - (600 - 40) / 2);
    expect(table.scrollTop).toBe(0);
  });

  it('passes a smooth scroll on', () => {
    const column = box('auto', 0, 600, 3000);
    column.scrollTo = vi.fn() as unknown as typeof column.scrollTo;
    const target = box('visible', 700, 40, 40);
    nest(column, target);

    scrollWithinColumn(target, 'start', 'smooth');

    expect(column.scrollTo).toHaveBeenCalledWith({ top: 700, behavior: 'smooth' });
  });
});
