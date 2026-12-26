import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HostRunningTurns } from '@agiworkforce/local-runtime-contract';
import { toast } from 'sonner';
import { emitAppCommand } from '@shared/lib/app-commands';
import {
  attendServerTurn,
  closeServerTurns,
  leaveServerTurn,
  unattendedServerTurns,
} from '@shared/lib/server-turns';
import { useChatStore } from '@shared/stores/web-chat-store';
import { IN_FLIGHT_TURN_RECHECK_MS } from '@/lib/hooks/inFlightTurnRecovery';
import { hostBridgeStub } from '@/test/host-bridge-stub';

const CHAT = '22222222-2222-4222-8222-222222222222';
const RUN = '11111111-1111-4111-8111-111111111111';
const CODE = '33333333-3333-4333-8333-333333333333';
const RUNS = '/api/llm/v1/chat/completions/runs';

const identity = vi.hoisted(() => ({
  current: { isLoaded: true, isSignedIn: true, userId: 'user_1' as string | null },
}));
const server = vi.hoisted(() => ({
  runState: 'running',
  staleForMs: 0,
  activeRun: true,
  codeTurns: [] as { turnId: string; stopReason: string | null; createdAt: string }[],
  calls: [] as string[],
}));

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('@/lib/client/csrf', () => ({ addCsrfHeaders: async (headers = {}) => headers }));
vi.mock('@/features/code/services/cloud-code-api', () => ({
  createOwnedCloudCodeApi: () => ({
    get: async () => {
      server.calls.push('GET code');
      return { turns: server.codeTurns };
    },
    cancelAgentTurn: async (sessionId: string, turnId?: string) => {
      server.calls.push(`POST cancel ${sessionId} ${turnId}`);
      server.codeTurns = server.codeTurns.map((turn) => ({ ...turn, stopReason: 'cancelled' }));
    },
  }),
}));
vi.mock('@/lib/identity/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/identity/client')>()),
  useSession: () => identity.current,
}));
vi.mock('@/lib/identity/useSessionSnapshot', () => {
  const capture = () =>
    identity.current.userId
      ? {
          userId: identity.current.userId,
          sessionId: 's1',
          isCurrent: () => true,
          getToken: async () => 'token',
        }
      : null;
  return { useSessionSnapshot: () => capture };
});

const { useServerTurns } = await import('../hooks/use-server-turns');
const { useRunningTurns } = await import('../hooks/use-running-turns');

function run(state = server.runState) {
  return {
    id: RUN,
    userId: 'user_1',
    requestId: 'request-1',
    conversationId: CHAT,
    originSurface: 'desktop',
    workMode: 'agiwork',
    state,
    provider: 'provider-1',
    model: 'model-1',
    lastEventSequence: -1,
    cancellationRequestedAt: null,
    completedAt: null,
    createdAt: '2026-12-26T00:00:00.000Z',
    updatedAt: '2026-12-26T00:00:00.000Z',
    staleForMs: server.staleForMs,
  };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

function openPage() {
  const setRunningTurns = vi.fn<(turns: HostRunningTurns) => void>();
  const host = hostBridgeStub({ setRunningTurns });
  const page = renderHook(() => {
    useServerTurns();
    useRunningTurns(host);
  });
  return {
    reports: () => setRunningTurns.mock.calls.map(([turns]) => turns.running),
    /** A `loadURL`: the page is gone, and nothing in it had a chance to say so. */
    replace: () => {
      page.unmount();
      act(() =>
        useChatStore.setState({ streamingConversationIds: [], loadingConversationIds: [] }),
      );
      return openPage();
    },
    unmount: () => page.unmount(),
  };
}

const cancels = () => server.calls.filter((call) => call.startsWith('POST'));
const settle = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-26T00:00:00.000Z') });
  identity.current = { isLoaded: true, isSignedIn: true, userId: 'user_1' };
  Object.assign(server, {
    runState: 'running',
    staleForMs: 0,
    activeRun: true,
    codeTurns: [],
    calls: [],
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      server.calls.push(`${method} ${url.split('?')[0]}`);
      if (url.startsWith(`${RUNS}?conversationId=`)) {
        return json({ runs: server.activeRun ? [run()] : [], nextCursor: null });
      }
      if (url.startsWith(`${RUNS}/${RUN}`)) {
        if (method === 'POST') {
          server.runState = 'cancelled';
          return json({ run: run() }, 202);
        }
        return json({ run: run(), events: [], nextAfterSequence: -1 });
      }
      return json({}, 404);
    }),
  );
});

