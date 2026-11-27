import { describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import type { ChatMessage } from '@agiworkforce/unified-chat';
import { ChatMessageList } from '../ChatMessageList';

const ANSWER = 'Shorter wavelengths scatter more strongly than longer ones.';

function turn(overrides: Partial<ChatMessage>): ChatMessage[] {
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
      content: ANSWER,
      createdAt: new Date(Date.now() - 60_000).toISOString(),
      ...overrides,
    },
  ] as unknown as ChatMessage[];
}

describe('what a screen reader hears after the person presses Stop', () => {
  it('announces the visible notice words and nothing else from the list', () => {
    const props = { onRegenerate: vi.fn(), conversationId: 'conversation-1' };
    const { container, rerender } = render(
      <ChatMessageList
        {...props}
        isLoading
        messages={turn({ isStreaming: true, metadata: {} } as Partial<ChatMessage>)}
      />,
    );

    act(() => {
      rerender(
        <ChatMessageList
          {...props}
          isLoading={false}
          messages={turn({
            isStreaming: false,
            metadata: { finishReason: 'stopped' },
          } as Partial<ChatMessage>)}
        />,
      );
    });

    const visible = screen.getByText('Response stopped.', { ignore: '[role="status"]' });
    const announcer = container.querySelector(
      '[data-testid="chat-message-list"] > [role="status"]',
    );

    expect(announcer?.textContent).toBe(visible.textContent);
    expect(announcer?.textContent).toBe('Response stopped.');

    const liveTexts = Array.from(
      container.querySelectorAll('[aria-live="polite"], [role="status"]'),
    ).map((node) => node.textContent?.trim() ?? '');
    expect(liveTexts.filter(Boolean)).toEqual(['Response stopped.']);
    expect(liveTexts.join(' ')).not.toContain(ANSWER);
  });

  it('keeps announcing the stop through its own timeline for an older stopped turn', () => {
    const stoppedWithWork = {
      id: 'assistant-1',
      role: 'assistant',
      content: ANSWER,
      createdAt: new Date(Date.now() - 90_000).toISOString(),
      metadata: { finishReason: 'stopped', agentActivity: stoppedActivity() },
    };
    const messages = [
      { id: 'user-1', role: 'user', content: 'Why is the sky blue?' },
      stoppedWithWork,
      { id: 'user-2', role: 'user', content: 'And sunsets?' },
      {
        id: 'assistant-2',
        role: 'assistant',
        content: 'Light travels through more air.',
        createdAt: new Date(Date.now() - 30_000).toISOString(),
      },
    ] as unknown as ChatMessage[];

    const { container } = render(
      <ChatMessageList messages={messages} conversationId="conversation-1" />,
    );

    const liveTexts = Array.from(container.querySelectorAll('[aria-live="polite"]')).map(
      (node) => node.textContent?.trim() ?? '',
    );
    expect(liveTexts).toContain('Agent activity stopped');
  });

  it('does not silence the timeline or drop the tail when the list announces a failure', () => {
    const messages = [
      { id: 'user-1', role: 'user', content: 'Why is the sky blue?' },
      {
        id: 'assistant-1',
        role: 'assistant',
        content: ANSWER,
        createdAt: new Date(Date.now() - 30_000).toISOString(),
        metadata: {
          finishReason: 'stopped',
          agentActivity: { ...stoppedActivity(), status: 'failed' },
        },
      },
    ] as unknown as ChatMessage[];

    const { container } = render(
      <ChatMessageList messages={messages} conversationId="conversation-1" />,
    );

    const listRegion = container.querySelector(
      '[data-testid="chat-message-list"] > [role="status"]',
    );
    expect(listRegion?.textContent).toBe('Response failed');
    const liveTexts = Array.from(container.querySelectorAll('[aria-live="polite"]')).map(
      (node) => node.textContent?.trim() ?? '',
    );
    expect(liveTexts).not.toContain('Response stopped.');
    expect(liveTexts.filter((text) => text === '')).toEqual([]);
  });
});

function stoppedActivity() {
  return {
    schemaVersion: 1,
    sessionId: 'conversation-1',
    turnId: 'assistant-1',
    lastSequence: 2,
    status: 'cancelled',
    startedAtMs: 1_000,
    updatedAtMs: 1_500,
    completedAtMs: 1_500,
    entries: [
      {
        kind: 'tool',
        id: 'tool:call-1',
        toolCallId: 'call-1',
        name: 'web_search',
        summary: 'Searched the web',
        status: 'completed',
        startedAtMs: 1_050,
        completedAtMs: 1_200,
      },
    ],
  };
}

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
