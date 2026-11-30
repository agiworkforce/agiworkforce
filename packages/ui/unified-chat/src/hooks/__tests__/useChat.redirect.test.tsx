import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { getModelMetadataById, listCanonicalModels } from '@agiworkforce/types';
import { useChat } from '../useChat';
import { useChatStore } from '../../stores/chatStore';
import { useFollowUpStore, type AgentRedirect } from '../../queue/followUps';
import { useSettingsStore } from '../../stores/settingsStore';
import { useModelStore } from '../../stores/modelStore';
import { useTierStore } from '../../stores/tierStore';
import { SteerRefusedError } from '../../lib/runtime';
import type { ChatRuntime } from '../../lib/runtime';
import type { ModelInfo } from '../../lib/types';

function sendableModel(): ModelInfo {
  const metadata = listCanonicalModels()
    .map((model) => getModelMetadataById(model.id))
    .find((candidate) => candidate !== undefined);
  if (!metadata) throw new Error('No catalog model available for the redirect tests');
  return {
    id: metadata.id,
    name: metadata.name,
    provider: metadata.provider,
    tier: 'standard',
    supportsThinking: Boolean(metadata.capabilities.thinking),
    supportsVision: Boolean(metadata.capabilities.vision),
    supportsTools: Boolean(metadata.capabilities.tools),
    contextWindow: metadata.contextWindow ?? 128_000,
    isLocal: false,
    isByok: false,
  };
}

function makeRuntime(overrides: Partial<ChatRuntime> = {}): ChatRuntime {
  return {
    sendMessage: vi.fn(async () => {}),
    stopGeneration: vi.fn(),
    createConversation: vi.fn(async () => 'thread-1'),
    deleteConversation: vi.fn(async () => {}),
    renameConversation: vi.fn(async () => {}),
    onStream: () => () => {},
    getPlatform: () => 'web',
    ...overrides,
  };
}

function followUps() {
  return useFollowUpStore.getState().byConversation['thread-1'] ?? [];
}

function sendArgs(content: string, attachments?: File[]) {
  return [content, undefined, undefined, attachments] as unknown as Parameters<
    ReturnType<typeof useChat>['sendMessage']
  >;
}

function redirect(overrides: Partial<AgentRedirect> = {}): AgentRedirect {
  return { active: true, onSteer: vi.fn(async () => {}), ...overrides };
}

function openThread(streaming: boolean) {
  useChatStore.setState({
    activeConversationId: 'thread-1',
    conversations: [
      {
        id: 'thread-1',
        title: 'Agent thread',
        createdAt: '2026-11-30T09:00:00.000Z',
        updatedAt: '2026-11-30T09:00:00.000Z',
        executionMode: 'cloud_managed',
      },
    ],
    messagesByConversation: { 'thread-1': [] },
    isStreaming: streaming,
    streamingConversationIds: streaming ? { 'thread-1': true } : {},
  } as never);
}

beforeEach(() => {
  const model = sendableModel();
  useModelStore.setState({
    models: [model],
    selectedModelId: model.id,
    recentModelIds: [],
    lastRoutingDecision: null,
    thinkingEnabled: false,
  });
  useTierStore.setState({ tier: 'max', currentConversationProvider: null });
  useFollowUpStore.setState({ byConversation: {}, held: {} });
  useSettingsStore.setState({ followUpQueueMode: 'steer' });
  openThread(false);
});

