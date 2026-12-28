import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __resetComposerDraftStorageForTests } from '@/features/chat/components/Composer/composer-draft-storage';
import { __resetSavedCopiesForTests } from '@/features/chat/lib/cached-transcript';
import {
  __resetUnsentQuestionsForTests,
  noteCorrectedQuestion,
  takeUnsentQuestions,
} from '@/features/chat/lib/unsent-questions';
import { AGENT_EVENT_SCHEMA_VERSION } from '@agiworkforce/types';
import { useThinkingStore } from '@shared/stores/thinking-store';
import { useChatStore, type Message } from '@shared/stores/web-chat-store';
import {
  IN_FLIGHT_TURN_RECHECK_MS,
  IN_FLIGHT_TURN_SETTLED_EVENT,
  announceTranscriptReread,
  announceTurnMayRun,
} from './inFlightTurnRecovery';
import { useChatStream } from './useChatStream';

const toastError = vi.hoisted(() => vi.fn());
type SonnerModule = typeof import('sonner');
type CsrfModule = typeof import('@/lib/client/csrf');

vi.mock('sonner', async (importOriginal) => {
  const actual = await importOriginal<SonnerModule>();
  return { ...actual, toast: Object.assign(vi.fn(), actual.toast, { error: toastError }) };
});

vi.mock('@clerk/nextjs', async () => {
  const { createClerkSessionFixture } = await import('../identity/__tests__/clerk-session-fixture');
  return createClerkSessionFixture(() => ({
    getToken: async () => 'session-token',
    userId: 'user-1',
    isSignedIn: true,
    isLoaded: true,
    sessionId: 'session-1',
  }));
});

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  getCsrfToken: async () => 'csrf-token',
  addCsrfHeaders: async (headers: HeadersInit = {}) => ({ ...headers }),
}));

const CHAT = {
  id: '3fbd1b2c-6f57-4a0e-9c2f-0f5b7a2e4c11',
  title: 'Two tabs',
  createdAt: '2026-12-26T10:00:00.000Z',
  updatedAt: '2026-12-26T10:00:00.000Z',
  isTemporary: false,
};
const Q1 = '11111111-1111-4111-8111-111111111111';
const A1 = '22222222-2222-4222-8222-222222222222';
const A1B = '33333333-3333-4333-8333-333333333333';
const Q2 = '44444444-4444-4444-8444-444444444444';
const RUN = '55555555-5555-4555-8555-555555555555';
const RUNNING_SENTENCE =
  'This conversation already has a response in progress. Stop it before sending a new message.';

const row = (
  id: string,
  role: Message['role'],
  minute: number,
  extra: Partial<Message> = {},
): Message => ({
  id,
  role,
  content: `words of ${id.slice(0, 4)}`,
  createdAt: new Date(Date.parse(CHAT.createdAt) + minute * 60_000).toISOString(),
  ...extra,
});
const LINE = [row(Q1, 'user', 0), row(A1, 'assistant', 1)];
const VERSIONS = [
  row(Q1, 'user', 0, { parentId: null }),
  row(A1, 'assistant', 1, { parentId: Q1 }),
  row(A1B, 'assistant', 2, { parentId: Q1 }),
];

