import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PERSISTED_METADATA_MAX_TOOL_ARG_CHARS } from '@agiworkforce/cloud-contracts';
import { useChatStore, type Message } from '@shared/stores/web-chat-store';
import { useFreeTrialStore } from '@/features/chat/stores/freeTrialStore';
import { useChatStream, __resetPendingTurnsForTests } from './useChatStream';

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

vi.mock('@/lib/client/csrf', () => ({
  getCsrfToken: async () => 'csrf-token',
  addCsrfHeaders: async (headers: HeadersInit = {}) => ({
    ...headers,
    'x-csrf-token': 'csrf-token',
  }),
}));

const CONVERSATION = {
  id: 'conv-temp',
  title: 'Temporary chat',
  createdAt: '2026-11-30T00:00:00.000Z',
  updatedAt: '2026-11-30T00:00:00.000Z',
  isTemporary: true,
};

const SCHEDULE_RESULT = '{"created":true,"id":"c083658c-4598-4ff8-8b47-330f17310775"}';

interface SentMessage {
  role: string;
  content: unknown;
  tool_calls?: Array<{ id: string; type: string; function: { name: string; arguments: string } }>;
  tool_call_id?: string;
}

function scheduledTurn(tool: Record<string, unknown>): Message[] {
  return [
    {
      id: '84f79493-3003-419a-9023-c5ff14830436',
      role: 'user',
      content: 'Every 15 minutes, post the current UTC time here.',
      createdAt: '2026-11-30T00:40:16.000Z',
    },
    {
      id: '97ee9c91-86f8-4de7-9cd6-de2e4e39ec04',
      role: 'assistant',
      content: 'Scheduled: the current UTC time will be posted here every 15 minutes.',
      createdAt: '2026-11-30T00:40:21.000Z',
      metadata: {
        tools: [
          {
            id: '97ee9c91-86f8-4de7-9cd6-de2e4e39ec04-create_schedule-1',
            name: 'create_schedule',
            status: 'completed',
            result: SCHEDULE_RESULT,
            ...tool,
          },
        ],
      },
    } as Message,
  ];
}

function mockSseStream() {
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
      controller.close();
    },
  });
  vi.mocked(fetch).mockResolvedValueOnce(new Response(stream, { status: 200 }));
}

async function sendAfter(history: Message[]): Promise<SentMessage[]> {
  vi.mocked(fetch).mockClear();
  useChatStore.getState().reset();
  useChatStore.setState({ activeConversationId: CONVERSATION.id, conversations: [CONVERSATION] });
  useChatStore.getState().setActiveConversationWithMessages(CONVERSATION.id, history);
  mockSseStream();
  const { result } = renderHook(() => useChatStream());
  await act(async () => {
    await result.current.sendMessage('What did you just schedule for me?', {
      conversationId: CONVERSATION.id,
    });
  });
  const init = vi.mocked(fetch).mock.calls[0]?.[1];
  return (JSON.parse(String(init?.body)) as { messages: SentMessage[] }).messages;
}

describe('useChatStream, earlier tool calls reach the next turn', () => {
  beforeEach(() => {
    useFreeTrialStore.getState().clearLimitReached();
    __resetPendingTurnsForTests();
    authMocks.getToken.mockResolvedValue('session-token');
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sends the earlier call and its stored result ahead of the reply', async () => {
    const messages = await sendAfter(
      scheduledTurn({
        toolCallId: 'call_85d3c08557394d6493584fa17d83cf6c',
        parameters: { name: 'Post current UTC time', recurrence: 'interval', everyMinutes: 15 },
      }),
    );

    expect(messages.map((message) => message.role)).toEqual([
      'user',
      'assistant',
      'tool',
      'assistant',
      'user',
    ]);
    expect(messages[1]?.tool_calls).toEqual([
      {
        id: 'call_85d3c08557394d6493584fa17d83cf6c',
        type: 'function',
        function: {
          name: 'create_schedule',
          arguments: '{"everyMinutes":15,"name":"Post current UTC time","recurrence":"interval"}',
        },
      },
    ]);
    expect(messages[2]).toMatchObject({
      tool_call_id: 'call_85d3c08557394d6493584fa17d83cf6c',
      content: SCHEDULE_RESULT,
    });
    expect(messages[3]?.content).toBe(
      'Scheduled: the current UTC time will be posted here every 15 minutes.',
    );
  });

  it('sends an unchanged history as the same bytes, whatever order the stored keys come back in', async () => {
    // The page's own copy keeps the order the stream wrote; a reload reads the
    // row back from jsonb, which reorders the keys. Neither row kept the call id.
    const live = await sendAfter(
      scheduledTurn({
        parameters: { name: 'Post current UTC time', recurrence: 'interval', everyMinutes: 15 },
      }),
    );
    const reloaded = await sendAfter(
      scheduledTurn({
        parameters: { everyMinutes: 15, recurrence: 'interval', name: 'Post current UTC time' },
      }),
    );

    expect(live[1]?.tool_calls?.[0]?.function.name).toBe('create_schedule');
    expect(live[1]?.tool_calls?.[0]?.id).toBe('call_97ee9c91-86f8-4de7-9cd6-de2e4e39ec04_0');
    expect(live[2]?.tool_call_id).toBe('call_97ee9c91-86f8-4de7-9cd6-de2e4e39ec04_0');
    expect(JSON.stringify(reloaded.slice(0, 4))).toBe(JSON.stringify(live.slice(0, 4)));
  });
  it('replays a reply still in memory exactly as the saved row will read back', async () => {
    // The stream hands the page the whole result; a save keeps a bounded prefix.
    const full = 'r'.repeat(5_000);
    const failure = 'e'.repeat(5_000);
    const stored = (text: string) => text.slice(0, PERSISTED_METADATA_MAX_TOOL_ARG_CHARS);
    const live = await sendAfter([
      ...scheduledTurn({ toolCallId: 'call_live', result: full }),
      ...scheduledTurn({ toolCallId: 'call_failed', status: 'failed', error: failure }).map(
        (message) => ({ ...message, id: `${message.id.slice(0, -1)}9` }),
      ),
    ]);
    const reloaded = await sendAfter([
      ...scheduledTurn({ toolCallId: 'call_live', result: stored(full) }),
      ...scheduledTurn({
        toolCallId: 'call_failed',
        status: 'failed',
        error: stored(failure),
      }).map((message) => ({ ...message, id: `${message.id.slice(0, -1)}9` })),
    ]);

    // The model is told the saved prefix was cut, so it never reads it as the whole result.
    const cut = (text: string) =>
      `${stored(text)}\n[Only the first ${PERSISTED_METADATA_MAX_TOOL_ARG_CHARS} characters of this ` +
      'earlier result were kept in the conversation; the rest was not re-sent. That is not a sign ' +
      'the call returned less.]';
    const results = live.filter((message) => message.role === 'tool');
    expect(results.map((message) => message.content)).toEqual([cut(full), cut(failure)]);
    expect(JSON.stringify(reloaded.slice(0, -1))).toBe(JSON.stringify(live.slice(0, -1)));
  });
});
