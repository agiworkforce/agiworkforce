import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ChatMessage } from '@agiworkforce/unified-chat';
import { ChatMessageList } from '../ChatMessageList';

const CUT_ANSWER = 'The brief covers onboarding, billing and **Notification';

function finishedTurn(finishReason: string | undefined): ChatMessage[] {
  return [
    {
      id: 'user-1',
      role: 'user',
      content: 'Write the full design brief.',
      createdAt: new Date(Date.now() - 120_000).toISOString(),
    },
    {
      id: 'assistant-1',
      role: 'assistant',
      content: CUT_ANSWER,
      createdAt: new Date(Date.now() - 60_000).toISOString(),
      metadata: finishReason ? { finishReason } : {},
    },
  ] as unknown as ChatMessage[];
}

function renderTranscript(messages: ChatMessage[], onContinue = vi.fn()) {
  render(
    <ChatMessageList
      messages={messages}
      onRegenerate={vi.fn()}
      onContinue={onContinue}
      conversationId="conversation-1"
    />,
  );
  return onContinue;
}

describe('an answer cut at the output length limit', () => {
  it('says so in one line and offers Continue as the notice action', () => {
    const onContinue = renderTranscript(finishedTurn('length'));

    expect(screen.getByText('Length limit reached.')).toBeTruthy();
    const continueButton = screen.getByRole('button', {
      name: 'Continue generating this response',
    });
    expect(
      screen.getAllByRole('button', { name: 'Continue generating this response' }),
    ).toHaveLength(1);
    fireEvent.click(continueButton);
    expect(onContinue).toHaveBeenCalledWith('assistant-1');
  });

  it('reads the Anthropic spelling of the limit the same way', () => {
    renderTranscript(finishedTurn('max_tokens'));
    expect(screen.getByText('Length limit reached.')).toBeTruthy();
  });

  it('shows no closing markers in the answer text', () => {
    renderTranscript(finishedTurn('length'));
    expect(screen.queryByText(/\*\*Notification/)).toBeNull();
  });
});

describe('an answer continuable for another reason', () => {
  it('keeps the plain Continue generating button without the length notice', () => {
    renderTranscript(finishedTurn('pause_turn'));
    expect(screen.queryByText('Length limit reached.')).toBeNull();
    expect(screen.getByText('Continue generating')).toBeTruthy();
  });
});

describe('an answer Continue has finished', () => {
  it('shows neither the notice nor Continue', () => {
    renderTranscript(finishedTurn('stop'));
    expect(screen.queryByText('Length limit reached.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Continue generating this response' })).toBeNull();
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