interface Sent {
  path: string;
  method: string;
  body: Record<string, unknown>;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
const running = (question: { saved?: boolean; beingAnswered?: boolean } = {}) =>
  json(
    {
      error: {
        code: 'conversation_run_in_progress',
        message: RUNNING_SENTENCE,
        run_id: RUN,
        question_saved: question.saved === true,
        question_being_answered: question.beingAnswered === true,
      },
    },
    409,
  );
const answer = (text: string) =>
  new Response(
    `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\ndata: [DONE]\n\n`,
    { status: 200 },
  );

function serve(turn: () => Response | Promise<Response>, runs: unknown[] = []): Sent[] {
  const sent: Sent[] = [];
  vi.mocked(fetch).mockImplementation(async (input, init) => {
    const path = new URL(String(input), 'http://localhost').pathname;
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    sent.push({ path, method: init?.method ?? 'GET', body });
    if (path === '/api/llm/v1/chat/completions') return turn();
    if (path === '/api/llm/v1/chat/completions/runs') return json({ runs });
    if (path.startsWith('/api/llm/v1/chat/completions/runs/')) return json({}, 404);
    return json({ message: { id: body['id'] } });
  });
  return sent;
}

const savedMessages = (sent: Sent[]) =>
  sent.filter(({ path, method }) => method === 'POST' && path.endsWith('/messages'));
const asksAfterRuns = (sent: Sent[]) =>
  sent.filter(({ path }) => path === '/api/llm/v1/chat/completions/runs').length;

function open(rows: Message[], leafId: string | null = null, chat = CHAT): void {
  useChatStore.setState({ conversations: [chat], activeConversationId: chat.id });
  useChatStore.getState().setActiveConversationWithMessages(chat.id, rows, leafId);
}

/** What a page loaded after this one finds under the chat. */
function afterReload(conversationId: string | null = CHAT.id): string[] {
  __resetUnsentQuestionsForTests();
  __resetComposerDraftStorageForTests();
  return takeUnsentQuestions(conversationId, () => false).map(({ text }) => text);
}

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  __resetComposerDraftStorageForTests();
  __resetUnsentQuestionsForTests();
  __resetSavedCopiesForTests();
  useChatStore.getState().reset();
  useThinkingStore.getState().setEnabled(false);
  toastError.mockReset();
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a message sent while another tab is being answered', () => {
  it('goes back to the caller, is saved nowhere, and has the chat read again', async () => {
    open(LINE);
    const sent = serve(() => running());
    const reread = vi.fn();
    window.addEventListener(IN_FLIGHT_TURN_SETTLED_EVENT, reread);
    const { result } = renderHook(() => useChatStream());

    let taken = true;
    await act(async () => {
      taken = await result.current.sendMessage('from tab two', { conversationId: CHAT.id });
    });

    expect(taken).toBe(false);
    expect(useChatStore.getState().messages.map(({ id }) => id)).toEqual([Q1, A1]);
    expect(savedMessages(sent)).toEqual([]);
    expect(reread).toHaveBeenCalledOnce();
    expect(toastError).toHaveBeenCalledWith(RUNNING_SENTENCE, expect.anything());
    window.removeEventListener(IN_FLIGHT_TURN_SETTLED_EVENT, reread);
  });

  it('leaves the reader on the version they had', async () => {
    open(VERSIONS, A1);
    serve(() => running());
    const { result } = renderHook(() => useChatStream());

    await act(async () => {
      await result.current.sendMessage('from tab two', { conversationId: CHAT.id });
    });

    expect(useChatStore.getState().activeLeafByConversation[CHAT.id]).toBe(A1);
    expect(useChatStore.getState().messagesByConversation[CHAT.id]).toHaveLength(3);
  });

  it('stays when the running answer is its own, and is not asked again', async () => {
    open(LINE);
    const sent = serve(() => running({ saved: true, beingAnswered: true }));
    const { result } = renderHook(() => useChatStream());

    let taken = false;
    await act(async () => {
      taken = await result.current.sendMessage('sent before', {
        conversationId: CHAT.id,
        userMessageId: Q2,
      });
    });

    expect(taken).toBe(true);
    expect(useChatStore.getState().messages.map(({ id }) => id)).toEqual([Q1, A1, Q2]);
    expect(savedMessages(sent)).toEqual([]);
    expect(toastError).not.toHaveBeenCalled();
    expect(afterReload()).toEqual([]);
  });

  it('stays and says why it is not answered when the chat holds it but another one is', async () => {
    open(LINE);
    const sent = serve(() => running({ saved: true }));
    const { result } = renderHook(() => useChatStream());

    let taken = false;
    await act(async () => {
      taken = await result.current.sendMessage('sent before', {
        conversationId: CHAT.id,
        userMessageId: Q2,
      });
    });

    expect(taken).toBe(true);
    expect(useChatStore.getState().messages.map(({ id }) => id)).toEqual([Q1, A1, Q2]);
    expect(savedMessages(sent)).toEqual([]);
    expect(toastError).toHaveBeenCalledWith(RUNNING_SENTENCE, expect.anything());
  });

