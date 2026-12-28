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
import { RESEARCH_OFFER_HEADER } from '@/lib/research-offer';
import { CONNECTOR_OFFER_HEADER } from '@agiworkforce/cloud-contracts';
import { useChatStore } from '@shared/stores/web-chat-store';
import {
  WORK_MODE_DELTA_KEY,
  WORK_MODE_HEADER,
  WORK_WITHHELD_DELTA_KEY,
  WORK_WITHHELD_HEADER,
} from '@agiworkforce/cloud-contracts';
type LibClientCsrfModule = typeof import('@/lib/client/csrf');

const encoder = new TextEncoder();

function sse(payload: unknown): Uint8Array {
  return encoder.encode(`data: ${JSON.stringify(payload)}\n\n`);
}

function contentDelta(text: string) {
  return { choices: [{ delta: { content: text }, index: 0 }] };
}

function workDelta(delta: Record<string, string>) {
  return { choices: [{ delta, index: 0 }] };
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
        title: 'AGI Work chat',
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

function completionBody(): Record<string, unknown> {
  const call = fetchCalls.find((c) => c.url.includes('/api/llm/v1/chat/completions'));
  return JSON.parse(call!.init.body as string) as Record<string, unknown>;
}

beforeEach(() => {
  vi.restoreAllMocks();
  let tokenCounter = 0;
  getTokenMock.mockReset();
  getTokenMock.mockImplementation(async () => `token-${++tokenCounter}`);
  seedConversation();
});

describe('useChatStream, the server deciding chat or Work', () => {
  beforeEach(() => {
    useChatStore.setState({ workModeByConversation: {} });
  });

  it('asks the server to decide and marks the conversation Work when the header says so', async () => {
    installFetch([contentDelta('Planning the task')], { [WORK_MODE_HEADER]: 'agiwork' });

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('research and build a report', { workMode: 'auto' });
    });

    expect(completionBody()['work_mode']).toBe('auto');
    expect(completionBody()['agi_work_goal']).toBeUndefined();
    expect(useChatStore.getState().workModeByConversation['conv-1']).toBe('agiwork');
  });

  it('leaves a chat that is not a task as chat', async () => {
    installFetch([contentDelta('Hello')], { [WORK_MODE_HEADER]: 'chat' });

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('hi', { workMode: 'auto' });
    });

    expect(useChatStore.getState().workModeByConversation).not.toHaveProperty('conv-1');
    expect(assistantMessage()?.metadata?.workWithheld).toBeUndefined();
  });

  it('keeps the plan notice on the answer when the server withheld Work for the plan', async () => {
    installFetch([contentDelta('Here is a chat answer')], {
      [WORK_MODE_HEADER]: 'chat',
      [WORK_WITHHELD_HEADER]: 'plan_required',
    });

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('research and build a report', { workMode: 'auto' });
    });

    expect(useChatStore.getState().workModeByConversation).not.toHaveProperty('conv-1');
    expect(assistantMessage()?.metadata?.workWithheld).toBe('plan_required');
  });

  it('treats the same signals sent as stream deltas the same way', async () => {
    installFetch([
      contentDelta('Starting'),
      workDelta({ [WORK_MODE_DELTA_KEY]: 'agiwork' }),
      contentDelta(' the task'),
    ]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('research and build a report', { workMode: 'auto' });
    });

    expect(useChatStore.getState().workModeByConversation['conv-1']).toBe('agiwork');
  });

  it('keeps a withheld notice sent as a stream delta', async () => {
    installFetch([
      contentDelta('A chat answer'),
      workDelta({ [WORK_WITHHELD_DELTA_KEY]: 'plan_required' }),
    ]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('research and build a report', { workMode: 'auto' });
    });

    expect(assistantMessage()?.metadata?.workWithheld).toBe('plan_required');
  });

  it('ignores a value it does not know', async () => {
    installFetch([contentDelta('ok')], {
      [WORK_MODE_HEADER]: 'research',
      [WORK_WITHHELD_HEADER]: 'something_else',
    });

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('hi', { workMode: 'auto' });
    });

    expect(useChatStore.getState().workModeByConversation).not.toHaveProperty('conv-1');
    expect(assistantMessage()?.metadata?.workWithheld).toBeUndefined();
  });

  it('marks a conversation Work as soon as the person sends a message as a task', async () => {
    installFetch([contentDelta('ok')]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('do the work', {
        workMode: 'agiwork',
        agiWorkGoal: { goal: 'do the work' },
      });
    });

    expect(completionBody()['work_mode']).toBe('agiwork');
    expect(useChatStore.getState().workModeByConversation['conv-1']).toBe('agiwork');
  });
});

describe('useChatStream, the server offering to connect an app', () => {
  it('keeps the offered apps on the reply so the card survives a reload', async () => {
    const offer = [{ id: 'notion', state: 'connect' }];
    installFetch([contentDelta('Notion is not connected yet.')], {
      [CONNECTOR_OFFER_HEADER]: JSON.stringify(offer),
    });

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('use my Notion workspace');
    });

    expect(assistantMessage()?.metadata?.connectorOffer).toEqual(offer);
  });

  it('ignores a malformed offer header', async () => {
    installFetch([contentDelta('Hello')], {
      [CONNECTOR_OFFER_HEADER]: JSON.stringify([{ id: 'notion', state: 'send' }]),
    });

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('hi');
    });

    expect(assistantMessage()?.metadata?.connectorOffer).toBeUndefined();
  });
});

describe('useChatStream, the server offering Deep Research', () => {
  it('keeps the offer on the reply once it is finished, and in what is saved', async () => {
    installFetch([contentDelta('Gold and iron differ.')], { [RESEARCH_OFFER_HEADER]: '1' });

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('compare iron and gold');
    });

    expect(assistantMessage()).toMatchObject({
      isStreaming: false,
      metadata: { researchOffer: true },
    });
    const saves = fetchCalls
      .filter(({ url, init }) => init.body && url.endsWith('/messages'))
      .map(({ init }) => JSON.parse(String(init.body)) as Record<string, unknown>);
    expect(saves.at(-1)).toMatchObject({ role: 'assistant', metadata: { researchOffer: true } });
  });

  it('offers nothing when the server does not', async () => {
    installFetch([contentDelta('Hello')]);

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('hi');
    });

    expect(assistantMessage()?.metadata).not.toHaveProperty('researchOffer');
  });
});
