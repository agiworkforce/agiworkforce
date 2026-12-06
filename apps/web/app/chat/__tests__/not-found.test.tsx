import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const pathname = vi.hoisted(() => ({ current: '/chat/not-a-conversation' }));

vi.mock('next/navigation', () => ({ usePathname: () => pathname.current }));
vi.mock('@/features/chat/components/WebChatRoot', () => ({
  WebChatRoot: () => <div data-testid="web-chat-root" />,
}));

import ChatNotFound from '../not-found';

// Regression for desktop VQ-4: an address that is not a conversation id rendered
// a bare message with no sidebar, no composer and no way back but one button.
describe('chat not found', () => {
  beforeEach(() => {
    pathname.current = '/chat/not-a-conversation';
  });

  it('keeps the chat shell around an address that is not a conversation id', () => {
    render(<ChatNotFound />);

    expect(screen.getByTestId('web-chat-root')).toBeVisible();
    expect(screen.queryByText('Start a new chat')).toBeNull();
  });

  it('keeps the shell for the all-zero id, which no conversation can have', () => {
    pathname.current = '/chat/00000000-0000-0000-0000-000000000000';
    render(<ChatNotFound />);

    expect(screen.getByTestId('web-chat-root')).toBeVisible();
  });

  it('says so, with 16px text and a filled button, where there is no conversation to load', () => {
    pathname.current = '/chat/projects/missing';
    render(<ChatNotFound />);

    expect(screen.queryByTestId('web-chat-root')).toBeNull();
    expect(screen.getByText('Page not found')).toBeVisible();
    const button = screen.getByRole('link', { name: 'Start a new chat' });
    expect(button).toHaveAttribute('href', '/chat');
    expect(button.style.background).toBe('var(--chat-accent-primary)');
    expect(button.style.border).toBe('');
    expect(button.style.fontSize).toBe('16px');
    expect(screen.getByText(/may have been deleted/).style.fontSize).toBe('16px');
  });
});