  it('leaves an answer alone that was to be continued', async () => {
    const cut = row(A1, 'assistant', 1, { metadata: { finishReason: 'length' } });
    open([LINE[0]!, cut]);
    const sent = serve(() => running());
    const { result } = renderHook(() => useChatStream());

    await act(async () => {
      await result.current.continueGeneration(A1);
    });

    expect(sent.some(({ path }) => path === '/api/llm/v1/chat/completions')).toBe(true);
    expect(useChatStore.getState().messages.at(-1)).toMatchObject({
      content: cut.content,
      isStreaming: false,
    });
    expect(useChatStore.getState().messages.at(-1)?.error).toBeFalsy();
    expect(savedMessages(sent)).toEqual([]);
  });

  it('shows the running turn once the chat was read again', async () => {
    open(LINE);
    const run = { id: RUN, state: 'running', staleForMs: 10 };
    const runs: unknown[] = [];
    const sent = serve(() => running(), runs);
    renderHook(() => useChatStream());
    await act(async () => undefined);
    expect(asksAfterRuns(sent)).toBe(0);

    await act(async () => {
      useChatStore
        .getState()
        .setActiveConversationWithMessages(CHAT.id, [...LINE, row(Q2, 'user', 2)], null);
      runs.push(run);
      announceTranscriptReread(CHAT.id);
    });

    await vi.waitFor(() =>
      expect(useChatStore.getState().loadingConversationIds).toContain(CHAT.id),
    );
  });

  it('shows it as well when the turn asks an earlier question again', async () => {
    open(LINE);
    const sent = serve(() => running(), [{ id: RUN, state: 'running', staleForMs: 10 }]);
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('from tab two', { conversationId: CHAT.id });
    });
    expect(asksAfterRuns(sent)).toBe(0);

    await act(async () => announceTranscriptReread(CHAT.id));

    await vi.waitFor(() =>
      expect(useChatStore.getState().loadingConversationIds).toContain(CHAT.id),
    );
  });
});