afterEach(() => {
  vi.mocked(toast.error).mockClear();
  closeServerTurns();
  window.localStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  useChatStore.setState({ streamingConversationIds: [], loadingConversationIds: [] });
});

describe('what our servers still do after the page that showed it', () => {
  it('is the first thing a new page reports, and Stop there ends it', async () => {
    const page = openPage();
    await settle();
    expect(page.reports()).toEqual([[]]);
    attendServerTurn({ kind: 'chat', id: CHAT, runId: RUN }, {});

    const next = page.replace();
    await settle();
    expect(next.reports()).toEqual([[CHAT]]);
    expect(cancels()).toEqual([]);

    act(() => emitAppCommand('stop-running-turns'));
    await settle(1_500);
    expect(cancels()).toEqual([`POST ${RUNS}/${RUN}`]);
    expect(next.reports().at(-1)).toEqual([]);
    expect(window.localStorage.getItem('agi.server-turns')).toBeNull();
    next.unmount();
  });

  it('says nothing before it knows who is signed in', async () => {
    identity.current = { isLoaded: false, isSignedIn: false, userId: null };
    const page = openPage();
    await settle();
    expect(page.reports()).toEqual([]);
    page.unmount();
  });

  it('is finished here when the hook that streamed it goes, and its chat stops showing work', async () => {
    const page = openPage();
    await settle();
    const hook = {};
    act(() => {
      attendServerTurn({ kind: 'chat', id: CHAT, runId: RUN }, hook);
      useChatStore.setState({ loadingConversationIds: [CHAT], streamingConversationIds: [CHAT] });
    });
    act(() => emitAppCommand('stop-running-turns'));
    await settle(500);
    expect(cancels()).toEqual([]);

    act(() => leaveServerTurn({ kind: 'chat', id: CHAT }, hook, { sawEnd: false }));
    await settle();
    expect(page.reports().at(-1)).toEqual([CHAT]);

    server.runState = 'completed';
    await settle(IN_FLIGHT_TURN_RECHECK_MS);
    expect(page.reports().at(-1)).toEqual([]);
    const { loadingConversationIds, streamingConversationIds } = useChatStore.getState();
    expect([...loadingConversationIds, ...streamingConversationIds]).toEqual([]);
    page.unmount();
  });

  it.each([
    ['waits for the person', () => (server.runState = 'awaiting_input')],
    ['is dead on the server', () => (server.staleForMs = 24 * 60 * 60_000)],
  ])('is not at work once it %s', async (_name, change) => {
    const page = openPage();
    attendServerTurn({ kind: 'chat', id: CHAT, runId: RUN }, {});
    change();
    const next = page.replace();
    await settle(100);
    expect(next.reports().at(-1)).toEqual([]);
    next.unmount();
  });

  it('is found by its chat when the page went before the server named the run', async () => {
    const page = openPage();
    attendServerTurn({ kind: 'chat', id: CHAT }, {});
    server.activeRun = false;
    const next = page.replace();
    await settle(100);
    expect(next.reports().at(-1)).toEqual([CHAT]);

    act(() => emitAppCommand('stop-running-turns'));
    await settle(100);
    server.activeRun = true;
    await settle(3_000);
    expect(cancels()).toEqual([`POST ${RUNS}/${RUN}`]);
    expect(next.reports().at(-1)).toEqual([]);
    next.unmount();
  });

  it('gives an approval time to reach the run it was given for', async () => {
    const page = openPage();
    attendServerTurn({ kind: 'chat', id: CHAT, runId: RUN, resumed: true }, {});
    server.runState = 'awaiting_input';
    const next = page.replace();
    await settle(100);
    expect(next.reports()).toEqual([[CHAT]]);
    await settle(20_000);
    expect(next.reports().at(-1)).toEqual([]);
    next.unmount();
  });

  it('gives up a Stop our servers never answer, and can be told again', async () => {
    const page = openPage();
    attendServerTurn({ kind: 'chat', id: CHAT }, {});
    vi.mocked(fetch).mockRejectedValue(new TypeError('offline'));
    const next = page.replace();
    await settle(100);
    act(() => emitAppCommand('stop-running-turns'));
    await settle(60_000);
    expect(toast.error).toHaveBeenCalledTimes(1);
    act(() => emitAppCommand('stop-running-turns'));
    await settle(60_000);
    expect(toast.error).toHaveBeenCalledTimes(2);
    expect(next.reports()).toEqual([[CHAT]]);
    next.unmount();
  });

  it('stays reported while the server cannot be asked', async () => {
    const page = openPage();
    attendServerTurn({ kind: 'chat', id: CHAT, runId: RUN }, {});
    vi.mocked(fetch).mockRejectedValue(new TypeError('offline'));
    const next = page.replace();
    await settle(60_000);
    expect(next.reports()).toEqual([[CHAT]]);
    next.unmount();
  });

  it('covers a coding turn, and ends when the session says the turn did', async () => {
    const page = openPage();
    attendServerTurn({ kind: 'code', id: CODE, runId: 'turn_1' }, {});
    server.codeTurns = [{ turnId: 'turn_1', stopReason: null, createdAt: '2026-12-25T23:00:00Z' }];
    const next = page.replace();
    await settle(100);
    expect(next.reports()).toEqual([[CODE]]);

    act(() => emitAppCommand('stop-running-turns'));
    await settle(1_500);
    expect(cancels()).toEqual([`POST cancel ${CODE} turn_1`]);
    expect(next.reports().at(-1)).toEqual([]);
    next.unmount();
  });

  it('belongs to one account', async () => {
    const page = openPage();
    attendServerTurn({ kind: 'chat', id: CHAT, runId: RUN }, {});
    page.unmount();
    identity.current = { isLoaded: true, isSignedIn: true, userId: 'user_2' };
    const next = openPage();
    await settle();
    expect(next.reports()).toEqual([[]]);
    next.unmount();
  });
});

