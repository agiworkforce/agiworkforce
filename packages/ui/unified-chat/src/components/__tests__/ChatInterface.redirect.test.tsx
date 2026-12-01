import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getModelMetadataById, listCanonicalModels } from '@agiworkforce/types';
import { ChatInterface } from '../ChatInterface';
import { useChatStore } from '../../stores/chatStore';
import { useModelStore } from '../../stores/modelStore';
import { useTierStore } from '../../stores/tierStore';
import { useFollowUpStore, type AgentRedirect } from '../../queue/followUps';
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

function makeRuntime(): ChatRuntime {
  return {
    sendMessage: vi.fn(async () => undefined),
    stopGeneration: vi.fn(),
    createConversation: vi.fn(async () => 'thread-1'),
    deleteConversation: vi.fn(async () => undefined),
    renameConversation: vi.fn(async () => undefined),
    onStream: () => () => {},
    getPlatform: () => 'web',
  };
}

function renderThread(runtime: ChatRuntime, agentRedirect?: AgentRedirect) {
  return render(
    <ChatInterface
      runtime={runtime}
      sidebarSlot={null}
      enableShortcuts={false}
      enableSearchOverlay={false}
      agentRedirect={agentRedirect}
    />,
  );
}

function send(text: string) {
  const textarea = screen.getByRole('textbox');
  fireEvent.change(textarea, { target: { value: text } });
  fireEvent.keyDown(textarea, { key: 'Enter' });
}

describe('ChatInterface redirect', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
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
    useChatStore.setState({
      activeConversationId: 'thread-1',
      conversations: [
        {
          id: 'thread-1',
          title: 'Agent thread',
          createdAt: '2026-11-30T09:00:00.000Z',
          updatedAt: '2026-11-30T09:00:00.000Z',
          pinned: false,
          executionMode: 'cloud_managed',
        },
      ],
      messagesByConversation: { 'thread-1': [] },
      isStreaming: false,
      streamingConversationIds: {},
    } as never);
  });
  afterEach(cleanup);

  it('steers the active run from the composer and starts no turn', async () => {
    const runtime = makeRuntime();
    const onSteer = vi.fn(async () => undefined);
    renderThread(runtime, { active: true, onSteer });

    send('use the March numbers');

    await waitFor(() => expect(onSteer).toHaveBeenCalledWith('use the March numbers'));
    expect(runtime.sendMessage).not.toHaveBeenCalled();
  });

  it('shows what the run holds and has not read yet', () => {
    renderThread(makeRuntime(), {
      active: true,
      onSteer: vi.fn(),
      pendingSteers: [{ id: 'steer-1', text: 'and cite sources' }],
    });

    expect(screen.getByText('and cite sources')).toBeTruthy();
    expect(screen.getByText('Steering')).toBeTruthy();
  });

  it('sends a normal turn when the run is not active', async () => {
    const runtime = makeRuntime();
    const onSteer = vi.fn();
    renderThread(runtime, { active: false, onSteer });

    send('what changed this week?');

    await waitFor(() => expect(runtime.sendMessage).toHaveBeenCalledTimes(1));
    expect(onSteer).not.toHaveBeenCalled();
  });

  it('sends a normal turn in a plain chat', async () => {
    const runtime = makeRuntime();
    renderThread(runtime);

    send('hello');

    await waitFor(() => expect(runtime.sendMessage).toHaveBeenCalledTimes(1));
  });
});
