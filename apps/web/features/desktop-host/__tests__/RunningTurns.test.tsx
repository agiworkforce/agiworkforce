import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEVICE_STEP_TOOLS, type HostRunningTurns } from '@agiworkforce/local-runtime-contract';
import { PHONE_STEP_TOOLS } from '@agiworkforce/types';
import { useChatStore } from '@shared/stores/web-chat-store';
import { reportRunningTurns } from '@shared/lib/running-turns';
import { closeServerTurns, openServerTurns } from '@shared/lib/server-turns';
import { hostBridgeStub } from '@/test/host-bridge-stub';
import { useRunningTurns } from '../hooks/use-running-turns';

type ChatMessage = ReturnType<typeof useChatStore.getState>['messages'][number];

function reply(conversationId: string, tool: string, onOtherDevice = false): ChatMessage {
  return {
    id: `reply-${conversationId}`,
    conversationId,
    role: 'assistant',
    content: '',
    metadata: { tools: [{ id: 't1', name: tool, status: 'running', onOtherDevice }] },
  } as unknown as ChatMessage;
}

beforeEach(() => openServerTurns(null));

afterEach(() => {
  closeServerTurns();
  act(() => {
    useChatStore.setState({
      streamingConversationIds: [],
      loadingConversationIds: [],
      messagesByConversation: {},
    });
    reportRunningTurns('images', []);
  });
});

describe('what the page tells the shell it has working', () => {
  it('says nothing is working when it opens, then each change, once', () => {
    const setRunningTurns = vi.fn<(turns: HostRunningTurns) => void>();
    const host = hostBridgeStub({ setRunningTurns });
    renderHook(() => useRunningTurns(host));
    expect(setRunningTurns.mock.calls).toEqual([[{ running: [], onThisComputer: [] }]]);

    act(() => {
      useChatStore.setState({
        streamingConversationIds: ['a'],
        loadingConversationIds: ['a', 'b'],
      });
      useChatStore.setState({ messagesByConversation: {} });
      reportRunningTurns('images', ['b', 'c']);
    });
    expect(setRunningTurns).toHaveBeenLastCalledWith({
      running: ['a', 'b', 'c'],
      onThisComputer: [],
    });
    expect(setRunningTurns).toHaveBeenCalledTimes(3);
  });

  it('names a turn that uses this computer, and not one that uses another device or none', () => {
    const setRunningTurns = vi.fn<(turns: HostRunningTurns) => void>();
    const host = hostBridgeStub({ setRunningTurns });
    renderHook(() => useRunningTurns(host));

    act(() => {
      useChatStore.setState({
        streamingConversationIds: ['here', 'cloud', 'phone', 'studio'],
        messagesByConversation: {
          here: [reply('here', DEVICE_STEP_TOOLS[0])],
          cloud: [reply('cloud', 'web_search')],
          phone: [reply('phone', PHONE_STEP_TOOLS[0])],
          studio: [reply('studio', DEVICE_STEP_TOOLS[0], true)],
        },
      });
    });
    expect(setRunningTurns).toHaveBeenLastCalledWith({
      running: ['here', 'cloud', 'phone', 'studio'],
      onThisComputer: ['here'],
    });
  });

  it('works in a shell that does not ask', () => {
    const host = hostBridgeStub();
    expect(() => renderHook(() => useRunningTurns(host))).not.toThrow();
  });
});
