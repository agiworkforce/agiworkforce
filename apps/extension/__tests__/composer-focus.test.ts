// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { trackComposerPointerFocus } from '../src/lib/composer-focus';

function composer(): { input: HTMLTextAreaElement; other: HTMLButtonElement } {
  document.body.replaceChildren();
  const input = document.createElement('textarea');
  const other = document.createElement('button');
  document.body.append(input, other);
  trackComposerPointerFocus(input);
  return { input, other };
}

describe('composer focus ring', () => {
  it('keeps the ring off when the panel focuses the composer after a pointer action', () => {
    const { input, other } = composer();
    other.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    input.focus();
    expect(input.hasAttribute('data-pointer-focus')).toBe(true);
  });

  it('keeps the ring off when the panel focuses the composer after typing or sending', () => {
    const { input } = composer();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    input.focus();
    expect(input.hasAttribute('data-pointer-focus')).toBe(true);
  });

  it('shows the ring when Tab moves the focus here', () => {
    const { input, other } = composer();
    other.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    input.focus();
    expect(input.hasAttribute('data-pointer-focus')).toBe(false);
  });

  it('ignores a lone modifier key and clears the mark on blur', () => {
    const { input, other } = composer();
    other.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }));
    input.focus();
    expect(input.hasAttribute('data-pointer-focus')).toBe(true);
    input.blur();
    expect(input.hasAttribute('data-pointer-focus')).toBe(false);
  });
});
