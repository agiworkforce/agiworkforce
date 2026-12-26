import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APPROVAL_SETTLE_MS, DockedApproval, takeDockedApprovalFocus } from './DockedApproval';

const onDecide = vi.fn();

function question(toolCallId = 'call_1') {
  return (
    <DockedApproval
      key={toolCallId}
      toolCallId={toolCallId}
      label="Send Email in Gmail"
      parameters={{ to: 'lena@example.com', body: 'Hi Lena,\n\nthe totals stay the same.' }}
      review={{ riskTier: 'medium', destructive: false, scopes: ['once'] }}
      decided={false}
      onDecide={onDecide}
    />
  );
}

const allow = () => screen.getByRole('button', { name: 'Allow' });

beforeEach(() => {
  vi.useFakeTimers();
  onDecide.mockReset();
  takeDockedApprovalFocus();
});
afterEach(() => vi.useRealTimers());

describe('the question at the message box', () => {
  it('ignores a press that was already on its way when it appeared', () => {
    render(question());
    fireEvent.click(allow());
    fireEvent.keyDown(allow(), { key: 'Enter' });
    expect(onDecide).not.toHaveBeenCalled();
    vi.advanceTimersByTime(APPROVAL_SETTLE_MS);
    fireEvent.click(allow());
    expect(onDecide).toHaveBeenCalledExactlyOnceWith('call_1', 'approved');
  });

  it('does not let a double press answer the next question too', () => {
    const { rerender } = render(question('call_1'));
    vi.advanceTimersByTime(APPROVAL_SETTLE_MS);
    fireEvent.click(allow());
    rerender(question('call_2'));
    fireEvent.click(allow());
    expect(onDecide).toHaveBeenCalledExactlyOnceWith('call_1', 'approved');
  });

  it('refuses a key that is held down', () => {
    render(question());
    vi.advanceTimersByTime(APPROVAL_SETTLE_MS);
    expect(fireEvent.keyDown(allow(), { key: 'Enter', repeat: true })).toBe(false);
    expect(fireEvent.keyDown(allow(), { key: 'Enter' })).toBe(true);
  });

  it('takes the keyboard to the question itself, never to an answer', () => {
    render(question());
    expect(document.activeElement).toBe(
      screen.getByRole('group', { name: 'Send Email in Gmail?' }),
    );
  });

  it('leaves a person who is in another field where they are', () => {
    render(<input aria-label="Search" />);
    act(() => screen.getByLabelText('Search').focus());
    render(question());
    expect(document.activeElement).toBe(screen.getByLabelText('Search'));
  });

  it('says once whether it held the keyboard when it went away', () => {
    const { unmount } = render(question());
    act(() => allow().focus());
    unmount();
    expect(takeDockedApprovalFocus()).toBe(true);
    expect(takeDockedApprovalFocus()).toBe(false);
  });

  it('reads the change with the keys that scroll, from the question, the change and an answer', () => {
    render(question());
    const root = screen.getByRole('group', { name: 'Send Email in Gmail?' });
    const change = document.querySelector<HTMLElement>('[data-approval-change]')!;
    Object.defineProperty(change, 'clientHeight', { value: 200 });
    const press = (key: string, target: HTMLElement) => {
      const taken = !fireEvent.keyDown(target, { key });
      return [taken, change.scrollTop];
    };
    expect(press('ArrowDown', root)).toEqual([true, 40]);
    expect(press('PageDown', change)).toEqual([true, 200]);
    expect(press(' ', root)).toEqual([true, 360]);
    expect(press('PageUp', allow())).toEqual([true, 200]);
    expect(press('ArrowUp', allow())).toEqual([true, 160]);
    expect(press(' ', allow())).toEqual([true, 160]);
    vi.advanceTimersByTime(APPROVAL_SETTLE_MS);
    expect(press(' ', allow())).toEqual([false, 160]);
    expect(press('Home', root)).toEqual([true, 0]);
    expect(press('Tab', root)).toEqual([false, 0]);
  });

  it('keeps the answers outside the part that scrolls', () => {
    render(question());
    const change = document.querySelector<HTMLElement>('[data-approval-change]')!;
    expect(change).toHaveClass('overflow-y-auto');
    expect(change).toHaveAttribute('tabindex', '0');
    expect(within(change).getAllByText(/the totals stay the same/)[0]).toBeInTheDocument();
    expect(within(change).queryByRole('button')).toBeNull();
    expect(change.parentElement!.className).toMatch(/max-h-\[min\(32rem,58dvh\)\]/);
  });
});
