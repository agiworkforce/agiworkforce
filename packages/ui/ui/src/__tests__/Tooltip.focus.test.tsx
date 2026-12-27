import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../primitives/Tooltip';

afterEach(() => vi.restoreAllMocks());

const focusButton = (fromKeyboard: boolean) => {
  render(
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger>Open list</TooltipTrigger>
        <TooltipContent>Open list</TooltipContent>
      </Tooltip>
    </TooltipProvider>,
  );
  const button = screen.getByRole('button', { name: 'Open list' });
  const matches = button.matches.bind(button);
  vi.spyOn(button, 'matches').mockImplementation((selector) =>
    selector === ':focus-visible' ? fromKeyboard : matches(selector),
  );
  act(() => button.focus());
};

it('opens the hint for a person who moves with the keyboard', async () => {
  focusButton(true);
  expect((await screen.findByRole('tooltip')).textContent).toBe('Open list');
});

it('opens nothing when the app moves the focus back after a tap', () => {
  focusButton(false);
  expect(screen.queryByRole('tooltip')).toBeNull();
});
