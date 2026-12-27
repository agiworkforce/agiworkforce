import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  DesktopRuntimeResponse,
  HostBridge,
  HostRunningTurns,
} from '@agiworkforce/local-runtime-contract';
import { AGENT_EVENT_SCHEMA_VERSION } from '@agiworkforce/cloud-contracts';
import { emitAppCommand } from '@shared/lib/app-commands';
import { attendServerTurn, closeServerTurns, leaveServerTurn } from '@shared/lib/server-turns';
import { useChatStore } from '@shared/stores/web-chat-store';
import { hostBridgeStub } from '@/test/host-bridge-stub';

const CHAT = '22222222-2222-4222-8222-222222222222';
const RUN = '11111111-1111-4111-8111-111111111111';
const RUNS = '/api/llm/v1/chat/completions/runs';
const RESUME = '/api/llm/v1/chat/completions/resume-device';

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
type CsrfModule = typeof import('@/lib/client/csrf');
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async (headers = {}) => headers,
  getCsrfToken: async () => 'csrf-token',
}));
type IdentityClientModule = typeof import('@/lib/identity/client');
vi.mock('@/lib/identity/client', async (importOriginal) => ({
  ...(await importOriginal<IdentityClientModule>()),
  useSession: () => ({ isLoaded: true, isSignedIn: true, userId: 'user_1' }),
}));
type SessionSnapshotModule = typeof import('@/lib/identity/useSessionSnapshot');
vi.mock('@/lib/identity/useSessionSnapshot', async (importOriginal) => {
  const capture = () => ({
    userId: 'user_1',
    sessionId: 's1',
    isCurrent: () => true,
    getToken: async () => 'token',
  });
  return {
    ...(await importOriginal<SessionSnapshotModule>()),
    useSessionSnapshot: () => capture,
  };
});

const { useServerTurns } = await import('../hooks/use-server-turns');
const { useRunningTurns } = await import('../hooks/use-running-turns');

const server = { state: 'awaiting_input', deviceId: 'this-mac', resumeStatus: 200 };
let calls: string[] = [];
let commands: {
  command: string;
  args: Record<string, unknown>;
  answer: (value: unknown) => void;
}[];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

function run() {
  const waits = server.state === 'awaiting_input';
  return {
    id: RUN,
    userId: 'user_1',
    requestId: 'agi.chat.desktop.send.55555555-5555-4555-8555-555555555555',
    conversationId: CHAT,
    originSurface: 'desktop',
    workMode: 'chat',
    state: server.state,
    provider: 'provider-1',
    model: 'model-1',
    lastEventSequence: 2,
    cancellationRequestedAt: null,
    completedAt: null,
    createdAt: '2026-12-26T00:00:00.000Z',
    updatedAt: '2026-12-26T00:00:00.000Z',
    staleForMs: 0,
    ...(waits
      ? {
          pendingDeviceStep: {
            requestedAt: '2026-12-26T00:00:00.000Z',
            deviceId: server.deviceId,
            deviceName: 'Mac',
            steps: [{ toolCallId: 'call_1', name: 'device_run_command', summary: 'Run make' }],
          },
        }
      : {}),
  };
}

const requested = () => ({
  schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
  sessionId: 'session-1',
  turnId: 'turn-1',
  sequence: 0,
  emittedAtMs: Date.now(),
  event: {
    type: 'device-step-requested',
    toolCallId: 'call_1',
    toolName: 'device_run_command',
    deviceId: server.deviceId,
    deviceName: 'Mac',
    summary: 'Run make in folder',
    input: { rootId: 'root', command: 'make' },
    expiresAtMs: Date.now() + 15 * 60_000,
  },
});

const settle = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const named = (command: string) => commands.filter((entry) => entry.command === command);