describe('useChat redirect in an agent thread', () => {
  it('steers the active run with a composer send and starts no turn', async () => {
    const runtime = makeRuntime();
    const agentRedirect = redirect();
    const { result } = renderHook(() => useChat(runtime, { redirect: agentRedirect }));

    let taken: ReturnType<typeof result.current.sendMessage> | undefined;
    act(() => {
      taken = result.current.sendMessage(...sendArgs('use the March numbers'));
    });

    expect(taken).toEqual({ started: true });
    expect(agentRedirect.onSteer).toHaveBeenCalledWith('use the March numbers');
    expect(runtime.sendMessage).not.toHaveBeenCalled();
    expect(result.current.isStreaming).toBe(false);
    await waitFor(() => expect(followUps()).toHaveLength(0));
  });

  it('shows the message as steering while the run takes it', async () => {
    let accept: () => void = () => undefined;
    const agentRedirect = redirect({ onSteer: () => new Promise<void>((r) => (accept = r)) });
    const { result } = renderHook(() => useChat(makeRuntime(), { redirect: agentRedirect }));

    act(() => {
      result.current.sendMessage(...sendArgs('and cite sources'));
    });

    expect(followUps()).toMatchObject([{ content: 'and cite sources', state: 'steering' }]);
    await act(async () => accept());
    expect(followUps()).toHaveLength(0);
  });

  it('steers the run, not the chat turn, when the thread is also streaming', async () => {
    openThread(true);
    const steer = vi.fn();
    const runtime = makeRuntime({ steer });
    const agentRedirect = redirect();
    const { result } = renderHook(() => useChat(runtime, { redirect: agentRedirect }));

    act(() => {
      result.current.queueFollowUp(sendArgs('switch to the EU data'));
    });

    expect(agentRedirect.onSteer).toHaveBeenCalledWith('switch to the EU data');
    expect(steer).not.toHaveBeenCalled();
    expect(runtime.sendMessage).not.toHaveBeenCalled();
    await waitFor(() => expect(followUps()).toHaveLength(0));
  });

  it('keeps a refused steer with why, and never sends it as a new turn', async () => {
    const agentRedirect = redirect({
      onSteer: vi.fn(async () => {
        throw new Error('The run just finished.');
      }),
    });
    const runtime = makeRuntime();
    const { result } = renderHook(() => useChat(runtime, { redirect: agentRedirect }));

    act(() => {
      result.current.sendMessage(...sendArgs('one more thing'));
    });

    await waitFor(() => expect(followUps()[0]?.heldReason).toBe('The run just finished.'));
    expect(followUps()[0]).toMatchObject({ content: 'one more thing', state: 'queued' });
    expect(runtime.sendMessage).not.toHaveBeenCalled();
  });

  it('uses the host reason when the steer is refused outright', async () => {
    const agentRedirect = redirect({
      onSteer: vi.fn(async () => {
        throw new SteerRefusedError('A hook blocked this message.');
      }),
    });
    const { result } = renderHook(() => useChat(makeRuntime(), { redirect: agentRedirect }));

    act(() => {
      result.current.sendMessage(...sendArgs('here is the key'));
    });

    await waitFor(() => expect(followUps()[0]?.heldReason).toBe('A hook blocked this message.'));
  });

  it('sends a held message through the run again from Send now', async () => {
    const onSteer = vi
      .fn()
      .mockRejectedValueOnce(new Error('The run just finished.'))
      .mockResolvedValueOnce(undefined);
    const runtime = makeRuntime();
    const { result } = renderHook(() => useChat(runtime, { redirect: redirect({ onSteer }) }));

    act(() => {
      result.current.sendMessage(...sendArgs('one more thing'));
    });
    await waitFor(() => expect(followUps()[0]?.heldReason).toBeDefined());

    act(() => result.current.sendFollowUpNow(followUps()[0]!.id));

    await waitFor(() => expect(onSteer).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(followUps()).toHaveLength(0));
    expect(runtime.sendMessage).not.toHaveBeenCalled();
  });

  it('turns away attachments, which a steer cannot carry, and steers nothing', () => {
    const agentRedirect = redirect();
    const runtime = makeRuntime();
    const { result } = renderHook(() => useChat(runtime, { redirect: agentRedirect }));

    let taken: ReturnType<typeof result.current.sendMessage> | undefined;
    act(() => {
      taken = result.current.sendMessage(
        ...sendArgs('see this', [new File(['x'], 'brief.txt', { type: 'text/plain' })]),
      );
    });

    expect(taken?.started).toBe(false);
    expect(agentRedirect.onSteer).not.toHaveBeenCalled();
    expect(runtime.sendMessage).not.toHaveBeenCalled();
    expect(followUps()).toHaveLength(0);
  });

  it('starts a normal turn when no run is active', async () => {
    const runtime = makeRuntime();
    const agentRedirect = redirect({ active: false });
    const { result } = renderHook(() => useChat(runtime, { redirect: agentRedirect }));

    act(() => {
      result.current.sendMessage(...sendArgs('what changed this week?'));
    });

    await waitFor(() => expect(runtime.sendMessage).toHaveBeenCalledTimes(1));
    expect(agentRedirect.onSteer).not.toHaveBeenCalled();
  });
});

describe('useChat in a plain chat', () => {
  it('starts a turn exactly as before', async () => {
    const runtime = makeRuntime();
    const { result } = renderHook(() => useChat(runtime));

    act(() => {
      result.current.sendMessage(...sendArgs('hello'));
    });

    await waitFor(() => expect(runtime.sendMessage).toHaveBeenCalledTimes(1));
    expect(followUps()).toHaveLength(0);
  });

  it('still steers the chat turn through the runtime while it streams', async () => {
    openThread(true);
    const steer = vi.fn(async (_id: string, content: string) => ({ id: 'steer-1', content }));
    const { result } = renderHook(() => useChat(makeRuntime({ steer })));

    act(() => {
      result.current.queueFollowUp(sendArgs('use tabs'));
    });

    expect(steer).toHaveBeenCalledWith('thread-1', 'use tabs');
    await waitFor(() => expect(followUps()[0]?.steerId).toBe('steer-1'));
  });
});