describe('an answer that is being asked again', () => {
  const NEW = '66666666-6666-4666-8666-666666666666';
  const run = {
    id: RUN,
    userId: 'user-1',
    requestId: `agi.chat.web.send.${NEW}`,
    conversationId: CHAT.id,
    originSurface: 'web',
    workMode: 'chat',
    state: 'running',
    provider: 'qa-provider',
    model: 'qa-model',
    lastEventSequence: 1,
    cancellationRequestedAt: null,
    completedAt: null,
    createdAt: '2026-12-26T11:00:00.000Z',
    updatedAt: '2026-12-26T11:00:01.000Z',
  };
  const events = [
    { type: 'lifecycle', phase: 'started' },
    { type: 'text-delta', delta: 'line 1' },
  ].map((event, sequence) => ({
    schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
    sessionId: CHAT.id,
    turnId: NEW,
    sequence,
    emittedAtMs: Date.parse(run.createdAt) + sequence,
    event,
  }));
  const serveRun = (): Sent[] => {
    const sent: Sent[] = [];
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const { pathname, searchParams } = new URL(String(input), 'http://localhost');
      sent.push({ path: pathname, method: init?.method ?? 'GET', body: {} });
      if (pathname === '/api/llm/v1/chat/completions') return running();
      if (pathname === '/api/llm/v1/chat/completions/runs') {
        return json({ runs: [{ ...run, staleForMs: 0 }] });
      }
      const after = Number(searchParams.get('afterSequence') ?? -1);
      const news = events.filter(({ sequence }) => sequence > after);
      return json({ run, events: news, nextAfterSequence: 1 });
    });
    return sent;
  };
  const asked = (question: Message): Message => ({
    ...question,
    metadata: { answeringRunId: RUN },
  });
  const shown = () => useChatStore.getState().messages.map(({ id }) => id);
  const all = () =>
    (useChatStore.getState().messagesByConversation[CHAT.id] ?? []).map(({ id }) => id);
  const A2 = '88888888-8888-4888-8888-888888888888';

  it.each<[string, Message[], string | null, string[]]>([
    [
      'after a reload, beside the half answer',
      [asked(LINE[0]!), row(A1, 'assistant', 1, { metadata: { finishReason: 'stopped' } })],
      null,
      [Q1, NEW],
    ],
    [
      'after a reload, beside the red line of a failed send',
      [asked(LINE[0]!), row(A1, 'assistant', 1, { error: true })],
      null,
      [Q1, NEW],
    ],
    ['in a chat with versions', [asked(VERSIONS[0]!), ...VERSIONS.slice(1)], A1B, [Q1, NEW]],
    [
      'under an earlier question',
      [asked(LINE[0]!), LINE[1]!, row(Q2, 'user', 2), row(A2, 'assistant', 3)],
      null,
      [Q1, NEW],
    ],
    [
      'without hiding a message that came meanwhile',
      [asked(LINE[0]!), row(Q2, 'user', 2)],
      null,
      [Q1, NEW, Q2],
    ],
  ])('is followed %s', async (_name, rows, leafId, path) => {
    open(rows, leafId);
    serveRun();
    const page = renderHook(() => useChatStream());

    await vi.waitFor(() =>
      expect(useChatStore.getState().messages.find(({ id }) => id === NEW)).toMatchObject({
        content: 'line 1',
        isStreaming: true,
      }),
    );
    expect(shown()).toEqual(path);
    expect(all()).toEqual(expect.arrayContaining([...rows.map(({ id }) => id), NEW]));
    expect(useChatStore.getState().loadingConversationIds).toContain(CHAT.id);
    page.unmount();
  });

  it('is followed in a tab that reads the chat again', async () => {
    open(LINE);
    const sent = serveRun();
    const page = renderHook(() => useChatStream());
    await act(async () => undefined);
    expect(asksAfterRuns(sent)).toBe(0);

    await act(async () => {
      open([asked(LINE[0]!), LINE[1]!]);
      announceTranscriptReread(CHAT.id);
    });

    await vi.waitFor(() => expect(shown()).toEqual([Q1, NEW]));
    page.unmount();
  });

  it('is not asked after once the page has the answer of that run', async () => {
    const answered = row(A1, 'assistant', 1, {
      metadata: { cloudAgentRun: { runId: RUN } as never },
    });
    open([asked(LINE[0]!), answered]);
    const sent = serveRun();
    renderHook(() => useChatStream());
    await act(async () => announceTranscriptReread(CHAT.id));
    expect(asksAfterRuns(sent)).toBe(0);
  });

  it('has the chat read again before it shows, when the page has not got its question', async () => {
    open(LINE);
    serveRun();
    // The page reads a chat again only while nothing in it is loading.
    const reread = vi.fn(() =>
      useChatStore.getState().loadingConversationIds.includes(CHAT.id) ? 'refused' : 'read',
    );
    window.addEventListener(IN_FLIGHT_TURN_SETTLED_EVENT, reread);
    const page = renderHook(() => useChatStream());
    await act(async () => {
      await page.result.current.sendMessage('refused', { conversationId: CHAT.id });
    });
    // The first read came back before it knew the question another tab asked.
    await act(async () => announceTranscriptReread(CHAT.id));
    await vi.waitFor(() => expect(reread).toHaveBeenCalledTimes(2));
    expect(reread.mock.results.map(({ value }) => value)).toEqual(['read', 'read']);

    await act(async () => {
      open([...LINE, asked(row(Q2, 'user', 2))]);
      announceTranscriptReread(CHAT.id);
    });

    await vi.waitFor(() => expect(shown()).toEqual([Q1, A1, Q2, NEW]));
    page.unmount();
    window.removeEventListener(IN_FLIGHT_TURN_SETTLED_EVENT, reread);
  });

  it('is found after a reload that came before the answer had begun', async () => {
    vi.useFakeTimers({ now: Date.parse(run.createdAt) + 1_000, shouldAdvanceTime: true });
    open(LINE);
    const sent = serveRun();
    const reread = vi.fn();
    window.addEventListener(IN_FLIGHT_TURN_SETTLED_EVENT, reread);
    const page = renderHook(() => useChatStream());
    try {
      await act(async () => undefined);
      expect(asksAfterRuns(sent)).toBe(0);

      await act(async () => announceTurnMayRun(CHAT.id));
      await vi.waitFor(() => expect(reread).toHaveBeenCalledOnce());
      // The chat still holds the earlier turn, and is not read in a circle for it.
      await act(async () => announceTranscriptReread(CHAT.id));
      expect(reread).toHaveBeenCalledOnce();
      await act(() => vi.advanceTimersByTimeAsync(IN_FLIGHT_TURN_RECHECK_MS));
      await vi.waitFor(() => expect(reread).toHaveBeenCalledTimes(2));

      await act(async () => {
        open([asked(row(Q2, 'user', 2))]);
        announceTranscriptReread(CHAT.id);
      });
      await vi.waitFor(() => expect(shown()).toEqual([Q2, NEW]));
    } finally {
      page.unmount();
      window.removeEventListener(IN_FLIGHT_TURN_SETTLED_EVENT, reread);
      vi.useRealTimers();
    }
  });
});

