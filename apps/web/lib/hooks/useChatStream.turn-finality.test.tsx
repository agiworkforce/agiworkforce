import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useChatStore, selectIsConversationStreaming } from '@shared/stores/web-chat-store';
import { useThinkingStore } from '@shared/stores/thinking-store';
import { useFreeTrialStore } from '@/features/chat/stores/freeTrialStore';
import { splitToolStepNotes } from '@/features/chat/utils/tool-step-notes';
import { useChatStream } from './useChatStream';

const authMocks = vi.hoisted(() => ({
  getToken: vi.fn(),
  userId: 'user-1',
  isSignedIn: true,
}));

vi.mock('@clerk/nextjs', async () => {
  const { createClerkSessionFixture } = await import('../identity/__tests__/clerk-session-fixture');
  return createClerkSessionFixture(() => ({
    getToken: authMocks.getToken,
    userId: authMocks.userId,
    isSignedIn: authMocks.isSignedIn,
    isLoaded: true,
    sessionId: 'session-1',
  }));
});

vi.mock('@/lib/client/csrf', () => ({
  getCsrfToken: async () => 'csrf-token',
  addCsrfHeaders: async (headers: HeadersInit = {}) => ({
    ...headers,
    'x-csrf-token': 'csrf-token',
  }),
}));

const CONVERSATION = {
  id: 'conv-finality',
  title: 'Temporary chat',
  createdAt: '2026-10-15T00:00:00.000Z',
  updatedAt: '2026-10-15T00:00:00.000Z',
  isTemporary: true,
};

const frame = (choice: Record<string, unknown>) =>
  `data: ${JSON.stringify({ choices: [{ index: 0, ...choice }] })}\n\n`;

function serveHeldOpenStream() {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(streamController) {
      controller = streamController;
    },
  });
  vi.mocked(fetch).mockImplementation(async (input) => {
    if (String(input).includes('/completions')) {
      return new Response(stream, { status: 200, headers: new Headers() });
    }
    return new Response('{}', { status: 200 });
  });
  return {
    push: (text: string) => controller.enqueue(encoder.encode(text)),
    close: () => controller.close(),
  };
}

function assistantMessage() {
  return useChatStore
    .getState()
    .messagesByConversation[CONVERSATION.id]?.find((message) => message.role === 'assistant');
}

const conversationStreaming = () =>
  selectIsConversationStreaming(CONVERSATION.id)(useChatStore.getState());

