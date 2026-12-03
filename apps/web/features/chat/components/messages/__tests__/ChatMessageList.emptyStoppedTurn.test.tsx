import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ChatMessage } from '@agiworkforce/unified-chat';
import { ChatMessageList } from '../ChatMessageList';

function stoppedTurn(content: string): ChatMessage[] {
  return [
    {
      id: 'user-1',
      role: 'user',
      content: 'Why does the sky look blue?',
      createdAt: new Date(Date.now() - 120_000).toISOString(),
    },
    {
      id: 'assistant-1',
      role: 'assistant',
      content,
      createdAt: new Date(Date.now() - 60_000).toISOString(),
      metadata: { finishReason: 'stopped' },
    },
  ] as unknown as ChatMessage[];
}

describe('a turn the person stopped', () => {
  it('offers Try again when it was stopped before any text arrived', () => {
    const onRegenerate = vi.fn();
    render(
      <ChatMessageList
        messages={stoppedTurn('')}
        onRegenerate={onRegenerate}
        conversationId="conversation-1"
      />,
    );

    expect(screen.getByText(/Response stopped\./i, { ignore: '[role="status"]' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRegenerate).toHaveBeenCalledWith('assistant-1');
  });

  it('keeps the plain notice when there is text to keep', () => {
    render(
      <ChatMessageList
        messages={stoppedTurn('Shorter wavelengths scatter more.')}
        onRegenerate={vi.fn()}
        conversationId="conversation-1"
      />,
    );

    expect(screen.getByText(/Response stopped\./i, { ignore: '[role="status"]' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});

type ReadonlyIdentityModule = typeof import('@/lib/identity/useSessionSnapshot');
vi.mock('@/lib/identity/useSessionSnapshot', async (original) => {
  const lifetime = { isCurrent: () => true };
  const capture = () => lifetime;
  return {
    ...(await original<ReadonlyIdentityModule>()),
    useReadonlyIdentityLifetime: () => capture,
    useSessionSnapshot: () => () => null,
  };
});
