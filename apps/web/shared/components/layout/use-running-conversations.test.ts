import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ask = vi.hoisted(() => vi.fn());
vi.mock('@/lib/hooks/inFlightTurnRecovery', async (importOriginal) => ({
  ...(await importOriginal<InFlightTurnRecoveryModule>()),
  askWhetherTurnIsRunning: ask,
}));

import { useChatStore, type Conversation } from '@shared/stores/web-chat-store';
import { useRunningConversationIds } from './use-running-conversations';

type InFlightTurnRecoveryModule = typeof import('@/lib/hooks/inFlightTurnRecovery');

const chat = (id: string, isAnswering?: boolean): Conversation =>
  ({ id, title: id, ...(isAnswering ? { isAnswering } : {}) }) as Conversation;

beforeEach(() => {
  ask.mockReset();
  useChatStore.setState({
    conversations: [chat('closed', true), chat('idle')],
    streamingConversationIds: ['here'],
    loadingConversationIds: [],
  });
});

describe('the chats marked as running', () => {
  it('include one whose page was closed, until the server says that it ended', async () => {
    ask.mockResolvedValueOnce({ verdict: 'running', verified: true });
    vi.useFakeTimers();
    try {
      const { result } = renderHook(() => useRunningConversationIds());
      expect([...result.current].sort()).toEqual(['closed', 'here']);
      await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
      expect(result.current.has('closed')).toBe(true);

      ask.mockResolvedValue({ verdict: 'idle', verified: true });
      await act(async () => void (await vi.advanceTimersByTimeAsync(5_000)));
      expect([...result.current]).toEqual(['here']);
      expect(ask).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keep an answer the server could not be asked about', async () => {
    ask.mockResolvedValue({ verdict: 'idle', verified: false });
    const { result } = renderHook(() => useRunningConversationIds());
    await waitFor(() => expect(ask).toHaveBeenCalledWith('closed', expect.any(AbortSignal)));
    expect(result.current.has('closed')).toBe(true);
  });

  it('keep it when the chat is opened, which reads the chat without that mark', () => {
    useChatStore.getState().upsertConversation(chat('closed'));
    expect(useChatStore.getState().conversations[0]?.isAnswering).toBe(true);
  });
});
