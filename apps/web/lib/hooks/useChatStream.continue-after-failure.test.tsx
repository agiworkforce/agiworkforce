import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEVICE_HOST_HEADER, type HostBridge } from '@agiworkforce/local-runtime-contract';
import { getDefaultModelFor } from '@agiworkforce/types';
import { useChatStore, type MessageMetadata } from '@shared/stores/web-chat-store';
import { useThinkingStore } from '@shared/stores/thinking-store';
import { hostBridgeStub } from '@/test/host-bridge-stub';
import { useFreeTrialStore } from '@/features/chat/stores/freeTrialStore';
import { chatCompletionEndpoint } from '@/features/chat/lib/free-quota-selection';
import { useChatStream } from './useChatStream';

const authMocks = vi.hoisted(() => ({ getToken: vi.fn() }));

vi.mock('@clerk/nextjs', async () => {
  const { createClerkSessionFixture } = await import('../identity/__tests__/clerk-session-fixture');
  return createClerkSessionFixture(() => ({
    getToken: authMocks.getToken,
    userId: 'user-1',
    isSignedIn: true,
    isLoaded: true,
    sessionId: 'session-1',
  }));
});

type ClientCsrfModule = typeof import('@/lib/client/csrf');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<ClientCsrfModule>()),
  getCsrfToken: async () => 'csrf-token',
  addCsrfHeaders: async (headers: HeadersInit = {}) => ({
    ...headers,
    'x-csrf-token': 'csrf-token',
  }),
}));

const CONVERSATION = {
  id: 'conv-continue-after-failure',
  title: 'Saved chat',
  createdAt: '2026-12-13T00:00:00.000Z',
  updatedAt: '2026-12-13T00:00:00.000Z',
  isTemporary: false,
};
const USER_MESSAGE_ID = '0190a000-0000-7000-8000-0000000000e1';
const ASSISTANT_MESSAGE_ID = '0190a000-0000-7000-8000-0000000000ea';
const MODEL = getDefaultModelFor('free', 'chat');

// Cut mid-sentence, so the shared Continue rule offers Continue on it, as it
// does for a reloaded row whose failed leg saved no finish reason.
const PARTIAL_ANSWER = 'The lighthouse keeper climbed the stairs and';
const EARLIER_FAILURE = {
  message: 'The model provider stopped responding. Try again.',
  code: 'upstream_timeout',
  retryable: true,
};

type SavedMessage = Record<string, unknown>;

const frame = (delta: Record<string, unknown>) =>
  `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: null }] })}\n\n`;
const finished = `data: ${JSON.stringify({
  choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
})}\n\ndata: [DONE]\n\n`;

function serve(...bodies: [string, ...string[]]) {
  const saves: SavedMessage[] = [];
  let turns = 0;
  const turnPath = new URL(chatCompletionEndpoint(MODEL), 'http://localhost').pathname;
  vi.mocked(fetch).mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.includes('/messages')) {
      const saved = JSON.parse(String(init?.body ?? '{}')) as SavedMessage;
      saves.push(saved);
      return new Response(JSON.stringify({ message: { id: saved['id'] } }), { status: 200 });
    }
    if (url.includes('/resume/stream')) {
      return new Response('{}', { status: 500 });
    }
    if (new URL(url, 'http://localhost').pathname === turnPath) {
      const body = bodies[Math.min(turns, bodies.length - 1)];
      turns += 1;
      return new Response(body, { status: 200 });
    }
    return new Response('{}', { status: 200 });
  });
  return () => saves.filter((saved) => saved['role'] === 'assistant');
}

const savedMetadata = (saved: SavedMessage) =>
  saved['metadata'] as Record<string, unknown> | undefined;

const storedMetadata = () =>
  useChatStore.getState().messages.find((message) => message.id === ASSISTANT_MESSAGE_ID)?.metadata;

function seedFailedPartialAnswer(metadata: MessageMetadata) {
  useChatStore.setState({
    messages: [
      {
        id: USER_MESSAGE_ID,
        role: 'user',
        content: 'Tell me a story',
        createdAt: '2026-12-13T00:00:00.000Z',
      },
      {
        id: ASSISTANT_MESSAGE_ID,
        role: 'assistant',
        content: PARTIAL_ANSWER,
        createdAt: '2026-12-13T00:00:01.000Z',
        model: MODEL,
        metadata,
      },
    ],
  });
}

async function continueReply() {
  const { result } = renderHook(() => useChatStream());
  await act(async () => {
    await result.current.continueGeneration(ASSISTANT_MESSAGE_ID);
  });
}

