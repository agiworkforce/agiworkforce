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

const messages = [
  { id: 'user-1', role: 'user', content: 'hello', createdAt: new Date().toISOString() },
] as unknown as ChatMessage[];

function announcer(container: HTMLElement) {
  return container.querySelector('[data-testid="chat-message-list"] > [role="status"]');
}

function settleTurn() {
  const { container, rerender } = render(
    <ChatMessageList messages={messages} isLoading conversationId="conversation-1" />,
  );
  act(() => {
    rerender(
      <ChatMessageList messages={messages} isLoading={false} conversationId="conversation-1" />,
    );
  });
  return container;
}

describe('what a screen reader hears when an account-wide block refused the turn', () => {
  it('says nothing about a missing response, because the composer notice carries the refusal', () => {
    useChatStore.getState().reset();
    useChatStore.getState().setAccountUsageBlock({
      feature: 'token_cap',
      requiredTier: 'premium',
      reason: "Your plan's billing period ended and has not renewed yet.",
      recoveryAction: 'contact_support',
      showUpgradeCta: true,
    });

    expect(announcer(settleTurn())?.textContent).toBe('');
  });

  it('still announces a turn that ended without a reply when no block is set', () => {
    clearAccountBlock();
    expect(announcer(settleTurn())?.textContent).toBe('No response was generated');
  });
});

function clearAccountBlock() {
  useChatStore.getState().reset();
  useChatStore.getState().setAccountUsageBlock(null);
}
