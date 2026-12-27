import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { BoxColumn, useColumnMoves } from '../BoxColumn';

class PhoneViewport extends EventTarget {
  height = 844;
  offsetTop = 0;
}

afterEach(() => {
  Object.defineProperty(window, 'visualViewport', { value: undefined, configurable: true });
});

function Box() {
  return <p>{useColumnMoves() ? 'moves with its column' : 'moves alone'}</p>;
}

it('moves the notices and the box above the keyboard as one', () => {
  const viewport = new PhoneViewport();
  Object.defineProperty(window, 'visualViewport', { value: viewport, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true });
  render(
    <BoxColumn>
      <p>This message was not answered.</p>
      <Box />
    </BoxColumn>,
  );
  const column = screen.getByText('This message was not answered.').parentElement!;
  expect(column.style.transform).toBe('');

  act(() => {
    viewport.height = 508;
    viewport.dispatchEvent(new Event('resize'));
  });

  expect(column.style.transform).toBe('translateY(-336px)');
  expect(column).toContainElement(screen.getByText('moves with its column'));
});