describe('turn finality across a multi-step tool turn', () => {
  beforeEach(() => {
    useChatStore.getState().reset();
    useThinkingStore.getState().setEnabled(false);
    useFreeTrialStore.getState().clearLimitReached();
    useChatStore.setState({ activeConversationId: CONVERSATION.id, conversations: [CONVERSATION] });
    authMocks.getToken.mockResolvedValue('session-token');
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps the reply streaming through a provider step finish until the turn itself ends', async () => {
    const server = serveHeldOpenStream();
    const { result } = renderHook(() => useChatStream());

    let turn!: Promise<unknown>;
    act(() => {
      turn = result.current.sendMessage('Find the latest release notes', {
        conversationId: CONVERSATION.id,
      });
    });

    await vi.waitFor(() => expect(assistantMessage()?.isStreaming).toBe(true));

    server.push(
      frame({
        delta: {
          tool_calls: [
            { index: 0, id: 'call_1', function: { name: 'web_search', arguments: '{}' } },
          ],
        },
        finish_reason: 'tool_calls',
      }),
    );
    server.push(frame({ delta: { content: 'Release 4.2 shipped' } }));
    await vi.waitFor(() => expect(assistantMessage()?.content).toContain('Release 4.2'));

    expect(assistantMessage()?.isStreaming).toBe(true);
    expect(conversationStreaming()).toBe(true);

    server.push(frame({ delta: { content: ' on Tuesday.' }, finish_reason: 'stop' }));
    await vi.waitFor(() => expect(assistantMessage()?.content).toContain('on Tuesday.'));

    expect(assistantMessage()?.isStreaming).toBe(true);
    expect(conversationStreaming()).toBe(true);

    server.push('data: [DONE]\n\n');
    server.close();
    await act(async () => {
      await turn;
    });

    expect(assistantMessage()?.isStreaming).toBe(false);
    expect(assistantMessage()?.metadata?.finishReason).toBe('stop');
    expect(conversationStreaming()).toBe(false);
  });

  it('does not settle a tool-only step that has produced no text yet', async () => {
    const server = serveHeldOpenStream();
    const { result } = renderHook(() => useChatStream());

    let turn!: Promise<unknown>;
    act(() => {
      turn = result.current.sendMessage('Look this up', { conversationId: CONVERSATION.id });
    });
    await vi.waitFor(() => expect(assistantMessage()?.isStreaming).toBe(true));

    server.push(
      frame({
        delta: {
          tool_calls: [
            { index: 0, id: 'call_1', function: { name: 'web_search', arguments: '{}' } },
          ],
        },
        finish_reason: 'tool_calls',
      }),
    );
    server.push(frame({ delta: { x_tool_status: { status: 'searching' } } }));
    await vi.waitFor(() => expect(assistantMessage()?.metadata?.isSearching).toBe(true));

    expect(assistantMessage()?.isStreaming).toBe(true);
    expect(conversationStreaming()).toBe(true);

    server.push(frame({ delta: { content: 'Found it.' }, finish_reason: 'stop' }));
    server.push('data: [DONE]\n\n');
    server.close();
    await act(async () => {
      await turn;
    });

    expect(assistantMessage()?.content).toBe('Found it.');
    expect(assistantMessage()?.isStreaming).toBe(false);
    expect(conversationStreaming()).toBe(false);
  });

  it('settles at end of stream when the producer never sends a terminator', async () => {
    const server = serveHeldOpenStream();
    const { result } = renderHook(() => useChatStream());

    let turn!: Promise<unknown>;
    act(() => {
      turn = result.current.sendMessage('Hi', { conversationId: CONVERSATION.id });
    });
    await vi.waitFor(() => expect(assistantMessage()?.isStreaming).toBe(true));

    server.push(frame({ delta: { content: 'Hello.' }, finish_reason: 'stop' }));
    server.close();
    await act(async () => {
      await turn;
    });

    expect(assistantMessage()?.content).toBe('Hello.');
    expect(assistantMessage()?.isStreaming).toBe(false);
    expect(assistantMessage()?.metadata?.finishReason).toBe('stop');
    expect(conversationStreaming()).toBe(false);
  });

  it('records where the text stood when a provider-run tool started', async () => {
    const server = serveHeldOpenStream();
    const { result } = renderHook(() => useChatStream());

    let turn!: Promise<unknown>;
    act(() => {
      turn = result.current.sendMessage('Find the price', { conversationId: CONVERSATION.id });
    });
    await vi.waitFor(() => expect(assistantMessage()?.isStreaming).toBe(true));

    const note = "I'll open the store page to read the price.";
    server.push(frame({ delta: { content: note } }));
    server.push(
      frame({
        delta: {
          x_tool_status: {
            type: 'server_tool_use',
            name: 'web_fetch',
            status: 'fetching',
            tool_use_id: 'srvtoolu_1',
          },
        },
      }),
    );
    await vi.waitFor(() =>
      expect(assistantMessage()?.metadata?.providerToolTextOffsets).toEqual([note.length]),
    );

    server.push(frame({ delta: { content: '\n\nIt costs $1,999.' }, finish_reason: 'stop' }));
    server.push('data: [DONE]\n\n');
    server.close();
    await act(async () => {
      await turn;
    });

    expect(assistantMessage()?.metadata?.providerToolTextOffsets).toEqual([note.length]);
  });

  async function serveTurn(frames: string[]) {
    const server = serveHeldOpenStream();
    const { result } = renderHook(() => useChatStream());
    let turn!: Promise<unknown>;
    act(() => {
      turn = result.current.sendMessage('What do the pages say?', {
        conversationId: CONVERSATION.id,
      });
    });
    await vi.waitFor(() => expect(assistantMessage()?.isStreaming).toBe(true));
    for (const next of frames) server.push(next);
    server.push('data: [DONE]\n\n');
    server.close();
    await act(async () => {
      await turn;
    });
    const message = assistantMessage();
    return {
      message,
      split: splitToolStepNotes(
        message?.content ?? '',
        message?.metadata?.toolTextOffsets,
        message?.metadata?.providerToolTextOffsets,
      ),
    };
  }

  const searchResults = (spans: Array<{ endIndex: number; positions: number[] }>) => ({
    x_search_results: {
      content: [
        { type: 'web_search_result', url: 'https://a.example', title: 'A', position: 1 },
        { type: 'web_search_result', url: 'https://b.example', title: 'B', position: 2 },
      ],
      citation_spans: spans,
    },
  });

  it('keeps the whole answer when the search results arrive after the text', async () => {
    const { message, split } = await serveTurn([
      frame({ delta: { content: 'The first page says yes. The second page says no.' } }),
      frame({
        delta: searchResults([
          { endIndex: 24, positions: [1] },
          { endIndex: 49, positions: [2] },
        ]),
        finish_reason: 'stop',
      }),
    ]);

    const answer = 'The first page says yes.[1] The second page says no.[2]';
    expect(message?.content).toBe(answer);
    expect(message?.metadata?.agentActivity?.entries.some((entry) => entry.kind === 'tool')).toBe(
      true,
    );
    expect(split).toEqual({ notes: [], answer });
  });

  it('keeps the whole answer when a search reports only its failure after the text', async () => {
    const answer = 'I could not check the web, so this is from memory.';
    const { split } = await serveTurn([
      frame({ delta: { content: answer } }),
      frame({
        delta: {
          x_search_results: {
            content: { type: 'web_search_tool_result_error', error_code: 'unavailable' },
          },
        },
        finish_reason: 'stop',
      }),
    ]);

    expect(split).toEqual({ notes: [], answer });
  });

  it('moves a step offset by the citation marks written into the text before it', async () => {
    const note = 'The first page says yes. I will read the second one.';
    const { split } = await serveTurn([
      frame({ delta: { content: note } }),
      frame({
        delta: {
          x_tool_status: {
            type: 'server_tool_use',
            name: 'web_fetch',
            status: 'fetching',
            tool_use_id: 'srvtoolu_1',
          },
        },
      }),
      frame({ delta: { content: '\n\nThe second page says no.' } }),
      frame({ delta: searchResults([{ endIndex: 24, positions: [1] }]), finish_reason: 'stop' }),
    ]);

    expect(split).toEqual({
      notes: ['The first page says yes.[1] I will read the second one.'],
      answer: 'The second page says no.',
    });
  });
});