describe('the place a message names', () => {
  const question = (sent: Sent[]) =>
    sent.find(({ path }) => path === '/api/llm/v1/chat/completions')?.body['user_message'];

  it('is only the last one shown for a new message, and the place itself for an edit', async () => {
    open(VERSIONS, A1B);
    const sent = serve(() => answer('Fine.'));
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('go on', { conversationId: CHAT.id });
    });
    expect(question(sent)).toMatchObject({ parent_id: A1B, continues: true });

    sent.length = 0;
    await act(async () => {
      await result.current.sendMessage('go on, edited', {
        conversationId: CHAT.id,
        userMessageParentId: A1B,
      });
    });
    expect(question(sent)).toMatchObject({ parent_id: A1B });
    expect(question(sent)).not.toHaveProperty('continues');
  });

  const tooMany = () =>
    json({ error: { code: 'concurrent_turn_limit_reached', message: 'One at a time.' } }, 429);
  const savedQuestion = (sent: Sent[]) =>
    savedMessages(sent).find(({ body }) => body['role'] === 'user')?.body;

  it('is only the last one shown for a message the page saves itself, and its place for an edit', async () => {
    open(VERSIONS, A1B);
    const sent = serve(tooMany);
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('go on', { conversationId: CHAT.id });
    });
    expect(savedQuestion(sent)).toMatchObject({ parentId: A1B, continues: true });

    open(VERSIONS, A1B);
    sent.length = 0;
    await act(async () => {
      await result.current.sendMessage('go on, edited', {
        conversationId: CHAT.id,
        userMessageParentId: A1B,
      });
    });
    expect(savedQuestion(sent)).toMatchObject({ parentId: A1B });
    expect(savedQuestion(sent)).not.toHaveProperty('continues');
  });

  it('keeps the way to the chat that takes the plan’s place on the refused reply', async () => {
    const running = '0190a000-0000-4000-8000-0000000000c1';
    open(VERSIONS, A1B);
    serve(() =>
      json(
        {
          error: {
            code: 'concurrent_turn_limit_reached',
            message: 'One at a time.',
            running_chat: { conversation_id: running, title: 'Tea prices' },
          },
        },
        429,
      ),
    );
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('go on', { conversationId: CHAT.id });
    });
    const refused = useChatStore.getState().messagesByConversation[CHAT.id]?.at(-1);
    expect(refused?.metadata?.runningChat).toEqual({ conversationId: running });
  });

  it('is only the last one shown for a message whose turn was stopped before it was answered', async () => {
    open(VERSIONS, A1B);
    let refuse = (_error: unknown): void => undefined;
    const sent = serve(() => new Promise<Response>((_resolve, reject) => (refuse = reject)));
    const { result } = renderHook(() => useChatStream());
    let turn: Promise<boolean> = Promise.resolve(false);
    await act(async () => {
      turn = result.current.sendMessage('go on', { conversationId: CHAT.id });
      await vi.waitFor(() => expect(question(sent)).toBeDefined());
    });
    await act(async () => {
      result.current.stopGeneration(CHAT.id);
      refuse(new DOMException('stopped', 'AbortError'));
      await turn;
    });
    expect(savedQuestion(sent)).toMatchObject({ parentId: A1B, continues: true });
  });

  it('is the question for an answer that was stopped, in a chat without versions too', async () => {
    open(LINE);
    let stop = (): void => undefined;
    const sent = serve(
      () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(
                new TextEncoder().encode(
                  `data: ${JSON.stringify({ choices: [{ delta: { content: 'line 1' } }] })}\n\n`,
                ),
              );
              stop = () => controller.error(new DOMException('stopped', 'AbortError'));
            },
          }),
          { status: 200 },
        ),
    );
    const { result } = renderHook(() => useChatStream());
    let turn: Promise<boolean> = Promise.resolve(false);
    await act(async () => {
      turn = result.current.sendMessage('a long one', {
        conversationId: CHAT.id,
        userMessageId: Q2,
      });
      await vi.waitFor(() =>
        expect(useChatStore.getState().messages.at(-1)?.content).toContain('line 1'),
      );
    });
    await act(async () => {
      result.current.stopGeneration(CHAT.id);
      stop();
      await turn;
    });

    await vi.waitFor(() => expect(savedMessages(sent)).not.toHaveLength(0));
    const saves = savedMessages(sent).map(({ body }) => body);
    expect(saves.every((body) => body['role'] === 'assistant' && body['parentId'] === Q2)).toBe(
      true,
    );
  });
});

