import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '../AlertDialog';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../Dialog';

const NAME = 'x'.repeat(500);

describe('a window that quotes a name of one long word', () => {
  it('keeps the answers of a question inside its edge', () => {
    render(
      <AlertDialog open>
        <AlertDialogContent>
          <AlertDialogTitle>{NAME}</AlertDialogTitle>
          <AlertDialogDescription>{`"${NAME}" will be deleted.`}</AlertDialogDescription>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
        </AlertDialogContent>
      </AlertDialog>,
    );
    expect(screen.getByRole('alertdialog').classList.contains('grid-cols-1')).toBe(true);
    expect(screen.getByText(NAME).classList.contains('wrap-anywhere')).toBe(true);
    expect(screen.getByText(/will be deleted/).classList.contains('wrap-anywhere')).toBe(true);
  });

  it('keeps the buttons of an ordinary window inside its edge', () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>{NAME}</DialogTitle>
          <DialogDescription>{`About "${NAME}".`}</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
    expect(screen.getByRole('dialog').classList.contains('grid-cols-1')).toBe(true);
    expect(screen.getByText(NAME).classList.contains('wrap-anywhere')).toBe(true);
    expect(screen.getByText(/About/).classList.contains('wrap-anywhere')).toBe(true);
  });
});
