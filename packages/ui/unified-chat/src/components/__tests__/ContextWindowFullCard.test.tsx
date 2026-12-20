import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ContextWindowFullCard } from '../ContextWindowFullCard';
import { ContinuedFromHeader } from '../ContinuedFromHeader';

const FREE = { continueWithSummary: true, showUpgrade: true };
const ALMOST = { ...FREE, stage: 'almost_full' as const };

function labels(): Array<string | null> {
  return screen
    .getAllByRole('button')
    .map((button) => button.textContent || button.getAttribute('aria-label'));
}

describe('ContextWindowFullCard', () => {
  it('announces its sentence once, politely, and names the card by it', () => {
    render(<ContextWindowFullCard state={FREE} onNewChat={vi.fn()} onUpgrade={vi.fn()} />);
    const sentence = 'This chat is full.';
    expect(screen.getByRole('status').textContent).toBe(sentence);
    const card = screen.getByTestId('context-window-full-card');
    expect(card.getAttribute('role')).toBeNull();
    expect(card.getAttribute('data-stage')).toBe('full');
    expect(card.textContent).not.toMatch(/\d|%/);
  });

  it('offers a summarized new chat, a blank new chat, then Upgrade, in reading order', () => {
    const onContinueWithSummary = vi.fn();
    const onNewChat = vi.fn();
    const onUpgrade = vi.fn();
    render(
      <ContextWindowFullCard
        state={FREE}
        onContinueWithSummary={onContinueWithSummary}
        onNewChat={onNewChat}
        onUpgrade={onUpgrade}
      />,
    );
    const buttons = screen.getAllByRole('button');
    expect(labels()).toEqual(['New chat with summary', 'New chat', 'Upgrade to continue here']);
    expect(buttons.every((button) => button.getAttribute('type') === 'button')).toBe(true);
    buttons.forEach((button) => fireEvent.click(button));
    expect(onContinueWithSummary).toHaveBeenCalledOnce();
    expect(onNewChat).toHaveBeenCalledOnce();
    expect(onUpgrade).toHaveBeenCalledOnce();
  });

  it('hides Upgrade when no larger plan exists or no handler is given', () => {
    const { rerender } = render(
      <ContextWindowFullCard
        state={{ continueWithSummary: true, showUpgrade: false }}
        onNewChat={vi.fn()}
        onUpgrade={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Upgrade to continue here' })).toBeNull();
    rerender(<ContextWindowFullCard state={FREE} onNewChat={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Upgrade to continue here' })).toBeNull();
  });

  it('offers only the blank new chat when the chat cannot be summarized', () => {
    const { rerender } = render(
      <ContextWindowFullCard
        state={{ continueWithSummary: false, showUpgrade: true, holdsLocalOrOwnKey: true }}
        onContinueWithSummary={vi.fn()}
        onNewChat={vi.fn()}
        onUpgrade={vi.fn()}
      />,
    );
    expect(screen.getByRole('status').textContent).toBe("Full. This chat can't be summarized.");
    expect(labels()).toEqual(['New chat', 'Upgrade to continue here']);
    // A temporary chat keeps nothing derived from it, so it has no summary either.
    rerender(
      <ContextWindowFullCard
        state={{ continueWithSummary: false, showUpgrade: true }}
        onContinueWithSummary={vi.fn()}
        onNewChat={vi.fn()}
        onUpgrade={vi.fn()}
      />,
    );
    expect(screen.getByRole('status').textContent).toBe('This chat is full.');
    expect(labels()).toEqual(['New chat', 'Upgrade to continue here']);
    // No handler, no summarized new chat, whatever the state says.
    rerender(<ContextWindowFullCard state={FREE} onNewChat={vi.fn()} onUpgrade={vi.fn()} />);
    expect(labels()).toEqual(['New chat', 'Upgrade to continue here']);
  });

  it('cannot start the summary twice while the new chat is prepared, and holds the blank one too', () => {
    const onContinueWithSummary = vi.fn();
    const onNewChat = vi.fn();
    render(
      <ContextWindowFullCard
        state={FREE}
        pending
        onContinueWithSummary={onContinueWithSummary}
        onNewChat={onNewChat}
      />,
    );
    const summary = screen.getByRole('button', {
      name: 'New chat with summary',
    }) as HTMLButtonElement;
    expect(summary.disabled).toBe(true);
    expect(summary.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(summary);
    expect(onContinueWithSummary).not.toHaveBeenCalled();
    // A blank chat opened now would be replaced when the summarized chat opens.
    const blank = screen.getByRole('button', { name: 'New chat' }) as HTMLButtonElement;
    expect(blank.disabled).toBe(true);
    fireEvent.click(blank);
    expect(onNewChat).not.toHaveBeenCalled();
  });

  it('keeps the blank new chat usable when no summary is on offer', () => {
    const onNewChat = vi.fn();
    render(
      <ContextWindowFullCard
        state={{ continueWithSummary: false, showUpgrade: false }}
        pending
        onNewChat={onNewChat}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    expect(onNewChat).toHaveBeenCalledOnce();
  });

  it('turns the summary action into Try again after it failed, keeping the same control', () => {
    const props = { state: FREE, onContinueWithSummary: vi.fn(), onNewChat: vi.fn() };
    const { rerender } = render(<ContextWindowFullCard {...props} />);
    const before = screen.getByRole('button', { name: 'New chat with summary' });
    rerender(<ContextWindowFullCard {...props} failed />);
    expect(screen.getByText("Couldn't summarize this chat.")).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBe(before);
    expect(screen.getByRole('button', { name: 'New chat' })).toBeTruthy();
  });

  it('says a chat close to its cap is almost full, with the same choices and a dismiss control', () => {
    const onDismiss = vi.fn();
    render(
      <ContextWindowFullCard
        state={ALMOST}
        onContinueWithSummary={vi.fn()}
        onNewChat={vi.fn()}
        onUpgrade={vi.fn()}
        onDismiss={onDismiss}
      />,
    );
    const card = screen.getByTestId('context-window-full-card');
    expect(card.getAttribute('data-stage')).toBe('almost_full');
    expect(screen.getByRole('status').textContent).toBe('This chat is almost full.');
    expect(card.textContent).not.toMatch(/\d|%/);
    expect(labels()).toEqual([
      'New chat with summary',
      'New chat',
      'Upgrade to continue here',
      'Dismiss',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it('never offers Dismiss on a full chat', () => {
    render(<ContextWindowFullCard state={FREE} onNewChat={vi.fn()} onDismiss={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
  });
});

describe('ContinuedFromHeader', () => {
  it('renders nothing for a chat that continues nothing', () => {
    // The conversation read sends continued_from: null for every ordinary chat.
    const { container, rerender } = render(
      <ContinuedFromHeader
        continuedFrom={null}
        summary="A summary only a continuation has"
        hrefFor={(id) => `/chat/${id}`}
      />,
    );
    expect(container.firstChild).toBeNull();
    expect(screen.queryByTestId('continued-from-header')).toBeNull();
    expect(screen.queryByText('Continued from an earlier chat')).toBeNull();

    rerender(<ContinuedFromHeader continuedFrom={undefined} hrefFor={(id) => `/chat/${id}`} />);
    expect(container.firstChild).toBeNull();
  });

  it('still shows the header for a real continuation and for one whose original was deleted', () => {
    const { rerender } = render(
      <ContinuedFromHeader
        continuedFrom={{ conversationId: 'abc', title: 'Trip plan' }}
        hrefFor={(id) => `/chat/${id}`}
      />,
    );
    expect(screen.getByTestId('continued-from-header').textContent).toBe(
      'Continued from Trip plan',
    );
    rerender(
      <ContinuedFromHeader
        continuedFrom={{ conversationId: null, title: null }}
        hrefFor={(id) => `/chat/${id}`}
      />,
    );
    expect(screen.getByTestId('continued-from-header').textContent).toBe(
      'Continued from an earlier chat',
    );
  });

  it('links back to the original by its title', () => {
    render(
      <ContinuedFromHeader
        continuedFrom={{ conversationId: 'abc', title: 'Trip plan' }}
        hrefFor={(id) => `/chat/${id}`}
      />,
    );
    const link = screen.getByRole('link', { name: 'Trip plan' });
    expect(link.getAttribute('href')).toBe('/chat/abc');
    expect(screen.getByTestId('continued-from-header').textContent).toBe(
      'Continued from Trip plan',
    );
  });

  it.each([null, undefined])(
    'renders nothing for a chat that continues nothing (%s)',
    (continuedFrom) => {
      const { container } = render(
        <ContinuedFromHeader continuedFrom={continuedFrom} hrefFor={(id) => `/chat/${id}`} />,
      );
      expect(container.firstChild).toBeNull();
      expect(screen.queryByText('Continued from an earlier chat')).toBeNull();
    },
  );

  it('shows no link once the original is deleted', () => {
    render(
      <ContinuedFromHeader
        continuedFrom={{ conversationId: null, title: null }}
        hrefFor={(id) => `/chat/${id}`}
      />,
    );
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('Continued from an earlier chat')).toBeTruthy();
  });

  it('keeps the summary readable as plain text under Summary', () => {
    const summary = '<b>not markup</b> The user is planning a trip.';
    const { container } = render(
      <ContinuedFromHeader
        continuedFrom={{ conversationId: 'abc', title: 'Trip plan' }}
        summary={summary}
        hrefFor={(id) => `/chat/${id}`}
      />,
    );
    const disclosure = container.querySelector('details');
    expect(disclosure?.querySelector('summary')?.textContent).toBe('Summary');
    expect(disclosure?.querySelector('b')).toBeNull();
    expect(disclosure?.textContent).toContain(summary);
  });

  it('uses the host link', () => {
    render(
      <ContinuedFromHeader
        continuedFrom={{ conversationId: 'abc', title: 'Trip plan' }}
        hrefFor={(id) => `/chat/${id}`}
        renderLink={({ href, children }) => (
          <a href={href} data-host-link="">
            {children}
          </a>
        )}
      />,
    );
    expect(screen.getByRole('link', { name: 'Trip plan' }).hasAttribute('data-host-link')).toBe(
      true,
    );
  });
});
