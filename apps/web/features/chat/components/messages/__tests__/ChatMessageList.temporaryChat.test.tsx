import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ChatMessage } from '@agiworkforce/unified-chat';

import { ChatMessageList } from '../ChatMessageList';

const transcript = [
  {
    id: 'user-1',
    role: 'user',
    content: 'Plan a weekend trip.',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'assistant-1',
    role: 'assistant',
    content: 'Here is a two day plan with a museum and a hike.',
    createdAt: new Date().toISOString(),
  },
] as unknown as ChatMessage[];

function renderList(temporaryChat: boolean) {
  return render(
    <ChatMessageList
      messages={transcript}
      onRegenerate={vi.fn()}
      onReact={vi.fn()}
      onPin={vi.fn()}
      onBranch={vi.fn()}
      temporaryChat={temporaryChat}
    />,
  );
}

describe('message actions in a temporary chat', () => {
  it('drops the actions when an open chat becomes temporary', async () => {
    const props = {
      messages: transcript,
      onRegenerate: vi.fn(),
      onReact: vi.fn(),
      onPin: vi.fn(),
      onBranch: vi.fn(),
    };
    const { rerender } = render(<ChatMessageList {...props} temporaryChat={false} />);
    expect(await screen.findByRole('button', { name: 'Good response' })).toBeInTheDocument();
    rerender(<ChatMessageList {...props} temporaryChat />);
    expect(screen.queryByRole('button', { name: 'Good response' })).toBeNull();
  });

  it('offers rating, pinning and branching in a saved chat', async () => {
    renderList(false);
    expect(await screen.findByRole('button', { name: 'Good response' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Branch conversation from here' }),
    ).toBeInTheDocument();
    const menus = screen.getAllByRole('button', { name: 'More message actions' });
    await userEvent.click(menus[menus.length - 1]!);
    expect(
      await screen.findByRole('menuitemcheckbox', { name: 'Pin message' }),
    ).toBeInTheDocument();
  });

  it('leaves out the actions a temporary chat has no server rows for', async () => {
    renderList(true);
    await screen.findByText(/two day plan/);
    expect(screen.queryByRole('button', { name: 'Good response' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Bad response' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Branch conversation from here' })).toBeNull();
    const menus = screen.getAllByRole('button', { name: 'More message actions' });
    await userEvent.click(menus[menus.length - 1]!);
    expect(screen.queryByRole('menuitemcheckbox', { name: 'Pin message' })).toBeNull();
  });
});

type ReadonlyIdentityModule = typeof import('@/lib/identity/useSessionSnapshot');
vi.mock('@/lib/identity/useSessionSnapshot', async (importOriginal) => {
  const lifetime = { isCurrent: () => true };
  const capture = () => lifetime;
  return {
    ...(await importOriginal<ReadonlyIdentityModule>()),
    useReadonlyIdentityLifetime: () => capture,
    useSessionSnapshot: () => () => null,
  };
});
