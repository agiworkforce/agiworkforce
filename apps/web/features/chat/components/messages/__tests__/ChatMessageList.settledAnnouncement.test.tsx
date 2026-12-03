import { describe, expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/react';
import type { ChatMessage } from '@agiworkforce/unified-chat';
import { useChatStore } from '@shared/stores/web-chat-store';
import { ChatMessageList } from '../ChatMessageList';
type TtsModule = typeof import('@/lib/hooks/useTTS');

vi.mock('@/lib/hooks/useTTS', async (importOriginal) => ({
  ...(await importOriginal<TtsModule>()),
  useTTS: () => ({ isSpeaking: false, isSupported: true, speak: vi.fn(), stop: vi.fn() }),
}));

const userOnly = [
  { id: 'user-1', role: 'user', content: 'build a page', createdAt: new Date().toISOString() },
] as unknown as ChatMessage[];

const withArtifactAnswer = [
  ...userOnly,
  {
    id: 'assistant-1',
    role: 'assistant',
    content: '',
    createdAt: new Date().toISOString(),
    metadata: {
      artifacts: [{ id: 'artifact-1', type: 'html', title: 'Page', content: '<p>x</p>' }],
    },
  },
] as unknown as ChatMessage[];

function announcer(container: HTMLElement) {
  return container.querySelector('[data-testid="chat-message-list"] > [role="status"]');
}

describe('what a screen reader hears when a conversation opens and a turn settles', () => {
  it('stays silent when a conversation opens on a question whose turn is not running here', () => {
    useChatStore.getState().reset();
    const { container } = render(
      <ChatMessageList messages={userOnly} isLoading={false} conversationId="conversation-1" />,
    );
    expect(announcer(container)?.textContent).toBe('');
  });

  it('corrects a missing-response notice once the finished answer arrives', () => {
    useChatStore.getState().reset();
    const { container, rerender } = render(
      <ChatMessageList messages={userOnly} isLoading conversationId="conversation-1" />,
    );
    act(() => {
      rerender(
        <ChatMessageList messages={userOnly} isLoading={false} conversationId="conversation-1" />,
      );
    });
    expect(announcer(container)?.textContent).toBe('No response was generated');
    act(() => {
      rerender(
        <ChatMessageList
          messages={withArtifactAnswer}
          isLoading={false}
          conversationId="conversation-1"
        />,
      );
    });
    expect(announcer(container)?.textContent).toBe('Response complete');
  });
});
