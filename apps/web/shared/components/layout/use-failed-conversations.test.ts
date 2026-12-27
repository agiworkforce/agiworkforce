import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useChatStore, type Message } from '@shared/stores/web-chat-store';
import { useFailedConversationIds } from './use-failed-conversations';

const message = (id: string, more: Partial<Message> = {}): Message => ({
  id,
  role: 'assistant',
  content: '',
  createdAt: new Date(0).toISOString(),
  ...more,
});

describe('the chats whose last answer failed', () => {
  beforeEach(() => useChatStore.setState({ messagesByConversation: {} }));

  it('names a chat only while the failed answer is its last message', () => {
    const { result } = renderHook(() => useFailedConversationIds());
    expect([...result.current]).toEqual([]);

    act(() =>
      useChatStore.setState({
        messagesByConversation: {
          a: [message('1'), message('2', { error: true })],
          b: [message('3', { error: true }), message('4')],
          c: [],
        },
      }),
    );
    expect([...result.current]).toEqual(['a']);
  });

  it('stays the same set while an answer is written elsewhere', () => {
    const failed = { a: [message('1', { error: true })] };
    act(() => useChatStore.setState({ messagesByConversation: failed }));
    const { result } = renderHook(() => useFailedConversationIds());
    const before = result.current;
    act(() => useChatStore.setState({ messagesByConversation: { ...failed, b: [message('2')] } }));
    expect(result.current).toBe(before);
  });
});