describe('with a second window', () => {
  it('leaves a turn to the window that has it, and takes it over when that one goes', async () => {
    const waiting: (() => void)[] = [];
    vi.stubGlobal('navigator', {
      ...navigator,
      locks: {
        request: async (
          _name: string,
          options: { ifAvailable?: boolean },
          callback: (lock: object | null) => unknown,
        ) => {
          if (options.ifAvailable) return callback(null);
          await new Promise<void>((resolve) => waiting.push(resolve));
          return callback({});
        },
      },
    });
    window.localStorage.setItem(
      'agi.server-turns',
      JSON.stringify({
        account: 'user_1',
        turns: [{ kind: 'chat', id: CHAT, runId: RUN, since: Date.now() }],
      }),
    );
    const page = openPage();
    await settle(50);
    act(() => emitAppCommand('stop-running-turns'));
    await settle(50);
    expect(page.reports()).toEqual([[]]);
    expect(server.calls).toEqual([]);

    waiting.shift()?.();
    await settle(50);
    expect(page.reports().at(-1)).toEqual([CHAT]);
    act(() => emitAppCommand('stop-running-turns'));
    await settle(1_500);
    expect(cancels()).toEqual([`POST ${RUNS}/${RUN}`]);
    expect(unattendedServerTurns()).toEqual([]);
    page.unmount();
  });
});
