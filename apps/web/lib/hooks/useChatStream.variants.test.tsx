import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useChatStore, type Message } from '@shared/stores/web-chat-store';
import { useThinkingStore } from '@shared/stores/thinking-store';
import { useFreeTrialStore } from '@/features/chat/stores/freeTrialStore';
import { isMessageUnsent, transcriptBeforeRead } from '@/features/chat/lib/cached-transcript';
import { retryableUserMessageId } from '@/features/chat/lib/retryable-turn';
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

vi.mock('@/lib/client/csrf', () => ({
  getCsrfToken: async () => 'csrf-token',
  addCsrfHeaders: async (headers: HeadersInit = {}) => ({
    ...headers,
    'x-csrf-token': 'csrf-token',
  }),
}));

const CONVERSATION = {
  id: '3fbd1b2c-6f57-4a0e-9c2f-0f5b7a2e4c11',
  title: 'Variants',
  createdAt: '2026-09-01T10:00:00.000Z',
  updatedAt: '2026-09-01T10:00:00.000Z',
  isTemporary: false,
};

const USER_ONE = '11111111-1111-4111-8111-111111111111';
const ANSWER_ONE = '22222222-2222-4222-8222-222222222222';
const ANSWER_TWO = '33333333-3333-4333-8333-333333333333';
const USER_TWO = '44444444-4444-4444-8444-444444444444';
const NEW_ASSISTANT = '55555555-5555-4555-8555-555555555555';

const BASE_TIME = Date.parse('2026-09-01T10:00:00.000Z');

function message(
  id: string,
  content: string,
  options: { parentId?: string | null; minute?: number; role?: Message['role'] } = {},
): Message {
  return {
    id,
    role: options.role ?? 'user',
    content,
    createdAt: new Date(BASE_TIME + (options.minute ?? 0) * 60_000).toISOString(),
    ...(options.parentId === undefined ? {} : { parentId: options.parentId }),
  };
}

/**
 * A question with two answers, the reader looking at the first, and a follow-up
 * hanging off it. The second answer is off-path and must be invisible to every
 * prompt this hook builds.
 */
function branchedTranscript(): Message[] {
  return [
    message(USER_ONE, 'what is the capital of france', { parentId: null, minute: 0 }),
    message(ANSWER_ONE, 'Paris.', { parentId: USER_ONE, minute: 1, role: 'assistant' }),
    message(ANSWER_TWO, 'PARIS, OBVIOUSLY.', { parentId: USER_ONE, minute: 2, role: 'assistant' }),
    message(USER_TWO, 'and its population', { parentId: ANSWER_ONE, minute: 3 }),
  ];
}

function seedBranchedConversation(activeLeafId: string) {
  useChatStore.setState({
    conversations: [CONVERSATION],
    activeConversationId: CONVERSATION.id,
  });
  useChatStore
    .getState()
    .setActiveConversationWithMessages(CONVERSATION.id, branchedTranscript(), activeLeafId);
}

function mockSseStream(text: string) {
  const body = `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\ndata: [DONE]\n\n`;
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(body));
      controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: new Headers() });
}

interface CapturedRequest {
  url: string;
  body: Record<string, unknown>;
}

// `/api/llm/v1/chat/completions/runs` sits under the same prefix, so a substring
// test matches the run lookup as well as the turn itself.
function isCompletionsTurn(url: string): boolean {
  return new URL(url, 'http://localhost').pathname === '/api/llm/v1/chat/completions';
}

