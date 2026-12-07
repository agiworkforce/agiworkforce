import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const getTokenMock = vi.fn();
vi.mock('@clerk/nextjs', async () => {
  const { createClerkSessionFixture } = await import('../identity/__tests__/clerk-session-fixture');
  return createClerkSessionFixture(() => ({
    getToken: getTokenMock,
    userId: 'user-1',
    isSignedIn: true,
    isLoaded: true,
    sessionId: 'session-1',
  }));
});
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<LibClientCsrfModule>()),
  getCsrfToken: async () => 'csrf-token',
  addCsrfHeaders: async (headers: Record<string, string>) => headers,
}));

import { useChatStream } from './useChatStream';
import { useChatStore } from '@shared/stores/web-chat-store';
import {
  CONTEXT_WINDOW_NOTICE_HEADER,
  type ContextWindowNotice,
} from '@agiworkforce/cloud-contracts';
type LibClientCsrfModule = typeof import('@/lib/client/csrf');

const encoder = new TextEncoder();

function sse(payload: unknown): Uint8Array {
  return encoder.encode(`data: ${JSON.stringify(payload)}\n\n`);
}

function contentDelta(text: string) {
  return { choices: [{ delta: { content: text }, index: 0 }] };
}

type FetchCall = { url: string; init: RequestInit };
let fetchCalls: FetchCall[] = [];

function installFetch(events: unknown[], completionHeaders: Record<string, string> = {}) {
  fetchCalls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      fetchCalls.push({ url, init });
      if (url.includes('/api/llm/v1/chat/completions')) {
        const queue = [...events.map((e) => sse(e)), encoder.encode('data: [DONE]\n\n')];
        const body = new ReadableStream({
          pull(controller) {
            const next = queue.shift();
            if (next) controller.enqueue(next);
            else controller.close();
          },
        });
        return {
          ok: true,
          status: 200,
          headers: new Headers(completionHeaders),
          body,
          json: async () => ({}),
        } as unknown as Response;
      }
      const parsed = init.body ? (JSON.parse(init.body as string) as Record<string, unknown>) : {};
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({ message: { id: parsed['id'] ?? 'saved-id' } }),
      } as unknown as Response;
    }),
  );
}

function seedConversation() {
  useChatStore.setState({
    messages: [],
    messagesByConversation: { 'conv-1': [] },
    activeConversationId: 'conv-1',
    conversations: [
      {
        id: 'conv-1',
        title: 'Long chat',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ] as never,
    isStreaming: false,
    streamingMessageId: null,
  } as never);
}

function assistantMessage() {
  return useChatStore.getState().messages.find((m) => m.role === 'assistant');
}

function savedAssistantMetadata(): Record<string, unknown> | undefined {
  const saves = fetchCalls
    .filter((call) => !call.url.includes('/api/llm/v1/chat/completions') && call.init.body)
    .map((call) => JSON.parse(call.init.body as string) as Record<string, unknown>)
    .filter((body) => body['role'] === 'assistant');
  return saves[saves.length - 1]?.['metadata'] as Record<string, unknown> | undefined;
}

beforeEach(() => {
  vi.restoreAllMocks();
  let tokenCounter = 0;
  getTokenMock.mockReset();
  getTokenMock.mockImplementation(async () => `token-${++tokenCounter}`);
  seedConversation();
});

const NOTICE: ContextWindowNotice = {
  stage: 'almost_full',
  continue_with_summary: true,
  show_upgrade_cta: true,
};

describe('useChatStream, a chat close to its plan context cap', () => {
  it('keeps the notice on the answer after the stream ends, and saves it', async () => {
    installFetch([contentDelta('Here is the answer')], {
      [CONTEXT_WINDOW_NOTICE_HEADER]: JSON.stringify(NOTICE),
    });

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('one more question');
    });

    const answer = assistantMessage();
    expect(answer?.isStreaming).toBeFalsy();
    expect(answer?.content).toBe('Here is the answer');
    expect(answer?.metadata?.contextWindow).toEqual(NOTICE);
    expect(savedAssistantMetadata()?.['contextWindow']).toEqual(NOTICE);
  });

  it('leaves an answer without the header unmarked', async () => {
    installFetch([contentDelta('Here is the answer')]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('a short question');
    });

    expect(assistantMessage()?.metadata?.contextWindow).toBeUndefined();
    expect(savedAssistantMetadata()?.['contextWindow']).toBeUndefined();
  });

  it('ignores a header it cannot read', async () => {
    installFetch([contentDelta('ok')], { [CONTEXT_WINDOW_NOTICE_HEADER]: '{"stage":"full"}' });

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('hi');
    });

    expect(assistantMessage()?.metadata?.contextWindow).toBeUndefined();
  });
});
