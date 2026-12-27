import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { Sheet, SheetContent, SheetTitle } from '@agiworkforce/ui';
import { focusDrawerItself } from './drawer-focus';

it('gives the focus to the drawer, and Tab from there reaches its first button', async () => {
  render(
    <Sheet open>
      <SheetContent hideCloseButton onOpenAutoFocus={focusDrawerItself}>
        <SheetTitle>Navigation</SheetTitle>
        <button type="button">Toggle sidebar</button>
      </SheetContent>
    </Sheet>,
  );
  expect(screen.getByRole('dialog', { name: 'Navigation' })).toHaveFocus();
  await userEvent.tab();
  expect(screen.getByRole('button', { name: 'Toggle sidebar' })).toHaveFocus();
});