function captureRequests(): CapturedRequest[] {
  const captured: CapturedRequest[] = [];
  vi.mocked(fetch).mockImplementation(async (input, init) => {
    const url = String(input);
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    captured.push({ url, body });
    if (isCompletionsTurn(url)) {
      return mockSseStream('Around 2.1 million.');
    }
    if (url.includes('/api/llm/v1/chat/completions/runs')) {
      return new Response(JSON.stringify({ runs: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ message: { id: body['id'] ?? NEW_ASSISTANT } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
  return captured;
}

function promptContents(captured: CapturedRequest[]): string[] {
  const completion = captured.find((call) => isCompletionsTurn(call.url))?.body;
  const messages = (completion?.['messages'] ?? []) as Array<{ content: unknown }>;
  return messages.map((entry) => (typeof entry.content === 'string' ? entry.content : ''));
}

function messageWrites(captured: CapturedRequest[]): Array<Record<string, unknown>> {
  return captured.filter((call) => call.url.includes('/messages')).map((call) => call.body);
}

function userAdmission(captured: CapturedRequest[]): Record<string, unknown> | undefined {
  return captured.find((call) => isCompletionsTurn(call.url))?.body['user_message'] as
    Record<string, unknown> | undefined;
}

describe('useChatStream, variant-aware context assembly', () => {
  beforeEach(() => {
    useChatStore.getState().reset();
    useThinkingStore.getState().setEnabled(false);
    useFreeTrialStore.getState().clearLimitReached();
    authMocks.getToken.mockResolvedValue('session-token');
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('the send path', () => {
    it('keeps a failed new user turn visible and retryable after a threaded conversation', async () => {
      seedBranchedConversation(ANSWER_ONE);
      vi.mocked(fetch).mockImplementation(async (input, init) => {
        if (isCompletionsTurn(String(input))) {
          return new Response(JSON.stringify({ error: { message: 'rate limited' } }), {
            status: 429,
            headers: { 'content-type': 'application/json' },
          });
        }
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        return new Response(JSON.stringify({ message: { id: body.id } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      });

      const { result } = renderHook(() => useChatStream());
      await act(async () => {
        await result.current.sendMessage('new free prompt', {
          conversationId: CONVERSATION.id,
          userMessageId: NEW_ASSISTANT,
        });
      });

      const visible = useChatStore.getState().messages;
      expect(visible.map((row) => row.content)).toContain('new free prompt');
      expect(visible.at(-1)).toMatchObject({ role: 'assistant', error: true });
      expect(useChatStore.getState().activeLeafByConversation[CONVERSATION.id]).toBe(
        visible.at(-1)?.id,
      );
      expect(retryableUserMessageId(visible, false)).toBe(NEW_ASSISTANT);
      const savedRoles = vi
        .mocked(fetch)
        .mock.calls.filter(([url]) => String(url).includes('/messages'))
        .map(([, init]) => JSON.parse(String(init?.body)).role);
      expect(savedRoles).toEqual(['user', 'assistant']);
    });

    it('builds the prompt from the active path only', async () => {
      seedBranchedConversation(USER_TWO);
      const captured = captureRequests();

      const { result } = renderHook(() => useChatStream());
      await act(async () => {
        await result.current.sendMessage('thanks', { conversationId: CONVERSATION.id });
      });

      const contents = promptContents(captured);
      expect(contents).toContain('Paris.');
      expect(contents).not.toContain('PARIS, OBVIOUSLY.');
      expect(contents).toContain('thanks');
    });

    it('sends the abandoned answer once the reader pages onto it', async () => {
      seedBranchedConversation(ANSWER_TWO);
      const captured = captureRequests();

      const { result } = renderHook(() => useChatStream());
      await act(async () => {
        await result.current.sendMessage('thanks', { conversationId: CONVERSATION.id });
      });

      const contents = promptContents(captured);
      expect(contents).toContain('PARIS, OBVIOUSLY.');
      expect(contents).not.toContain('Paris.');
      // The follow-up hangs off the other answer, so it is off this path too.
      expect(contents).not.toContain('and its population');
    });

    it('continues a threaded conversation from its leaf on both writes', async () => {
      seedBranchedConversation(USER_TWO);
      const captured = captureRequests();

      const { result } = renderHook(() => useChatStream());
      await act(async () => {
        await result.current.sendMessage('thanks', { conversationId: CONVERSATION.id });
      });

      const userWrite = userAdmission(captured);
      const assistantWrite = messageWrites(captured).find((body) => body['role'] === 'assistant');
      expect(userWrite?.['parent_id']).toBe(USER_TWO);
      expect(assistantWrite?.['parentId']).toBe(userWrite?.['id']);
    });
  });

  it('keeps every turn of a chat Siri started and the phone continued without parents', async () => {
    useChatStore.setState({
      conversations: [CONVERSATION],
      activeConversationId: CONVERSATION.id,
    });
    useChatStore
      .getState()
      .setActiveConversationWithMessages(
        CONVERSATION.id,
        [
          message(USER_ONE, 'first', { parentId: null, minute: 0 }),
          message(ANSWER_ONE, 'one', { parentId: USER_ONE, minute: 1, role: 'assistant' }),
          message(USER_TWO, 'second', { parentId: null, minute: 2 }),
          message(ANSWER_TWO, 'two', { parentId: null, minute: 3, role: 'assistant' }),
        ],
        null,
      );
    const captured = captureRequests();

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('third', { conversationId: CONVERSATION.id });
    });

    expect(promptContents(captured)).toEqual(['first', 'one', 'second', 'two', 'third']);
    expect(userAdmission(captured)?.['parent_id']).toBe(ANSWER_TWO);
    expect(useChatStore.getState().messages).toHaveLength(6);
  });

  describe('regenerate as a sibling', () => {
    it('answers the same question again without creating a second user message', async () => {
      seedBranchedConversation(ANSWER_ONE);
      const captured = captureRequests();

      const { result } = renderHook(() => useChatStream());
      await act(async () => {
        await result.current.sendMessage('what is the capital of france', {
          conversationId: CONVERSATION.id,
          regenerateParentMessageId: USER_ONE,
        });
      });

      expect(messageWrites(captured).some((body) => body['role'] === 'user')).toBe(false);
      expect(
        captured.find((call) => isCompletionsTurn(call.url))?.body['assistant_parent_id'],
      ).toBe(USER_ONE);
      const assistantWrite = messageWrites(captured).find((body) => body['role'] === 'assistant');
      expect(assistantWrite?.['parentId']).toBe(USER_ONE);
    });

    it('stops the prompt at the question, so neither existing answer is in it', async () => {
      seedBranchedConversation(ANSWER_ONE);
      const captured = captureRequests();

      const { result } = renderHook(() => useChatStream());
      await act(async () => {
        await result.current.sendMessage('what is the capital of france', {
          conversationId: CONVERSATION.id,
          regenerateParentMessageId: USER_ONE,
        });
      });

      const contents = promptContents(captured);
      expect(contents).toEqual(['what is the capital of france']);
    });

    it('leaves the previous answer in the transcript and shows the new one', async () => {
      seedBranchedConversation(ANSWER_ONE);
      captureRequests();

      const { result } = renderHook(() => useChatStream());
      await act(async () => {
        await result.current.sendMessage('what is the capital of france', {
          conversationId: CONVERSATION.id,
          regenerateParentMessageId: USER_ONE,
          assistantMessageId: NEW_ASSISTANT,
        });
      });

      const rows = useChatStore.getState().messagesByConversation[CONVERSATION.id] ?? [];
      expect(rows.map((row) => row.id)).toContain(ANSWER_ONE);
      expect(useChatStore.getState().messages.map((row) => row.id)).toEqual([
        USER_ONE,
        NEW_ASSISTANT,
      ]);
    });

    /**
     * The error banner's Retry comes through this flow with a question that has
     * no answer yet. Converting that conversation to a tree would cost a row
     * lock on every later write for a sibling group of one.
     */
    it('leaves a conversation linear when the question has no answer to sit beside', async () => {
      useChatStore.setState({
        conversations: [CONVERSATION],
        activeConversationId: CONVERSATION.id,
      });
      useChatStore
        .getState()
        .setActiveConversationWithMessages(CONVERSATION.id, [
          message(USER_ONE, 'this one failed', { minute: 0 }),
        ]);
      const captured = captureRequests();

      const { result } = renderHook(() => useChatStream());
      await act(async () => {
        await result.current.sendMessage('this one failed', {
          conversationId: CONVERSATION.id,
          regenerateParentMessageId: USER_ONE,
        });
      });

      // The answer names its question, and the server keeps it in the line behind that one.
      const assistantWrite = messageWrites(captured).find((body) => body['role'] === 'assistant');
      expect(assistantWrite?.['parentId']).toBe(USER_ONE);
      expect(useChatStore.getState().activeLeafByConversation[CONVERSATION.id] ?? null).toBeNull();
    });

    it('asks a question again without the mark its deleted answer left', async () => {
      seedBranchedConversation(USER_TWO);
      useChatStore
        .getState()
        .updateMessage(USER_TWO, { metadata: { answerDeleted: true } }, CONVERSATION.id);
      const captured = captureRequests();

      const { result } = renderHook(() => useChatStream());
      await act(async () => {
        await result.current.sendMessage('and its population', {
          conversationId: CONVERSATION.id,
          regenerateParentMessageId: USER_TWO,
          assistantMessageId: NEW_ASSISTANT,
        });
      });

      // Saving the question again would replace its stored pictures and move the end
      // of the chat back to it, so only the mark is sent.
      const [cleared] = captured.filter((call) => call.url.endsWith(`/messages/${USER_TWO}`));
      expect(cleared?.body).toEqual({ answerDeleted: false });
      expect(messageWrites(captured).some((body) => body['id'] === USER_TWO)).toBe(false);
      expect(userAdmission(captured)).toBeUndefined();
      const question = useChatStore.getState().messages.find((row) => row.id === USER_TWO);
      expect(question?.metadata).not.toHaveProperty('answerDeleted');
      expect(useChatStore.getState().messages.at(-1)?.id).toBe(NEW_ASSISTANT);
    });

    describe('a question the server never got', () => {
      // Its own id in every case: what was sent is remembered for the life of the tab.
      let unsent = '';
      beforeEach(() => {
        unsent = crypto.randomUUID();
      });

      async function sendOffline(
        send: ReturnType<typeof useChatStream>['sendMessage'],
        id: string,
        content: string,
      ) {
        vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
        await act(async () => {
          await send(content, { conversationId: CONVERSATION.id, userMessageId: id });
        });
      }

      it('travels with its retry, so its answer has a question to hang from', async () => {
        seedBranchedConversation(ANSWER_ONE);
        const { result } = renderHook(() => useChatStream());
        await sendOffline(result.current.sendMessage, unsent, 'typed offline');
        expect(isMessageUnsent(unsent)).toBe(true);

        const captured = captureRequests();
        await act(async () => {
          await result.current.sendMessage('typed offline', {
            conversationId: CONVERSATION.id,
            regenerateParentMessageId: unsent,
          });
        });

        expect(userAdmission(captured)).toMatchObject({ id: unsent, parent_id: ANSWER_ONE });
        expect(isMessageUnsent(unsent)).toBe(false);
      });

      it('is still known to be unsent when the retry is refused as well', async () => {
        seedBranchedConversation(ANSWER_ONE);
        const { result } = renderHook(() => useChatStream());
        await sendOffline(result.current.sendMessage, unsent, 'typed offline');
        await act(async () => {
          await result.current.sendMessage('typed offline', {
            conversationId: CONVERSATION.id,
            regenerateParentMessageId: unsent,
          });
        });

        const rows = useChatStore.getState().messagesByConversation[CONVERSATION.id] ?? [];
        expect(transcriptBeforeRead(rows).saved.has(unsent)).toBe(false);
        expect(isMessageUnsent(unsent)).toBe(true);
      });

      it('is passed over by the next question, which names a parent the server has', async () => {
        seedBranchedConversation(ANSWER_ONE);
        const { result } = renderHook(() => useChatStream());
        await sendOffline(result.current.sendMessage, unsent, 'typed offline');

        const later = crypto.randomUUID();
        const captured = captureRequests();
        await act(async () => {
          await result.current.sendMessage('back online', {
            conversationId: CONVERSATION.id,
            userMessageId: later,
          });
        });

        expect(userAdmission(captured)).toMatchObject({
          id: later,
          parent_id: ANSWER_ONE,
        });
      });
    });

    describe('a limit card, which is only on this page', () => {
      /** Refuses a message whose parent it was never sent, as the server does. */
      function strictServer(refusal: (turn: number) => string | null) {
        const held = new Set([USER_ONE, ANSWER_ONE, ANSWER_TWO, USER_TWO]);
        const admissions: Array<Record<string, unknown> | undefined> = [];
        const json = (status: number, body: unknown) =>
          new Response(JSON.stringify(body), {
            status,
            headers: { 'content-type': 'application/json' },
          });
        vi.mocked(fetch).mockImplementation(async (input, init) => {
          const url = String(input);
          const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
          if (isCompletionsTurn(url)) {
            const question = body['user_message'] as Record<string, unknown> | undefined;
            admissions.push(question);
            const parent = question ? question['parent_id'] : body['assistant_parent_id'];
            if (typeof parent === 'string' && !held.has(parent)) {
              return json(503, { error: { message: 'Your message could not be saved.' } });
            }
            if (question) held.add(String(question['id']));
            const code = refusal(admissions.length);
            if (code) return json(429, { error: { message: 'Limit reached.', code } });
            held.add(String(body['assistant_message_id']));
            return mockSseStream('Answered.');
          }
          if (url.includes('/completions/runs')) return json(200, { runs: [] });
          const parent = body['parentId'];
          if (typeof parent === 'string' && !held.has(parent)) {
            return json(404, { error: { message: 'Parent message not found' } });
          }
          held.add(String(body['id']));
          return json(200, { message: { id: body['id'] } });
        });
        return admissions;
      }

      it.each([
        'flagship_weekly_limit_reached',
        'free_capacity_unavailable',
        'model_exceeds_remaining_usage',
      ])('is not named as the parent of the next message after %s', async (code) => {
        seedBranchedConversation(ANSWER_ONE);
        const admissions = strictServer((turn) => (turn === 1 ? code : null));
        const { result } = renderHook(() => useChatStream());
        const [first, second, third] = [
          crypto.randomUUID(),
          crypto.randomUUID(),
          crypto.randomUUID(),
        ];
        const send = (content: string, id: string) =>
          act(async () => {
            await result.current.sendMessage(content, {
              conversationId: CONVERSATION.id,
              userMessageId: id,
            });
          });
        await send('first', first);
        await send('second', second);
        await send('third', third);

        expect(admissions.map((question) => question?.['parent_id'])).toEqual([
          ANSWER_ONE,
          first,
          expect.any(String),
        ]);
        expect(useChatStore.getState().messages.at(-1)?.content).toBe('Answered.');
        expect(useChatStore.getState().messages.map((row) => row.content)).toEqual(
          expect.arrayContaining(['first', 'second', 'third']),
        );
      });

      it('is not named by a retry of the message after it', async () => {
        seedBranchedConversation(ANSWER_ONE);
        const admissions = strictServer((turn) =>
          turn <= 2 ? 'flagship_weekly_limit_reached' : null,
        );
        const { result } = renderHook(() => useChatStream());
        const [first, second] = [crypto.randomUUID(), crypto.randomUUID()];
        for (const [content, id] of [
          ['first', first],
          ['second', second],
        ] as const) {
          await act(async () => {
            await result.current.sendMessage(content, {
              conversationId: CONVERSATION.id,
              userMessageId: id,
            });
          });
        }
        await act(async () => {
          await result.current.sendMessage('second', {
            conversationId: CONVERSATION.id,
            regenerateParentMessageId: second,
          });
        });

        expect(admissions.map((question) => question?.['parent_id'])).toEqual([
          ANSWER_ONE,
          first,
          undefined,
        ]);
        expect(useChatStore.getState().messages.at(-1)?.content).toBe('Answered.');
      });
    });

    it('takes the placeholder back out and restores the path when nothing streams', async () => {
      seedBranchedConversation(ANSWER_ONE);
      vi.mocked(fetch).mockImplementation(async (input) => {
        if (String(input).includes('/api/llm/v1/chat/completions')) {
          return new Response(JSON.stringify({ error: { message: 'rate limited' } }), {
            status: 429,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
      });

      const { result } = renderHook(() => useChatStream());
      await act(async () => {
        await result.current.sendMessage('what is the capital of france', {
          conversationId: CONVERSATION.id,
          regenerateParentMessageId: USER_ONE,
          assistantMessageId: NEW_ASSISTANT,
        });
      });

      const rows = useChatStore.getState().messagesByConversation[CONVERSATION.id] ?? [];
      expect(rows.map((row) => row.id)).not.toContain(NEW_ASSISTANT);
      expect(useChatStore.getState().activeLeafByConversation[CONVERSATION.id]).toBe(ANSWER_ONE);
      expect(useChatStore.getState().messages.map((row) => row.id)).toEqual([USER_ONE, ANSWER_ONE]);
    });
  });

  it('keeps the replaced opening version out of the chat and the prompt', async () => {
    useChatStore.setState({ conversations: [CONVERSATION], activeConversationId: CONVERSATION.id });
    useChatStore
      .getState()
      .setActiveConversationWithMessages(
        CONVERSATION.id,
        [
          message(USER_ONE, 'QA echo one', { parentId: null, minute: 0 }),
          message(ANSWER_ONE, 'one', { parentId: USER_ONE, minute: 1, role: 'assistant' }),
          message(USER_TWO, 'QA echo two', { parentId: null, minute: 2 }),
          message(ANSWER_TWO, 'two', { parentId: USER_TWO, minute: 3, role: 'assistant' }),
        ],
        ANSWER_TWO,
      );
    const captured = captureRequests();

    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('QA echo two', {
        conversationId: CONVERSATION.id,
        regenerateParentMessageId: USER_TWO,
      });
    });

    expect(promptContents(captured)).toEqual(['QA echo two']);
    expect(useChatStore.getState().messages.map((row) => row.content)).toEqual([
      'QA echo two',
      'Around 2.1 million.',
    ]);
  });

  describe('edit as a sibling', () => {
    it('hangs the revision off the edited message and answers it in place', async () => {
      seedBranchedConversation(USER_TWO);
      const captured = captureRequests();

      const { result } = renderHook(() => useChatStream());
      await act(async () => {
        await result.current.sendMessage('and its area', {
          conversationId: CONVERSATION.id,
          userMessageParentId: ANSWER_ONE,
        });
      });

      const userWrite = userAdmission(captured);
      expect(userWrite?.['parent_id']).toBe(ANSWER_ONE);
      expect(useChatStore.getState().messages.map((row) => row.content)).toEqual([
        'what is the capital of france',
        'Paris.',
        'and its area',
        'Around 2.1 million.',
      ]);
    });

    it('keeps the original message and its reply in the tree', async () => {
      seedBranchedConversation(USER_TWO);
      captureRequests();

      const { result } = renderHook(() => useChatStream());
      await act(async () => {
        await result.current.sendMessage('and its area', {
          conversationId: CONVERSATION.id,
          userMessageParentId: ANSWER_ONE,
        });
      });

      const rows = useChatStore.getState().messagesByConversation[CONVERSATION.id] ?? [];
      expect(rows.map((row) => row.id)).toContain(USER_TWO);
    });

    it('never puts the message it replaces into the prompt', async () => {
      seedBranchedConversation(USER_TWO);
      const captured = captureRequests();

      const { result } = renderHook(() => useChatStream());
      await act(async () => {
        await result.current.sendMessage('and its area', {
          conversationId: CONVERSATION.id,
          userMessageParentId: ANSWER_ONE,
        });
      });

      expect(promptContents(captured)).toEqual([
        'what is the capital of france',
        'Paris.',
        'and its area',
      ]);
    });

    describe('editing the opening message', () => {
      function seedLinearConversation() {
        useChatStore.setState({
          conversations: [CONVERSATION],
          activeConversationId: CONVERSATION.id,
        });
        useChatStore
          .getState()
          .setActiveConversationWithMessages(CONVERSATION.id, [
            message(USER_ONE, 'what is the capital of france', { minute: 0 }),
            message(ANSWER_ONE, 'Paris.', { minute: 1, role: 'assistant' }),
            message(USER_TWO, 'and its population', { minute: 2 }),
            message(ANSWER_TWO, 'Around 2.1 million.', { minute: 3, role: 'assistant' }),
          ]);
      }

      /**
       * Null is the only way to say "root sibling"; omitting the field asks the
       * server to continue from the leaf, which would append the revision to the
       * end of the transcript instead of branching at the top.
       */
      it('asks for the root sibling group explicitly', async () => {
        seedLinearConversation();
        const captured = captureRequests();

        const { result } = renderHook(() => useChatStream());
        await act(async () => {
          await result.current.sendMessage('what is the capital of japan', {
            conversationId: CONVERSATION.id,
            userMessageParentId: null,
            userMessageId: NEW_ASSISTANT,
          });
        });

        expect(userAdmission(captured)).toHaveProperty('parent_id', null);
      });

      it('converts the conversation on the client the way the server does', async () => {
        seedLinearConversation();
        captureRequests();

        const { result } = renderHook(() => useChatStream());
        await act(async () => {
          await result.current.sendMessage('what is the capital of japan', {
            conversationId: CONVERSATION.id,
            userMessageParentId: null,
            userMessageId: NEW_ASSISTANT,
          });
        });

        const rows = useChatStore.getState().messagesByConversation[CONVERSATION.id] ?? [];
        const parents = Object.fromEntries(rows.map((row) => [row.id, row.parentId ?? null]));
        expect(parents[USER_ONE]).toBeNull();
        expect(parents[ANSWER_ONE]).toBe(USER_ONE);
        expect(parents[USER_TWO]).toBe(ANSWER_ONE);
        expect(parents[ANSWER_TWO]).toBe(USER_TWO);
        expect(parents[NEW_ASSISTANT]).toBeNull();
      });

      it('shows the revision and its own reply, and nothing from the original branch', async () => {
        seedLinearConversation();
        captureRequests();

        const { result } = renderHook(() => useChatStream());
        await act(async () => {
          await result.current.sendMessage('what is the capital of japan', {
            conversationId: CONVERSATION.id,
            userMessageParentId: null,
            userMessageId: NEW_ASSISTANT,
          });
        });

        expect(useChatStore.getState().messages.map((row) => row.content)).toEqual([
          'what is the capital of japan',
          'Around 2.1 million.',
        ]);
      });

      it('leaves the original opening turn and its whole tail in the tree', async () => {
        seedLinearConversation();
        captureRequests();

        const { result } = renderHook(() => useChatStream());
        await act(async () => {
          await result.current.sendMessage('what is the capital of japan', {
            conversationId: CONVERSATION.id,
            userMessageParentId: null,
            userMessageId: NEW_ASSISTANT,
          });
        });

        const rows = useChatStore.getState().messagesByConversation[CONVERSATION.id] ?? [];
        expect(rows.map((row) => row.id)).toEqual(
          expect.arrayContaining([USER_ONE, ANSWER_ONE, USER_TWO, ANSWER_TWO, NEW_ASSISTANT]),
        );
      });

      it('starts the prompt from the revision, not from the message it replaces', async () => {
        seedLinearConversation();
        const captured = captureRequests();

        const { result } = renderHook(() => useChatStream());
        await act(async () => {
          await result.current.sendMessage('what is the capital of japan', {
            conversationId: CONVERSATION.id,
            userMessageParentId: null,
            userMessageId: NEW_ASSISTANT,
          });
        });

        expect(promptContents(captured)).toEqual(['what is the capital of japan']);
      });
    });
  });

  describe('the continue path', () => {
    it('builds its context from the active path only', async () => {
      const rows = [
        ...branchedTranscript(),
        {
          ...message(NEW_ASSISTANT, 'The population is', {
            parentId: USER_TWO,
            minute: 4,
            role: 'assistant',
          }),
          metadata: { finishReason: 'length' },
        },
      ];
      useChatStore.setState({
        conversations: [CONVERSATION],
        activeConversationId: CONVERSATION.id,
      });
      useChatStore
        .getState()
        .setActiveConversationWithMessages(CONVERSATION.id, rows, NEW_ASSISTANT);
      const captured = captureRequests();

      const { result } = renderHook(() => useChatStream());
      await act(async () => {
        await result.current.continueGeneration(NEW_ASSISTANT);
      });

      const contents = promptContents(captured);
      expect(contents).toContain('Paris.');
      expect(contents).not.toContain('PARIS, OBVIOUSLY.');
    });
  });

  describe('a conversation nobody has branched', () => {
    it('names no parent for the question, and the question for its answer', async () => {
      useChatStore.setState({
        conversations: [CONVERSATION],
        activeConversationId: CONVERSATION.id,
      });
      useChatStore
        .getState()
        .setActiveConversationWithMessages(CONVERSATION.id, [
          message(USER_ONE, 'first', { minute: 0 }),
          message(ANSWER_ONE, 'reply', { minute: 1, role: 'assistant' }),
        ]);
      const captured = captureRequests();

      const { result } = renderHook(() => useChatStream());
      await act(async () => {
        await result.current.sendMessage('second', { conversationId: CONVERSATION.id });
      });

      const question = userAdmission(captured);
      expect(question).toBeDefined();
      expect(question).not.toHaveProperty('parent_id');
      expect(question).not.toHaveProperty('continues');
      const answers = messageWrites(captured).filter((body) => body['role'] === 'assistant');
      expect(answers.length).toBeGreaterThan(0);
      expect(answers.every((body) => body['parentId'] === question?.['id'])).toBe(true);
      expect(useChatStore.getState().activeLeafByConversation[CONVERSATION.id] ?? null).toBeNull();
      expect(promptContents(captured)).toEqual(['first', 'reply', 'second']);
    });
  });
});
