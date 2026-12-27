import { render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@features/chat/pages/WebChatPage', () => new Promise(() => {}));
vi.mock('@features/chat/hooks/use-new-chat', () => ({ useNewChatEntry: () => undefined }));
vi.mock('@shared/components/layout/WebAppShell', () => ({
  CONTENT_OVERLAY_ROOT_ID: 'overlay',
  WebAppShell: ({ children }: { children: ReactNode }) => (
    <div data-testid="shell">
      <nav aria-label="Chat history" />
      {children}
    </div>
  ),
}));

import { WebChatRoot } from '../WebChatRoot';

describe('while the code of the chat is on its way', () => {
  it('keeps the list beside the wait', async () => {
    render(<WebChatRoot />);

    const shell = await screen.findByTestId('shell');
    expect(within(shell).getByRole('navigation', { name: 'Chat history' })).toBeInTheDocument();
    expect(within(shell).getByRole('status', { name: 'Loading chat' })).toBeInTheDocument();
  });

  it('shows no list in a small window, which has none', async () => {
    render(<WebChatRoot compact />);

    expect(await screen.findByLabelText('Loading chat')).toBeInTheDocument();
    expect(screen.queryByTestId('shell')).toBeNull();
  });
});
