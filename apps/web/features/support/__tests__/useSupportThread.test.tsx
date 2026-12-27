import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type {
  SupportConversationView,
  SupportMessageView,
} from '@agiworkforce/cloud-contracts/support';
import { nextPollDelay, useSupportThread } from '../hooks/useSupportThread';
import { hasUnseenActivity } from '../lib/last-seen';

type CsrfModule = typeof import('@/lib/client/csrf');
type HostModule = typeof import('@/features/desktop-host/lib/host');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: (headers: Record<string, string> = {}) => Promise.resolve(headers),
}));
vi.mock('@/features/desktop-host/lib/host', async (importOriginal) => ({
  ...(await importOriginal<HostModule>()),
  isDesktopHost: () => false,
}));

function conversation(overrides: Partial<SupportConversationView> = {}): SupportConversationView {
  return {
    id: 'conv-1',
    referenceId: 'S-1',
    title: null,
    status: 'active',
    handler: 'ai',
    createdAt: '2026-12-13T10:00:00.000Z',
    lastActivityAt: '2026-12-13T10:00:00.000Z',
    lastSeq: 0,
    case: null,
    assistantPending: false,
    ...overrides,
  } as SupportConversationView;
}

function userMessage(seq: number, body: string, clientMessageId: string): SupportMessageView {
  return {
    seq,
    author: 'user',
    kind: 'message',
    eventType: null,
    authorDisplayName: null,
    body,
    createdAt: '2026-12-13T10:00:00.000Z',
    clientMessageId,
    payload: {},
  };
}

