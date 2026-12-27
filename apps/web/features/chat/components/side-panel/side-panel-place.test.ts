import { afterEach, describe, expect, it } from 'vitest';
import { roomInRow, shareForWidth } from './side-panel-place';

function row(width: number, listWidth: number | null): HTMLElement {
  const shell = document.createElement('div');
  if (listWidth !== null) {
    const list = document.createElement('nav');
    Object.defineProperty(list, 'offsetWidth', { value: listWidth });
    shell.append(list);
  }
  const element = document.createElement('div');
  Object.defineProperty(element, 'clientWidth', { value: width });
  shell.append(element);
  document.body.append(shell);
  return element;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('what fits beside the chat', () => {
  it.each([
    [680, null, true],
    [679, null, false],
    [500, 272, true],
    [390, null, false],
  ])('a row of %i px beside a list of %s px holds the panel: %s', (width, list, holds) => {
    expect(roomInRow(row(width, list)).panel).toBe(holds);
  });

  it('gives the overview a column only while the chat keeps 640 px', () => {
    expect(roomInRow(row(960, 272)).overview).toBe(true);
    expect(roomInRow(row(959, 272)).overview).toBe(false);
  });

  it('judges a row that has no size yet as wide enough', () => {
    expect(roomInRow(row(0, 272))).toEqual({ panel: true, overview: true });
  });

  it('holds the dragged edge between 360 px, 78 percent and 320 px for the chat', () => {
    expect(shareForWidth(500, 2000, 0.78)).toBe(0.25);
    expect(shareForWidth(100, 2000, 0.78)).toBe(0.18);
    expect(shareForWidth(1990, 2000, 0.78)).toBe(0.78);
    expect(shareForWidth(990, 1000, 0.78)).toBe(0.68);
  });
});