describe('the words of a message the server never got', () => {
  const offline = () => Promise.reject(new TypeError('Failed to fetch'));
  const nothingReachable = () =>
    vi.mocked(fetch).mockImplementation(async () => {
      throw new TypeError('Failed to fetch');
    });

  it('are there after a reload, for a message and for an edit', async () => {
    open(VERSIONS, A1B);
    nothingReachable();
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('lost send?', { conversationId: CHAT.id });
      await result.current.sendMessage('lost edit?', {
        conversationId: CHAT.id,
        userMessageParentId: null,
      });
    });
    expect(afterReload()).toEqual(['lost send?', 'lost edit?']);
  });

  it('are gone, with every wording before it, once the corrected message is answered', async () => {
    open(VERSIONS, A1B);
    nothingReachable();
    const { result } = renderHook(() => useChatStream());
    const [first, second, third] = [Q2, RUN, '77777777-7777-4777-8777-777777777777'];
    const edit = (words: string, userMessageId: string, corrected?: string) =>
      act(async () => {
        if (corrected) noteCorrectedQuestion(userMessageId, corrected);
        await result.current.sendMessage(words, {
          conversationId: CHAT.id,
          userMessageId,
          ...(corrected ? { userMessageParentId: A1B } : {}),
        });
      });
    await edit('wrong words', first!);
    await edit('still wrong', second!, first);
    serve(() => answer('Fine.'));
    await edit('right words', third!, second);
    expect(afterReload()).toEqual([]);
  });

  it('are there when the new chat itself could not be saved', async () => {
    const placeholder = { ...CHAT, id: '66666666-6666-4666-8666-666666666666' };
    open([], null, placeholder);
    nothingReachable();
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('my first long question', {
        conversationId: placeholder.id,
        ensureConversationId: async () => null,
        startsTemporaryChat: false,
      });
    });
    expect(afterReload(null)).toEqual(['my first long question']);
  });

  it('move with the chat once it is saved', async () => {
    const placeholder = { ...CHAT, id: '66666666-6666-4666-8666-666666666666' };
    open([], null, placeholder);
    serve(offline);
    const { result } = renderHook(() => useChatStream());
    const sending = act(async () => {
      nothingReachable();
      await result.current.sendMessage('my first long question', {
        conversationId: placeholder.id,
        ensureConversationId: async () => CHAT.id,
        startsTemporaryChat: false,
      });
    });
    await sending;
    expect(afterReload(null)).toEqual([]);
    expect(takeUnsentQuestions(CHAT.id, () => false)).toMatchObject([
      { text: 'my first long question' },
    ]);
  });

  it('are gone once the server answers, or holds the message', async () => {
    open(LINE);
    serve(() => answer('Fine.'));
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('arrives', { conversationId: CHAT.id });
    });
    expect(afterReload()).toEqual([]);

    open(LINE);
    serve(() => json({ error: { message: 'rate limited' } }, 429));
    await act(async () => {
      await result.current.sendMessage('refused but saved', { conversationId: CHAT.id });
    });
    expect(afterReload()).toEqual([]);
  });

  it('are never kept for a temporary chat', async () => {
    const temporary = { ...CHAT, isTemporary: true };
    open(LINE, null, temporary);
    nothingReachable();
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.sendMessage('leaves nothing', { conversationId: CHAT.id });
      await result.current.sendMessage('nor this', {
        conversationId: CHAT.id,
        ensureConversationId: async () => null,
        startsTemporaryChat: true,
      });
    });
    expect(afterReload()).toEqual([]);
    expect(afterReload(null)).toEqual([]);
    expect(JSON.stringify({ ...window.localStorage })).not.toContain('leaves nothing');
  });
});