/** The page that showed the chat is gone, and nothing on the next one shows it. */
async function openWithTurnLeft() {
  const setRunningTurns = vi.fn<(turns: HostRunningTurns) => void>();
  const host = Object.assign(window.agiHost!, { setRunningTurns });
  const page = renderHook(() => {
    useServerTurns();
    useRunningTurns(host);
  });
  await settle();
  const hook = {};
  act(() => attendServerTurn({ kind: 'chat', id: CHAT, runId: RUN }, hook));
  act(() => leaveServerTurn({ kind: 'chat', id: CHAT }, hook, { sawEnd: false }));
  await settle();
  return { page, last: () => setRunningTurns.mock.calls.at(-1)?.[0] };
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-26T00:00:00.000Z') });
  Object.assign(server, { state: 'awaiting_input', deviceId: 'this-mac', resumeStatus: 200 });
  calls = [];
  commands = [];
  window.agiHost = hostBridgeStub({
    deviceSteps: { rejoin: true },
    invokeRuntime: (async (command: string, args: Record<string, unknown> = {}) => {
      if (command === 'device_host_declaration') {
        return { ok: true, value: { deviceId: 'this-mac', capabilities: [], roots: [] } };
      }
      return new Promise<DesktopRuntimeResponse>((resolve) => {
        const answer = (value: unknown) => resolve({ ok: true, value });
        commands.push({ command, args, answer });
        if (command === 'device_step_end') answer(true);
      });
    }) as HostBridge['invokeRuntime'],
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const [path] = String(input).split('?');
      const method = init?.method ?? 'GET';
      if (method === 'POST') calls.push(path!);
      if (path === RESUME) {
        if (server.resumeStatus === 200) server.state = 'running';
        return new Response('data: [DONE]\n\n', { status: server.resumeStatus });
      }
      if (path === `${RUNS}/${RUN}` && method === 'POST') {
        server.state = 'cancelled';
        return json({ run: run() }, 202);
      }
      if (path === `${RUNS}/${RUN}`) {
        const after = Number(new URL(String(input), 'http://localhost').searchParams.get('after'));
        const events = after < 0 ? [requested()] : [];
        return json({ run: run(), events, nextAfterSequence: 2 });
      }
      return json({ runs: [], nextCursor: null });
    }),
  );
});

afterEach(() => {
  closeServerTurns();
  delete window.agiHost;
  window.localStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  useChatStore.setState({ streamingConversationIds: [], loadingConversationIds: [] });
});

describe('a turn no page shows that waits for this computer', () => {
  it('is counted once as using this computer, is answered and goes on', async () => {
    const { page, last } = await openWithTurnLeft();
    expect(named('shell_run')).toHaveLength(1);
    expect(last()).toEqual({ running: [CHAT], onThisComputer: [CHAT] });

    await settle(20_000);
    expect(named('shell_run')).toHaveLength(1);
    named('shell_run')[0]!.answer({ exitCode: 0, stdout: 'ok' });
    await settle(100);
    expect(calls).toEqual([RESUME]);
    expect(last()).toEqual({ running: [CHAT], onThisComputer: [] });

    server.state = 'completed';
    await settle(10_000);
    expect(last()).toEqual({ running: [], onThisComputer: [] });
    page.unmount();
  });

  it('is ended with its question by Stop All Agents', async () => {
    const { page, last } = await openWithTurnLeft();
    act(() => emitAppCommand('stop-running-turns'));
    await settle(1_500);
    expect(named('device_step_end').map(({ args }) => args['stepId'])).toEqual([`${RUN}:call_1`]);
    expect(calls).toEqual([`${RUNS}/${RUN}`]);
    expect(last()).toEqual({ running: [], onThisComputer: [] });
    page.unmount();
  });

  it('is left to the page that shows it again, with its question still open', async () => {
    const { page } = await openWithTurnLeft();
    act(() => attendServerTurn({ kind: 'chat', id: CHAT, runId: RUN }, {}));
    await settle(100);
    named('shell_run')[0]!.answer({ exitCode: 0, stdout: 'ok' });
    await settle(10_000);
    expect(named('device_step_end')).toEqual([]);
    expect(calls).toEqual([]);
    page.unmount();
  });

  it('has what an earlier page began ended when its run is over', async () => {
    const { page } = await openWithTurnLeft();
    page.unmount();
    closeServerTurns();
    expect(named('shell_run')).toHaveLength(1);
    expect(named('device_step_end')).toEqual([]);

    server.state = 'cancelled';
    const next = await openWithTurnLeft();
    await settle(10_000);
    expect(named('shell_run')).toHaveLength(1);
    expect(named('device_step_end')[0]!.args['stepId']).toBe(`${RUN}:call_1`);
    expect(next.last()).toEqual({ running: [], onThisComputer: [] });
    next.page.unmount();
  });

  it('does not wait on when the server refuses what the step gave', async () => {
    server.resumeStatus = 400;
    const { page, last } = await openWithTurnLeft();
    named('shell_run')[0]!.answer({ exitCode: 0, stdout: 'ok' });
    await settle(10_000);
    expect(calls).toEqual([RESUME, `${RUNS}/${RUN}`]);
    expect(last()).toEqual({ running: [], onThisComputer: [] });
    page.unmount();
  });

  it('is not work here when it waits for another computer', async () => {
    server.deviceId = 'mac-studio';
    const { page, last } = await openWithTurnLeft();
    await settle(10_000);
    expect(commands).toEqual([]);
    expect(last()).toEqual({ running: [], onThisComputer: [] });
    page.unmount();
  });
});
