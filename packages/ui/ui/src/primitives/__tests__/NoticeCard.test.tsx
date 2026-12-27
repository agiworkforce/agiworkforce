import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { NoticeCard } from '../NoticeCard';

function Sign({ className }: { className?: string }) {
  return <svg data-testid="sign" className={className} />;
}

describe('NoticeCard', () => {
  it('is one row with an x when nothing has to be decided', () => {
    const onDismiss = vi.fn();
    render(
      <NoticeCard icon={Sign} title="Saved." onDismiss={onDismiss} dismissLabel="Close status" />,
    );
    expect(screen.getAllByRole('button')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Close status' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('puts Not now first and the way forward last, in the strong colour', () => {
    const onDismiss = vi.fn();
    const chosen = vi.fn();
    render(
      <NoticeCard
        icon={Sign}
        title="Answers are slow."
        detail="We are working on it."
        actions={[
          { label: 'New chat', onChoose: vi.fn() },
          { label: 'Status', onChoose: chosen },
        ]}
        onDismiss={onDismiss}
      />,
    );
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual(['Not now', 'New chat', 'Status']);
    expect(buttons[2]!.className).toContain('bg-foreground');
    expect(buttons[1]!.className).not.toContain('bg-foreground');
    fireEvent.click(buttons[0]!);
    fireEvent.click(buttons[2]!);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(chosen).toHaveBeenCalledTimes(1);
  });

  it('announces the words and leaves the buttons out of the announcement', () => {
    render(
      <NoticeCard
        role="alert"
        icon={Sign}
        title="The answer did not come."
        actions={[{ label: 'Retry', ariaLabel: 'Retry this turn', onChoose: vi.fn() }]}
      />,
    );
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('The answer did not come.');
    expect(within(alert).queryByRole('button')).toBeNull();
    expect(screen.getByRole('button', { name: 'Retry this turn' })).toBeTruthy();
  });

  it('is grey, and red only for something that failed', () => {
    const { rerender } = render(<NoticeCard icon={Sign} title="A hint." />);
    expect(screen.getByTestId('sign').getAttribute('class')).toContain('text-muted-foreground');
    rerender(<NoticeCard icon={Sign} title="It failed." failed />);
    expect(screen.getByTestId('sign').getAttribute('class')).toContain('text-danger-text');
  });

  it('keeps a busy action from being pressed twice', () => {
    const onChoose = vi.fn();
    render(
      <NoticeCard
        icon={Sign}
        title="Saving."
        actions={[{ label: 'Saving…', onChoose, disabled: true, busy: true }]}
      />,
    );
    const button = screen.getByRole('button') as HTMLButtonElement;
    fireEvent.click(button);
    expect(onChoose).not.toHaveBeenCalled();
    expect(button.getAttribute('aria-busy')).toBe('true');
  });

  it('keeps the same button, and so the keyboard focus, when its word changes', () => {
    const card = (label: string) => (
      <NoticeCard icon={Sign} title="Full." actions={[{ label, onChoose: vi.fn() }]} />
    );
    const { rerender } = render(card('Summarize'));
    const button = screen.getByRole('button', { name: 'Summarize' });
    button.focus();
    rerender(card('Try again'));
    expect(document.activeElement).toBe(button);
    expect(button.textContent).toBe('Try again');
  });
});
