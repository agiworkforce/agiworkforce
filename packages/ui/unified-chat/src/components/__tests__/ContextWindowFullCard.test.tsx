import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ContextWindowFullCard } from '../ContextWindowFullCard';
import { ContinuedFromHeader } from '../ContinuedFromHeader';

const FREE = { continueWithSummary: true, showUpgrade: true };

describe('ContextWindowFullCard', () => {
  it('announces its sentence once, politely, and names the card by it', () => {
    render(<ContextWindowFullCard state={FREE} onNewChat={vi.fn()} onUpgrade={vi.fn()} />);
    const sentence = 'This chat is full.';
    expect(screen.getByRole('status').textContent).toBe(sentence);
    const card = screen.getByTestId('context-window-full-card');
    expect(card.getAttribute('role')).toBeNull();
    expect(card.textContent).not.toMatch(/\d|%/);
  });

  it('offers New chat then Upgrade as native buttons in reading order', () => {
    const onNewChat = vi.fn();
    const onUpgrade = vi.fn();
    render(<ContextWindowFullCard state={FREE} onNewChat={onNewChat} onUpgrade={onUpgrade} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual(['New chat', 'Upgrade']);
    expect(buttons.every((button) => button.getAttribute('type') === 'button')).toBe(true);
    fireEvent.click(buttons[0]!);
    fireEvent.click(buttons[1]!);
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
    expect(screen.queryByRole('button', { name: 'Upgrade' })).toBeNull();
    rerender(<ContextWindowFullCard state={FREE} onNewChat={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Upgrade' })).toBeNull();
  });

  it('shows the reason and no New chat for a chat holding Local or own-key messages', () => {
    const onNewChat = vi.fn();
    render(
      <ContextWindowFullCard
        state={{ continueWithSummary: false, showUpgrade: true, holdsLocalOrOwnKey: true }}
        onNewChat={onNewChat}
        onUpgrade={vi.fn()}
      />,
    );
    expect(screen.getByRole('status').textContent).toBe("Full. This chat can't be summarized.");
    expect(screen.queryByRole('button', { name: 'New chat' })).toBeNull();
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Upgrade']);
  });

  it('cannot be pressed twice while the new chat is prepared', () => {
    const onNewChat = vi.fn();
    render(<ContextWindowFullCard state={FREE} pending onNewChat={onNewChat} />);
    const newChat = screen.getByRole('button', { name: 'New chat' }) as HTMLButtonElement;
    expect(newChat.disabled).toBe(true);
    expect(newChat.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(newChat);
    expect(onNewChat).not.toHaveBeenCalled();
  });

  it('turns New chat into Try again after the summary failed, keeping the same control', () => {
    const { rerender } = render(<ContextWindowFullCard state={FREE} onNewChat={vi.fn()} />);
    const before = screen.getByRole('button', { name: 'New chat' });
    rerender(<ContextWindowFullCard state={FREE} failed onNewChat={vi.fn()} />);
    expect(screen.getByText("Couldn't summarize this chat.")).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBe(before);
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
