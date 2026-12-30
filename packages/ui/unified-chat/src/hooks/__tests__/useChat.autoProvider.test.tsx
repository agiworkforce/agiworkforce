import { act, renderHook, waitFor } from '@testing-library/react';
import { AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS } from '@agiworkforce/compliance';
import { getModelMetadataById } from '@agiworkforce/types';
import { describe, expect, it, vi } from 'vitest';
import type { ChatRuntime, SendMessageOptions } from '../../lib/runtime';
import { useChatStore } from '../../stores/chatStore';
import { CLOUD_FALLBACK_MODELS, useModelStore } from '../../stores/modelStore';
import { useTierStore } from '../../stores/tierStore';
import { useChat } from '../useChat';

describe('useChat, Auto on managed cloud', () => {
  it('never settles on a provider the person has to turn on by name', async () => {
    const auto = CLOUD_FALLBACK_MODELS.find(({ id }) => id === 'auto');
    if (!auto) throw new Error('the shared picker offers no Auto row');
    useChatStore.setState({
      activeConversationId: 'conv-auto',
      conversations: [
        {
          id: 'conv-auto',
          title: 'Auto',
          createdAt: '2026-08-01T00:00:00.000Z',
          updatedAt: '2026-08-01T00:00:00.000Z',
          executionMode: 'cloud_managed',
        },
      ],
      messagesByConversation: { 'conv-auto': [] },
      isStreaming: false,
      streamingConversationIds: {},
      activeMode: null,
      webSearchEnabled: false,
    } as never);
    useModelStore.setState({
      models: [auto],
      selectedModelId: auto.id,
      recentModelIds: [],
      lastRoutingDecision: null,
    });
    useTierStore.setState({ tier: 'premium', currentConversationProvider: null });
    const sendMessage = vi.fn(
      async (_conversationId: string, _content: string, _options?: SendMessageOptions) => {},
    );
    const runtime: ChatRuntime = {
      sendMessage,
      stopGeneration: vi.fn(),
      createConversation: vi.fn(async () => 'conv-auto'),
      deleteConversation: vi.fn(async () => {}),
      renameConversation: vi.fn(async () => {}),
      getPlatform: () => 'desktop',
    };
    const { result } = renderHook(() => useChat(runtime, { surfaceId: 'auto-provider' }));

    act(() =>
      result.current.sendMessage('Prove step by step that the square root of two is irrational.'),
    );

    await waitFor(() => expect(sendMessage).toHaveBeenCalledOnce());
    const routed = useModelStore.getState().lastRoutingDecision;
    expect(routed?.taskType).toBe('reasoning');
    const owner = getModelMetadataById(routed?.routedModelId ?? '')?.provider ?? '';
    expect(owner).not.toBe('');
    expect(AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS.has(owner)).toBe(false);
  });
});
