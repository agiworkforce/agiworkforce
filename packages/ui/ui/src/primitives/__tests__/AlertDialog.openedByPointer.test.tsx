import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '../AlertDialog';

function open() {
  render(
    <AlertDialog open>
      <AlertDialogContent>
        <AlertDialogTitle>Delete this chat?</AlertDialogTitle>
        <AlertDialogDescription>It can['’]t be restored.</AlertDialogDescription>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
      </AlertDialogContent>
    </AlertDialog>,
  );
  return screen.getByRole('alertdialog');
}

describe('the ring on the first answer of a question', () => {
  it('waits for a key when the question was opened by a press, and keeps the focus there', () => {
    fireEvent.pointerDown(document.body);
    const question = open();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));
    expect(question.hasAttribute('data-opened-by-pointer')).toBe(true);
    expect(question.className).toContain('data-[opened-by-pointer]:[&_:focus-visible]:');
    fireEvent.keyDown(screen.getByRole('button', { name: 'Cancel' }), { key: 'Tab' });
    expect(question.hasAttribute('data-opened-by-pointer')).toBe(false);
  });

  it('is drawn at once when it was opened with a key', () => {
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(open().hasAttribute('data-opened-by-pointer')).toBe(false);
  });
});
