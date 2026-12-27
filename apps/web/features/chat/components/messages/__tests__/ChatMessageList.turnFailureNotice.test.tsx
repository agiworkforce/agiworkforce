import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import type { ChatMessage } from '@agiworkforce/unified-chat';
import { FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS } from '@agiworkforce/unified-chat/follow-ups';
import { ChatMessageList } from '../ChatMessageList';

const GENERIC_NOTICE = /returned no response for this turn|this message was not answered/i;

function trailingUserTurn(ageMs: number): ChatMessage[] {
  return [
    {
      id: 'user-1',
      role: 'user',
      content: 'Reply with two short sentences about why the sky looks blue.',
      createdAt: new Date(Date.now() - ageMs).toISOString(),
    },
  ] as unknown as ChatMessage[];
}

function answeredTurn(): ChatMessage[] {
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
      content: 'Shorter wavelengths scatter more, so the sky reads blue from the ground.',
      createdAt: new Date(Date.now() - 60_000).toISOString(),
      metadata: { truncated: true },
    },
  ] as unknown as ChatMessage[];
}

function renderTranscript(props: { messages: ChatMessage[]; turnErrorActive?: boolean }) {
  return render(
    <ChatMessageList
      messages={props.messages}
      onRegenerate={vi.fn()}
      onSendMessage={vi.fn()}
      turnErrorActive={props.turnErrorActive}
    />,
  );
}

describe('transcript turn-failure notice', () => {
  it('leaves the failed turn to the notice above the composer', () => {
    renderTranscript({ messages: trailingUserTurn(120_000), turnErrorActive: true });

    expect(screen.queryByText(GENERIC_NOTICE)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Retry this turn' })).toBeNull();
  });

  it('says nothing of its own once the grace period lapses', () => {
    renderTranscript({ messages: trailingUserTurn(120_000) });

    expect(screen.queryByText(GENERIC_NOTICE)).toBeNull();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('leads from a refusal to the chat that is running', () => {
    const running = '0190a000-0000-4000-8000-0000000000c1';
    const [question, answer] = answeredTurn();
    renderTranscript({
      messages: [
        question!,
        {
          ...answer!,
          content: 'Error: Your plan allows 1 response at a time.',
          error: true,
          metadata: {
            errorCode: 'concurrent_turn_limit_reached',
            runningChat: { conversationId: running },
          },
        } as typeof answer & object,
      ],
    });
    expect(screen.getByRole('link', { name: 'Open that chat' })).toHaveAttribute(
      'href',
      `/chat/${running}`,
    );
  });

  it('offers follow-up questions on a turn no notice owns', async () => {
    vi.useFakeTimers();
    renderTranscript({ messages: answeredTurn() });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS);
    });

    expect(screen.queryByTestId('follow-up-suggestions-shell')).not.toBeNull();
  });

  it('offers no follow-up questions while the turn error notice is on screen', () => {
    renderTranscript({ messages: answeredTurn(), turnErrorActive: true });

    expect(screen.queryByTestId('follow-up-suggestions-shell')).toBeNull();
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