describe('continuing an answer whose earlier leg failed', () => {
  beforeEach(() => {
    useChatStore.getState().reset();
    useThinkingStore.getState().setEnabled(false);
    useFreeTrialStore.getState().clearLimitReached();
    useChatStore.setState({
      activeConversationId: CONVERSATION.id,
      conversations: [CONVERSATION],
    });
    authMocks.getToken.mockResolvedValue('session-token');
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('saves a continuation that finished as finished, without the earlier failure', async () => {
    seedFailedPartialAnswer({ streamError: EARLIER_FAILURE });
    const assistantSaves = serve(`${frame({ content: ' lit the lamp.' })}${finished}`);

    await continueReply();

    await vi.waitFor(() => expect(assistantSaves()).not.toHaveLength(0));
    for (const saved of assistantSaves()) {
      expect(saved['content']).toBe(`${PARTIAL_ANSWER} lit the lamp.`);
      expect(savedMetadata(saved)).not.toHaveProperty('streamError');
    }
    expect(storedMetadata()?.streamError).toBeUndefined();
  });

  it('saves the continuation’s own failure, not the earlier leg’s', async () => {
    seedFailedPartialAnswer({ streamError: EARLIER_FAILURE });
    const continuationFailure = {
      message: 'The model provider is busy. Try again in a moment.',
      code: 'rate_limited',
      retryable: true,
    };
    const assistantSaves = serve(
      `${frame({ content: ' lit' })}${frame({ x_stream_error: continuationFailure })}data: [DONE]\n\n`,
    );

    await continueReply();

    await vi.waitFor(() => expect(assistantSaves()).not.toHaveLength(0));
    for (const saved of assistantSaves()) {
      expect(savedMetadata(saved)?.['streamError']).toMatchObject({
        message: continuationFailure.message,
        code: continuationFailure.code,
      });
    }
    expect(storedMetadata()?.streamError).toMatchObject({ code: continuationFailure.code });
  });

  it('shows a continuation that finished as finished after a failed send, on screen and on reload', async () => {
    const assistantSaves = serve(
      `${frame({ content: PARTIAL_ANSWER })}${frame({ x_stream_error: EARLIER_FAILURE })}data: [DONE]\n\n`,
      `${frame({ content: ' lit the lamp.' })}${finished}`,
    );
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('Tell me a story', {
        conversationId: CONVERSATION.id,
        model: MODEL,
      });
    });
    const failed = useChatStore.getState().messages.find((message) => message.role === 'assistant');
    expect(failed?.metadata?.streamError).toMatchObject({ code: EARLIER_FAILURE.code });
    expect(failed?.metadata?.agentActivity?.status).toBe('failed');
    const savesBeforeContinue = assistantSaves().length;

    await act(async () => {
      await result.current.continueGeneration(failed!.id);
    });

    const continued = useChatStore.getState().messages.find((message) => message.id === failed!.id);
    expect(continued?.content).toBe(`${PARTIAL_ANSWER} lit the lamp.`);
    expect(continued?.metadata?.streamError).toBeUndefined();
    expect(continued?.metadata?.agentActivity?.status).toBe('completed');
    await vi.waitFor(() => expect(assistantSaves().length).toBeGreaterThan(savesBeforeContinue));
    for (const saved of assistantSaves().slice(savesBeforeContinue)) {
      expect(savedMetadata(saved)).not.toHaveProperty('streamError');
      expect(
        (savedMetadata(saved)?.['agentActivity'] as { status?: string } | undefined)?.status,
      ).not.toBe('failed');
    }
  });

  it.each(['web', 'desktop'] as const)(
    'names %s as the place it runs on, with the tools of the computer there',
    async (surface) => {
      if (surface === 'desktop') {
        window.agiHost = hostBridgeStub({
          shell: 'electron',
          invokeRuntime: (async (command: string) =>
            command === 'device_host_declaration'
              ? {
                  ok: true,
                  value: {
                    deviceId: 'this-mac',
                    deviceName: 'This Mac',
                    platform: 'darwin',
                    appVersion: '1.0.0',
                    capabilities: ['filesystem.read'],
                    roots: [{ id: 'root', name: 'folder', path: '/tmp/folder' }],
                  },
                }
              : {
                  ok: false,
                  error: { code: 'unknown-command', message: 'Unknown command.' },
                }) as HostBridge['invokeRuntime'],
        });
      }
      try {
        seedFailedPartialAnswer({ streamError: EARLIER_FAILURE });
        serve(`${frame({ content: ' lit the lamp.' })}${finished}`);

        await continueReply();

        const turn = vi
          .mocked(fetch)
          .mock.calls.find(([input]) => String(input).endsWith(chatCompletionEndpoint(MODEL)));
        const headers = new Headers(turn?.[1]?.headers);
        expect(headers.get('X-AGI-Surface')).toBe(surface);
        expect(headers.get('Idempotency-Key')).toContain(`.${surface}.continue.`);
        expect(headers.has(DEVICE_HOST_HEADER)).toBe(surface === 'desktop');
      } finally {
        delete window.agiHost;
      }
    },
  );
});