function aiMessage(
  seq: number,
  body: string,
  createdAt = new Date().toISOString(),
): SupportMessageView {
  return {
    seq,
    author: 'ai',
    kind: 'message',
    eventType: null,
    authorDisplayName: null,
    body,
    createdAt,
    clientMessageId: null,
    payload: {
      turn: 'answer',
      citations: [],
      abstention: null,
      offeredActions: [],
      humanOffered: false,
      verifiedFacts: [],
    },
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

type Route = (url: string, init?: RequestInit) => Response | Promise<Response>;

function installFetch(route: Route) {
  const calls: { url: string; method: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({
        url,
        method: init?.method ?? 'GET',
        body: init?.body ? JSON.parse(String(init.body)) : null,
      });
      return route(url, init);
    }),
  );
  return calls;
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  window.sessionStorage.clear();
  window.localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('useSupportThread', () => {
  it('starts a conversation on the first message and shows it delivered only once the server stored it', async () => {
    let resolveSend: (response: Response) => void = () => undefined;
    const calls = installFetch((url, init) => {
      if (url === '/api/support/conversations' && init?.method === 'POST') {
        return json({ conversation: conversation(), replayed: false });
      }
      if (url.endsWith('/messages')) {
        return new Promise<Response>((resolve) => {
          resolveSend = resolve;
        });
      }
      return json({
        conversation: conversation({ lastSeq: 1, assistantPending: true }),
        messages: [],
        nextAfter: 1,
        hasMore: false,
        pollIntervalMs: 2000,
      });
    });
    const onCreated = vi.fn();
    const { result } = renderHook(() =>
      useSupportThread({
        conversationId: null,
        active: true,
        surface: 'marketing',
        onConversationCreated: onCreated,
      }),
    );

    act(() => {
      result.current.send('  My invoice is wrong  ');
    });
    expect(result.current.outgoing).toMatchObject([
      { body: 'My invoice is wrong', status: 'sending' },
    ]);
    expect(result.current.messages).toEqual([]);

    await waitFor(() => {
      expect(onCreated).toHaveBeenCalledWith('conv-1');
    });
    const create = calls.find((call) => call.url === '/api/support/conversations');
    expect(create?.body).toMatchObject({ surface: 'marketing', productSurface: 'web' });

    const sent = calls.find((call) => call.url.endsWith('/messages'));
    const clientMessageId = (sent?.body as { clientMessageId: string }).clientMessageId;
    expect(result.current.outgoing[0]?.status).toBe('sending');

    await act(async () => {
      resolveSend(
        json({
          conversation: conversation({ lastSeq: 1, assistantPending: true }),
          message: userMessage(1, 'My invoice is wrong', clientMessageId),
          replies: [],
          nextAfter: 1,
          assistantPending: true,
          replayed: false,
        }),
      );
    });

    await waitFor(() => {
      expect(result.current.outgoing).toEqual([]);
    });
    expect(result.current.messages.map((message) => message.seq)).toEqual([1]);
    expect(result.current.assistantPending).toBe(true);
  });

  it('retries a failed send with the same client id, so the server stores it once', async () => {
    let attempt = 0;
    const calls = installFetch((url, init) => {
      if (url.endsWith('/messages')) {
        attempt += 1;
        if (attempt === 1) throw new TypeError('Failed to fetch');
        const sentId = (JSON.parse(String(init?.body)) as { clientMessageId: string })
          .clientMessageId;
        return json({
          conversation: conversation({ lastSeq: 3 }),
          message: userMessage(3, 'retry me', sentId),
          replies: [],
          nextAfter: 3,
          assistantPending: false,
          replayed: false,
        });
      }
      return json({
        conversation: conversation({ lastSeq: 2 }),
        messages: [aiMessage(2, 'earlier')],
        nextAfter: 2,
        hasMore: false,
        pollIntervalMs: 60_000,
      });
    });
    const { result } = renderHook(() =>
      useSupportThread({
        conversationId: 'conv-1',
        active: true,
        surface: 'app',
        onConversationCreated: vi.fn(),
      }),
    );
    await waitFor(() => {
      expect(result.current.load).toBe('ready');
    });

    act(() => {
      result.current.send('retry me');
    });
    await waitFor(() => {
      expect(result.current.outgoing[0]?.status).toBe('failed');
    });
    expect(result.current.outgoing[0]?.failure).toEqual({ kind: 'offline' });

    const id = result.current.outgoing[0]?.clientMessageId ?? '';
    act(() => {
      result.current.retry(id);
    });
    await waitFor(() => {
      expect(result.current.outgoing).toEqual([]);
    });
    const sends = calls.filter((call) => call.url.endsWith('/messages'));
    expect(sends).toHaveLength(2);
    expect(sends.map((call) => (call.body as { clientMessageId: string }).clientMessageId)).toEqual(
      [id, id],
    );
  });

  it('polls after the cursor at the server interval and stops while the tab is hidden', async () => {
    const afters: string[] = [];
    let served = 0;
    installFetch((url) => {
      afters.push(new URL(url, 'http://localhost').searchParams.get('after') ?? '');
      served += 1;
      return json({
        conversation: conversation({ lastSeq: served }),
        messages: [aiMessage(served, `reply ${String(served)}`)],
        nextAfter: served,
        hasMore: false,
        pollIntervalMs: 1000,
      });
    });
    const { result } = renderHook(() =>
      useSupportThread({
        conversationId: 'conv-1',
        active: true,
        surface: 'app',
        onConversationCreated: vi.fn(),
      }),
    );
    await waitFor(() => {
      expect(result.current.messages).toHaveLength(1);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    await waitFor(() => {
      expect(result.current.messages).toHaveLength(2);
    });
    expect(afters.slice(0, 2)).toEqual(['0', '1']);

    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    const before = afters.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(afters.length).toBe(before);

    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => {
      expect(afters.length).toBe(before + 1);
    });
  });

  it('stops reading a quiet thread on a page nobody touches, and reads it on the next touch', async () => {
    const calls = installFetch(() =>
      json({
        conversation: conversation({ lastSeq: 1 }),
        messages: [],
        nextAfter: 1,
        hasMore: false,
        pollIntervalMs: 2_000,
      }),
    );
    const { unmount } = renderHook(() =>
      useSupportThread({
        conversationId: 'conv-1',
        active: true,
        surface: 'app',
        onConversationCreated: vi.fn(),
      }),
    );
    await act(async () => void (await vi.advanceTimersByTimeAsync(12 * 60_000)));
    const untouched = calls.length;
    expect(untouched).toBeGreaterThan(5);
    await act(async () => void (await vi.advanceTimersByTimeAsync(12 * 60 * 60_000)));
    expect(calls).toHaveLength(untouched);

    await act(async () => {
      document.dispatchEvent(new Event('keydown'));
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(calls).toHaveLength(untouched + 1);
    unmount();
  });

  it('stops the typing state when the server says the assistant is no longer answering', async () => {
    let pending = true;
    installFetch(() =>
      json({
        conversation: conversation({ lastSeq: 1, assistantPending: pending }),
        messages: [],
        nextAfter: 1,
        hasMore: false,
        pollIntervalMs: 1000,
      }),
    );
    const { result } = renderHook(() =>
      useSupportThread({
        conversationId: 'conv-1',
        active: true,
        surface: 'app',
        onConversationCreated: vi.fn(),
      }),
    );
    await waitFor(() => {
      expect(result.current.assistantPending).toBe(true);
    });
    pending = false;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    await waitFor(() => {
      expect(result.current.assistantPending).toBe(false);
    });
  });

  it('shows a conversation the caller does not own as missing', async () => {
    installFetch(() =>
      json({ error: { code: 'NOT_FOUND', details: { reason: 'conversation_not_found' } } }, 404),
    );
    const { result } = renderHook(() =>
      useSupportThread({
        conversationId: 'not-mine',
        active: true,
        surface: 'app',
        onConversationCreated: vi.fn(),
      }),
    );
    await waitFor(() => {
      expect(result.current.load).toBe('missing');
    });
  });

  it('keeps nothing it read of a conversation it no longer gets, except words not sent yet', async () => {
    let gone = false;
    const calls = installFetch((url, init) => {
      if (gone) return json({ error: { code: 'NOT_FOUND' } }, 404);
      if (init?.method === 'POST') return json({}, 503);
      return url.includes('after=0')
        ? json({
            conversation: conversation({ lastSeq: 1 }),
            messages: [userMessage(1, 'I was charged twice', 'client-1')],
            nextAfter: 1,
            hasMore: false,
            pollIntervalMs: 4_000,
          })
        : json({
            conversation: conversation({ lastSeq: 1 }),
            messages: [],
            nextAfter: 1,
            hasMore: false,
            pollIntervalMs: 4_000,
          });
    });
    const { result } = renderHook(() =>
      useSupportThread({
        conversationId: 'conv-1',
        active: true,
        surface: 'marketing',
        onConversationCreated: vi.fn(),
      }),
    );
    await waitFor(() => {
      expect(result.current.messages).toHaveLength(1);
    });
    act(() => {
      result.current.send('And once more today');
    });
    await waitFor(() => {
      expect(result.current.outgoing[0]?.status).toBe('failed');
    });

    gone = true;
    act(() => {
      result.current.reload();
    });
    await waitFor(() => {
      expect(result.current.load).toBe('missing');
    });
    expect(result.current.messages).toEqual([]);
    expect(result.current.conversation).toBeNull();
    expect(result.current.outgoing.map((item) => item.body)).toEqual(['And once more today']);

    gone = false;
    calls.length = 0;
    act(() => {
      result.current.reload();
    });
    await waitFor(() => {
      expect(result.current.messages).toHaveLength(1);
    });
    expect(calls[0]?.url).toContain('after=0');
  });

  it('reads a long conversation page by page until the server has no more', async () => {
    const afters: number[] = [];
    installFetch((url) => {
      const after = Number(new URL(url, 'http://localhost').searchParams.get('after'));
      afters.push(after);
      const start = after + 1;
      const end = Math.min(after + 100, 250);
      const page = Array.from({ length: Math.max(0, end - start + 1) }, (_, index) =>
        aiMessage(start + index, `message ${String(start + index)}`),
      );
      return json({
        conversation: conversation({ lastSeq: 250 }),
        messages: page,
        nextAfter: end,
        hasMore: end < 250,
        pollIntervalMs: 60_000,
      });
    });
    const { result } = renderHook(() =>
      useSupportThread({
        conversationId: 'conv-1',
        active: true,
        surface: 'app',
        onConversationCreated: vi.fn(),
      }),
    );
    await waitFor(() => {
      expect(result.current.messages).toHaveLength(250);
    });
    expect(afters.slice(0, 3)).toEqual([0, 100, 200]);
    expect(result.current.messages.at(-1)?.seq).toBe(250);
  });

  describe('a specialist answers between two reads', () => {
    const staffReply = (seq: number): SupportMessageView => ({
      seq,
      author: 'agent',
      kind: 'message',
      eventType: null,
      authorDisplayName: 'Sam',
      body: 'I have fixed it.',
      createdAt: new Date().toISOString(),
      clientMessageId: null,
      payload: {},
    });
    const closedEvent = (seq: number): SupportMessageView => ({
      seq,
      author: 'system',
      kind: 'event',
      eventType: 'conversation_closed',
      authorDisplayName: null,
      body: 'You closed this conversation.',
      createdAt: new Date().toISOString(),
      clientMessageId: null,
      payload: { by: 'customer' },
    });

    /** Seq 1 is read, the specialist's seq 2 is not, and whatever the customer does gets seq 3. */
    async function openThread(options: { readsFail?: () => boolean } = {}) {
      const rows: SupportMessageView[] = [userMessage(1, 'It is broken', 'first-message')];
      const view = () => conversation({ handler: 'human', lastSeq: rows.length });
      installFetch((url, init) => {
        if (init?.method === 'POST') {
          rows.push(staffReply(2));
          if (url.endsWith('/messages')) {
            const sent = JSON.parse(String(init.body)) as { clientMessageId: string; body: string };
            const message = userMessage(3, sent.body, sent.clientMessageId);
            rows.push(message);
            return json({
              conversation: view(),
              message,
              replies: [],
              nextAfter: 3,
              assistantPending: false,
              replayed: false,
            });
          }
          const event = closedEvent(3);
          rows.push(event);
          return json({
            conversation: view(),
            case: null,
            commitment: null,
            events: [event],
            nextAfter: 3,
            alreadyOpen: false,
          });
        }
        if (options.readsFail?.()) return json({ error: {} }, 500);
        const after = Number(new URL(url, 'http://localhost').searchParams.get('after'));
        const messages = rows.filter((row) => row.seq > after);
        return json({
          conversation: view(),
          messages,
          nextAfter: messages.at(-1)?.seq ?? after,
          hasMore: false,
          pollIntervalMs: 60_000,
        });
      });
      const { result } = renderHook(() =>
        useSupportThread({
          conversationId: 'conv-1',
          active: true,
          surface: 'app',
          onConversationCreated: vi.fn(),
        }),
      );
      await waitFor(() => {
        expect(result.current.messages.map((message) => message.seq)).toEqual([1]);
      });
      return result;
    }

    it.each([
      ['a message', (thread: ReturnType<typeof useSupportThread>) => thread.send('Hello?')],
      [
        'a request for a person',
        (thread: ReturnType<typeof useSupportThread>) =>
          void thread.escalate({ reason: 'user_requested' }),
      ],
      ['closing', (thread: ReturnType<typeof useSupportThread>) => void thread.close('resolved')],
    ])('shows the answer above what the customer did next: %s', async (_what, customerDoes) => {
      const result = await openThread();
      act(() => customerDoes(result.current));
      await waitFor(() => {
        expect(result.current.messages.map((message) => message.seq)).toEqual([1, 2, 3]);
      });
      expect(result.current.messages[1]?.body).toBe('I have fixed it.');
    });

    it('keeps the conversation marked as having news until the answer was read', async () => {
      let down = false;
      const result = await openThread({ readsFail: () => down });
      down = true;
      act(() => result.current.send('Hello?'));
      await waitFor(() => {
        expect(result.current.messages.map((message) => message.seq)).toEqual([1, 3]);
      });
      expect(hasUnseenActivity('conv-1', 3)).toBe(true);
    });
  });

  describe('what the customer did themselves is no news to them', () => {
    /** Seq 1 is read; no read answers after that. Their words get seq 2, and the event the next. */
    async function openThread() {
      let reads = 0;
      let answer: (() => void) | null = null;
      const eventAt = (seq: number): SupportMessageView => ({
        seq,
        author: 'system',
        kind: 'event',
        eventType: 'case_opened',
        authorDisplayName: null,
        body: 'Your request is with the support team.',
        createdAt: new Date().toISOString(),
        clientMessageId: null,
        payload: {},
      });
      installFetch(async (_url, init) => {
        if (init?.method === 'POST') {
          const sent = JSON.parse(String(init.body)) as Record<string, string>;
          const words = sent['body'] ?? sent['details'];
          const last = words ? 3 : 2;
          await new Promise<void>((resolve) => {
            answer = resolve;
          });
          const message = words ? userMessage(2, words, sent['clientMessageId'] ?? 'x') : null;
          return json({
            conversation: conversation({ lastSeq: last }),
            message,
            replies: [eventAt(last)],
            events: [eventAt(last)],
            case: null,
            commitment: null,
            nextAfter: last,
            alreadyOpen: false,
            assistantPending: false,
            replayed: false,
          });
        }
        reads += 1;
        if (reads > 1) return new Promise<Response>(() => undefined);
        return json({
          conversation: conversation({ lastSeq: 1 }),
          messages: [aiMessage(1, 'What is wrong?')],
          nextAfter: 1,
          hasMore: false,
          pollIntervalMs: 60_000,
        });
      });
      const view = renderHook(
        ({ id }: { id: string | null }) =>
          useSupportThread({
            conversationId: id,
            active: true,
            surface: 'app',
            onConversationCreated: vi.fn(),
          }),
        { initialProps: { id: 'conv-1' as string | null } },
      );
      await waitFor(() => {
        expect(hasUnseenActivity('conv-1', 1)).toBe(false);
      });
      const answered = async () => {
        await waitFor(() => {
          expect(answer).not.toBeNull();
        });
        await act(async () => {
          answer?.();
          await vi.advanceTimersByTimeAsync(0);
        });
      };
      return { ...view, answered };
    }

    it.each([
      ['a message', 3, (thread: ReturnType<typeof useSupportThread>) => thread.send('It broke.')],
      [
        'a request for a person with words',
        3,
        (thread: ReturnType<typeof useSupportThread>) =>
          void thread.escalate({ reason: 'user_requested', details: 'It broke.' }),
      ],
      [
        'closing',
        2,
        (thread: ReturnType<typeof useSupportThread>) => void thread.close('resolved'),
      ],
    ])('counts %s as seen before the next read answers', async (_what, last, customerDoes) => {
      const { result, answered } = await openThread();
      act(() => customerDoes(result.current));
      await answered();
      await waitFor(() => {
        expect(result.current.messages.at(-1)?.seq).toBe(last);
      });
      expect(result.current.messages).toHaveLength(last);
      expect(hasUnseenActivity('conv-1', last)).toBe(false);
      expect(hasUnseenActivity('conv-1', last + 1)).toBe(true);
    });

    it('counts it as seen when the customer left before it was answered', async () => {
      const { result, rerender, answered } = await openThread();
      act(() => result.current.send('It broke.'));
      rerender({ id: null });
      await answered();
      await waitFor(() => {
        expect(hasUnseenActivity('conv-1', 3)).toBe(false);
      });
    });
  });

  describe('poll schedule', () => {
    const hint = 3_000;
    const at = (
      msSinceActivity: number,
      extra: Partial<Parameters<typeof nextPollDelay>[0]> = {},
    ) =>
      nextPollDelay({
        hintMs: hint,
        assistantPending: false,
        msSinceActivity,
        failures: 0,
        ...extra,
      });

    it('reads at the server pace while an answer is being written, however quiet the thread', () => {
      expect(at(60 * 60_000, { assistantPending: true })).toBe(hint);
    });

    it('reads at the server pace within two minutes of the last message', () => {
      expect(at(0)).toBe(hint);
      expect(at(119_000)).toBe(hint);
    });

    it('backs off to 15 s, then 30 s, as the thread stays quiet', () => {
      expect(at(2 * 60_000)).toBe(15_000);
      expect(at(9 * 60_000)).toBe(15_000);
      expect(at(10 * 60_000)).toBe(30_000);
      expect(at(Number.POSITIVE_INFINITY)).toBe(30_000);
    });

    it('never reads faster than the server asks', () => {
      expect(at(60 * 60_000, { hintMs: 45_000 })).toBe(45_000);
    });

    it('backs off further after failures, up to a minute', () => {
      expect(at(0, { failures: 1 })).toBe(6_000);
      expect(at(60 * 60_000, { failures: 3 })).toBe(60_000);
    });

    it('averages two reads a minute for a messenger left open on a quiet thread', () => {
      const delays: number[] = [];
      let elapsed = 30 * 60_000;
      while (delays.length < 20) {
        const delay = at(elapsed);
        delays.push(delay);
        elapsed += delay;
      }
      const perMinute = (delays.length * 60_000) / delays.reduce((sum, delay) => sum + delay, 0);
      expect(perMinute).toBe(2);
    });
  });

  it('opening an old conversation polls at the quiet pace, not the live one', async () => {
    const afters: string[] = [];
    installFetch((url) => {
      afters.push(new URL(url, 'http://localhost').searchParams.get('after') ?? '');
      return json({
        conversation: conversation({ lastSeq: 1 }),
        messages: afters.length === 1 ? [aiMessage(1, 'old', '2026-01-01T00:00:00.000Z')] : [],
        nextAfter: 1,
        hasMore: false,
        pollIntervalMs: 3000,
      });
    });
    renderHook(() =>
      useSupportThread({
        conversationId: 'conv-1',
        active: true,
        surface: 'app',
        onConversationCreated: vi.fn(),
      }),
    );
    await waitFor(() => {
      expect(afters).toHaveLength(1);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });
    expect(afters).toHaveLength(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(11_000);
    });
    expect(afters).toHaveLength(2);
  });
});
