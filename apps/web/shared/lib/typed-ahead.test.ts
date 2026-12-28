import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { catchTypedAhead, takeTypedAhead } from './typed-ahead';

const LABEL = 'Message input';
const field = () => document.querySelector<HTMLTextAreaElement>(`[aria-label="${LABEL}"]`);

describe('what is written before the new chat is there', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
  });

  afterEach(() => {
    takeTypedAhead();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it('is kept for its message box, which takes it once', async () => {
    catchTypedAhead(LABEL);
    await userEvent.keyboard('Plan the week{Enter}');
    expect(takeTypedAhead()).toBe('Plan the week');
    expect(field()).toBeNull();
    expect(takeTypedAhead()).toBeNull();
  });

  it('tells that a new chat was asked for, also when nothing was written', () => {
    catchTypedAhead(LABEL);
    expect(takeTypedAhead()).toBe('');
  });

  it('goes on where it stood when a new chat is asked for once more', async () => {
    const newChat = document.createElement('button');
    newChat.addEventListener('click', () => catchTypedAhead(LABEL));
    document.body.append(newChat);
    catchTypedAhead(LABEL);
    await userEvent.keyboard('first words ');
    catchTypedAhead(LABEL);
    await userEvent.keyboard('second ');
    await userEvent.click(newChat);
    await userEvent.keyboard('third');
    expect(takeTypedAhead()).toBe('first words second third');
  });

  it('does not come back with a new chat asked for after a press elsewhere', async () => {
    catchTypedAhead(LABEL);
    await userEvent.keyboard('lost');
    await userEvent.click(document.body);
    await new Promise((resolve) => setTimeout(resolve));
    catchTypedAhead(LABEL);
    expect(takeTypedAhead()).toBe('');
  });

  // The browser's own menu takes these presses over: the page gets no pointerup for them.
  it.each([
    ['a right click', { button: 2 }],
    ['a click with Control on a Mac', { button: 0, ctrlKey: true }],
  ])('does not come back with a new chat asked for after %s', async (_, press) => {
    const newChat = document.createElement('button');
    newChat.addEventListener('click', () => catchTypedAhead(LABEL));
    document.body.append(newChat);
    for (const askAgain of [() => userEvent.click(newChat), () => catchTypedAhead(LABEL)]) {
      catchTypedAhead(LABEL);
      await userEvent.keyboard('lost');
      document.body.dispatchEvent(new PointerEvent('pointerdown', { ...press, bubbles: true }));
      document.body.dispatchEvent(new MouseEvent('contextmenu', { ...press, bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve));
      await askAgain();
      expect(takeTypedAhead()).toBe('');
    }
  });

  it('is let go when the person turns to something else', async () => {
    const other = document.createElement('button');
    document.body.append(other);
    for (const turnAway of [
      () => userEvent.keyboard('{Escape}'),
      () => userEvent.keyboard('{Tab}'),
      () => userEvent.pointer({ keys: '[MouseLeft]', target: document.body }),
      async () => other.focus(),
    ]) {
      catchTypedAhead(LABEL);
      await userEvent.keyboard('lost');
      await turnAway();
      expect(field()).toBeNull();
      expect(takeTypedAhead()).toBeNull();
    }
  });

  it('is let go when no message box comes', () => {
    vi.useFakeTimers();
    catchTypedAhead(LABEL);
    vi.advanceTimersByTime(30_000);
    expect(takeTypedAhead()).toBeNull();
  });

  it('opens no keys on the screen of a phone', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    catchTypedAhead(LABEL);
    expect(field()).toBeNull();
    expect(takeTypedAhead()).toBeNull();
  });
});
