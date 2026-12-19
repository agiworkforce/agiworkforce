import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildBrowserApprovalCard } from '../src/features/side-panel/computerUsePanel';
import { APPROVAL_ARMING_DELAY_MS } from '../src/features/side-panel/approvalArming';

function showCard(canAllowForTask = true) {
  const resolve = vi.fn();
  const card = buildBrowserApprovalCard({
    toolName: 'press_key',
    description: 'Press Enter in the message field.',
    canAllowForTask,
    isCurrent: () => true,
    resolve,
  });
  document.body.appendChild(card.element);
  card.focus();
  const allow = card.element.querySelector<HTMLButtonElement>('.sp-cu-approval-allow')!;
  const allowForTask = card.element.querySelector<HTMLButtonElement>('.sp-cu-approval-task')!;
  return { card, resolve, allow, allowForTask };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('browser approval card focus', () => {
  it('the card does not put focus on Allow', () => {
    const { card, allow, allowForTask } = showCard();

    expect(document.activeElement).toBe(card.element);
    expect(document.activeElement).not.toBe(allow);
    expect(document.activeElement).not.toBe(allowForTask);
    expect(card.element.getAttribute('role')).toBe('alertdialog');
  });

  it('a key already down when the card appears approves nothing', () => {
    const textarea = document.createElement('textarea');
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    const { resolve, allow, allowForTask } = showCard();
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }),
    );
    allow.click();
    allowForTask.click();

    expect(resolve).not.toHaveBeenCalled();
  });

  it('Allow works once the card has been visible for the arming delay', () => {
    const { resolve, allow } = showCard();

    vi.advanceTimersByTime(APPROVAL_ARMING_DELAY_MS);
    allow.click();

    expect(resolve).toHaveBeenCalledWith('allow', undefined);
  });

  it('Skip is never delayed, so a decline is always available', () => {
    const { card, resolve } = showCard();

    card.element.querySelector<HTMLButtonElement>('.sp-cu-approval-deny')!.click();

    // The deny button is the one way to say no: the answer carries that, a dismissal does not.
    expect(resolve).toHaveBeenCalledWith('skip', undefined, true);
  });
});
