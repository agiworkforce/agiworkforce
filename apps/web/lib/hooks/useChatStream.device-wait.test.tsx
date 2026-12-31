import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  DesktopRuntimeEvent,
  DesktopRuntimeResponse,
  HostBridge,
} from '@agiworkforce/local-runtime-contract';
import { AGENT_EVENT_SCHEMA_VERSION } from '@agiworkforce/cloud-contracts';
import { settledActivityStatus } from '@agiworkforce/unified-chat';
import { useChatStore, type Message } from '@shared/stores/web-chat-store';
import { closeServerTurns, openServerTurns } from '@shared/lib/server-turns';
import { hostBridgeStub } from '@/test/host-bridge-stub';
import { conversationsWithStepsHere, deviceStepProgress } from '@/features/desktop-host';
import { __resetDeviceStepsHereForTests } from '@/features/desktop-host/lib/device-step-run';
import { useServerTurns } from '@/features/desktop-host/hooks/use-server-turns';
import { useChatStream, __resetPendingTurnsForTests } from './useChatStream';

type CsrfModule = typeof import('@/lib/client/csrf');

const authMocks = vi.hoisted(() => ({ getToken: vi.fn(), loaded: true }));

vi.mock('@clerk/nextjs', async () => {
  const { createClerkSessionFixture } = await import('../identity/__tests__/clerk-session-fixture');
  return createClerkSessionFixture(() => ({
    getToken: authMocks.getToken,
    userId: 'user-1',
    isSignedIn: true,
    isLoaded: authMocks.loaded,
    sessionId: 'session-1',
  }));
});

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  getCsrfToken: async () => 'csrf-token',
  addCsrfHeaders: async (headers: HeadersInit = {}) => ({
    ...headers,
    'x-csrf-token': 'csrf-token',
  }),
}));

const CHAT = '22222222-2222-4222-8222-222222222222';
const RUN = '11111111-1111-4111-8111-111111111111';
const RUNS = '/api/llm/v1/chat/completions/runs';
const SEND = '/api/llm/v1/chat/completions';
const RESUME = '/api/llm/v1/chat/completions/resume-device';
const APPROVE = '/api/llm/v1/chat/completions/approve';
const ANSWER = '/api/llm/v1/chat/completions/resume-input';
const THIS_MAC = 'device-this';
const START = new Date('2026-12-26T10:00:00.000Z');
const STEP_TTL_MS = 15 * 60_000;

type AgentEventBody = Record<string, unknown> & { type: string };

interface Envelope {
  schemaVersion: typeof AGENT_EVENT_SCHEMA_VERSION;
  sessionId: string;
  turnId: string;
  sequence: number;
  emittedAtMs: number;
  event: AgentEventBody;
}

const server = {
  state: 'running',
  journal: [] as Envelope[],
  /** The steps the run was paused for, which the server names only while it keeps them. */
  pause: null as null | {
    atMs: number;
    deviceId: string;
    deviceName: string;
    steps: { toolCallId: string; name: string; summary: string }[];
  },
  cancelled: 0,
  resumes: [] as Record<string, unknown>[],
  onSend: null as null | (() => Promise<Response> | Response),
  onResume: null as null | (() => Promise<Response> | Response),
  onApprove: null as null | (() => Promise<Response> | Response),
  onAnswer: null as null | (() => Promise<Response> | Response),
  /** What an answer about the run waits for on its way, by how many events were asked for. */
  holdRun: null as null | ((limit: number) => Promise<void> | undefined),
  saveMs: 0,
};

function journal(event: AgentEventBody): Envelope {
  const envelope: Envelope = {
    schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
    sessionId: 'session-1',
    turnId: 'turn-1',
    sequence: server.journal.length,
    emittedAtMs: Date.now(),
    event,
  };
  server.journal.push(envelope);
  return envelope;
}

const frame = (delta: Record<string, unknown>) => ({ choices: [{ index: 0, delta }] });
const eventFrame = (envelope: Envelope) => frame({ x_agent_event: envelope });

function sse(frames: unknown[]): Response {
  const body = `${frames.map((entry) => `data: ${JSON.stringify(entry)}\n\n`).join('')}data: [DONE]\n\n`;
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream',
      'X-AGI-Agent-Run-Id': RUN,
      'X-AGI-Agent-Run-URL': `${RUNS}/${RUN}`,
    },
  });
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

interface StepOptions {
  callId?: string;
  name?: string;
  summary?: string;
  input?: Record<string, unknown>;
  deviceId?: string;
  deviceName?: string;
}

function pausesForStep({
  callId = 'call_1',
  name = 'device_read_file',
  summary = 'Read notes.txt in folder',
  input = { tool: 'device_read_file', rootId: 'root', path: 'notes.txt' },
  deviceId = THIS_MAC,
  deviceName = 'This Mac',
}: StepOptions = {}): unknown[] {
  const expiresAtMs = Date.now() + STEP_TTL_MS;
  server.state = 'awaiting_input';
  server.pause = {
    atMs: Date.now(),
    deviceId,
    deviceName,
    steps: [{ toolCallId: callId, name, summary }],
  };
  return [
    frame({
      x_device_step_request: {
        tool_call_id: callId,
        name,
        device_id: deviceId,
        device_name: deviceName,
        summary,
        input,
        expires_at_ms: expiresAtMs,
      },
    }),
    eventFrame(
      journal({
        type: 'device-step-requested',
        toolCallId: callId,
        toolName: name,
        deviceId,
        deviceName,
        summary,
        input,
        expiresAtMs,
      }),
    ),
    eventFrame(
      journal({
        type: 'task-state-changed',
        taskId: 'turn-1',
        state: 'awaiting_input',
        previousState: 'running',
        summary: 'The agent is waiting for a step to run on your device.',
      }),
    ),
    eventFrame(journal({ type: 'lifecycle', phase: 'paused' })),
  ];
}

function goesOnAfterStep(answer: string, callId = 'call_1', outcome = 'completed'): unknown[] {
  server.state = 'running';
  const frames = [
    eventFrame(journal({ type: 'device-step-resolved', toolCallId: callId, outcome })),
    ...(answer
      ? [eventFrame(journal({ type: 'text-delta', delta: answer })), frame({ content: answer })]
      : []),
    eventFrame(
      journal({
        type: 'task-state-changed',
        taskId: 'turn-1',
        state: 'completed',
        previousState: 'running',
        summary: 'Done',
      }),
    ),
    eventFrame(journal({ type: 'stop', reason: 'end-turn' })),
  ];
  server.state = 'completed';
  return frames;
}

function run() {
  const { pause, state } = server;
  const kept = state === 'awaiting_input' && pause && Date.now() - pause.atMs < STEP_TTL_MS;
  return {
    id: RUN,
    userId: 'user-1',
    requestId: 'agi.chat.desktop.send.55555555-5555-4555-8555-555555555555',
    conversationId: CHAT,
    originSurface: 'desktop',
    workMode: 'chat',
    state: server.state,
    provider: 'provider-1',
    model: 'model-1',
    lastEventSequence: server.journal.length - 1,
    cancellationRequestedAt: null,
    completedAt: null,
    createdAt: START.toISOString(),
    updatedAt: START.toISOString(),
    staleForMs: 0,
    ...(kept
      ? {
          pendingDeviceStep: {
            requestedAt: new Date(pause.atMs).toISOString(),
            deviceId: pause.deviceId,
            deviceName: pause.deviceName,
            steps: pause.steps,
          },
        }
      : {}),
  };
}

async function answerFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(String(input instanceof Request ? input.url : input), 'http://localhost');
  if (init?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  if (url.pathname === SEND) return server.onSend!();
  if (url.pathname === APPROVE) return server.onApprove!();
  if (url.pathname === ANSWER) return server.onAnswer!();
  if (url.pathname === RESUME) {
    server.resumes.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    return server.onResume!();
  }
  if (url.pathname === `${RUNS}/${RUN}`) {
    if (init?.method === 'POST') {
      server.cancelled += 1;
      if (server.state !== 'completed') {
        server.state = 'cancelled';
        journal({
          type: 'task-state-changed',
          taskId: 'turn-1',
          state: 'cancelled',
          previousState: 'awaiting_input',
          summary: 'Agent work was cancelled while it waited for your device.',
        });
      }
      return json({ run: run() });
    }
    const after = Number(url.searchParams.get('after') ?? -1);
    const limit = Number(url.searchParams.get('limit') ?? 100);
    const events = server.journal.filter(({ sequence }) => sequence > after).slice(0, limit);
    const answer = json({
      run: run(),
      events,
      nextAfterSequence: events.at(-1)?.sequence ?? after,
    });
    await server.holdRun?.(limit);
    return answer;
  }
  if (url.pathname === RUNS) return json({ runs: [], nextCursor: null });
  const saved = init?.body ? (JSON.parse(String(init.body)) as { id?: string }) : {};
  if (server.saveMs > 0) await new Promise((resolve) => setTimeout(resolve, server.saveMs));
  return json({ id: saved.id, message: { id: saved.id } });
}

interface Step {
  command: string;
  args: Record<string, unknown>;
  answer: (response: DesktopRuntimeResponse) => void;
}

let steps: Step[] = [];
let ended: string[] = [];
let emit: (event: DesktopRuntimeEvent) => void = () => undefined;

function useThisComputer(overrides: Partial<HostBridge> = {}): void {
  const listeners = new Set<(event: DesktopRuntimeEvent) => void>();
  emit = (event) => {
    for (const listener of [...listeners]) listener(event);
  };
  window.agiHost = hostBridgeStub({
    shell: 'electron',
    deviceSteps: { rejoin: true },
    onRuntimeEvent: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    invokeRuntime: (async (command: string, args: Record<string, unknown> = {}) => {
      if (command === 'device_host_declaration') {
        return {
          ok: true,
          value: {
            deviceId: THIS_MAC,
            deviceName: 'This Mac',
            platform: 'darwin',
            appVersion: '1.0.0',
            capabilities: ['filesystem.read', 'shell.execute'],
            roots: [{ id: 'root', name: 'folder', path: '/tmp/folder' }],
          },
        };
      }
      // This computer names no profile, so no chat here waits to be registered first.
      if (command === 'device_registry_profile') {
        return { ok: false, error: { code: 'unknown-command', message: 'Unknown command.' } };
      }
      if (command === 'device_step_end') {
        ended.push(String(args['stepId']));
        return { ok: true, value: true };
      }
      return new Promise<DesktopRuntimeResponse>((resolve) => {
        steps.push({
          command,
          args,
          answer: resolve,
        });
      });
    }) as HostBridge['invokeRuntime'],
    ...overrides,
  });
}

const reply = (): Message | undefined =>
  useChatStore.getState().messages.findLast((message) => message.role === 'assistant');
const activityStatus = () => {
  const activity = reply()?.metadata?.agentActivity;
  return activity ? settledActivityStatus(activity) : undefined;
};
const settle = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
/** Lets the turn end, with the short waits its saves and polls have. */
async function over(turn: Promise<unknown> | undefined): Promise<void> {
  let ended = false;
  void turn?.then(() => (ended = true));
  for (let waited = 0; !ended && waited < 10; waited += 1) await settle(waited === 0 ? 0 : 500);
  expect(ended).toBe(true);
}
const readText = { ok: true, value: { text: 'Marigold', truncated: false } } as const;

function expectWorking(): void {
  const state = useChatStore.getState();
  expect(reply()?.isStreaming).toBe(true);
  expect(state.streamingConversationIds).toEqual([CHAT]);
  expect(state.isLoading).toBe(true);
}

function expectOver(): void {
  const state = useChatStore.getState();
  expect(reply()?.isStreaming).toBe(false);
  expect(state.streamingConversationIds).toEqual([]);
  expect(state.loadingConversationIds).toEqual([]);
}

function openChat() {
  return renderHook(() => useChatStream());
}

/** The chat as the desktop app shows it, beside what looks after the turns no page shows. */
function openDesktopChat() {
  return renderHook(() => {
    useServerTurns();
    return useChatStream();
  });
}

/** The same person's session under a new snapshot, as when it is read again. */
async function readSessionAgain(
  { rerender }: { rerender: () => void },
  goneForMs = 0,
): Promise<void> {
  authMocks.loaded = false;
  rerender();
  if (goneForMs > 0) await settle(goneForMs);
  authMocks.loaded = true;
  rerender();
  await settle();
}

async function sendAndWaitForStep(options?: StepOptions) {
  server.onSend = () => sse(pausesForStep(options));
  const page = openChat();
  let sent: Promise<boolean> | undefined;
  act(() => {
    sent = page.result.current.sendMessage('Read the file', { conversationId: CHAT });
  });
  await settle();
  return { page, sent: sent as Promise<boolean> };
}

/** The page is replaced: its timers and promises are gone, and the server and the desktop app are not. */
function savedWaitingReply(): Message[] {
  return structuredClone(useChatStore.getState().messages).map((message) => ({
    ...message,
    isStreaming: false,
  }));
}

/** The chat after a reload, when the page that asked is gone without a word. */
async function reopen(laterMs = 0) {
  const saved = savedWaitingReply();
  vi.clearAllTimers();
  vi.setSystemTime(Date.now() + laterMs);
  vi.mocked(fetch).mockClear();
  __resetPendingTurnsForTests();
  __resetDeviceStepsHereForTests();
  useChatStore.setState({
    messages: [],
    messagesByConversation: {},
    streamingConversationIds: [],
    loadingConversationIds: [],
    isStreaming: false,
    isLoading: false,
  });
  const page = openChat();
  await settle();
  act(() => useChatStore.getState().setMessages(saved, CHAT));
  return page;
}

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  Object.assign(server, {
    state: 'running',
    journal: [],
    cancelled: 0,
    resumes: [],
    onSend: null,
    onResume: null,
    onApprove: null,
    onAnswer: null,
    pause: null,
    holdRun: null,
    saveMs: 0,
  });
  steps = [];
  ended = [];
  window.localStorage.clear();
  useChatStore.getState().reset();
  __resetPendingTurnsForTests();
  __resetDeviceStepsHereForTests();
  useChatStore.setState({
    activeConversationId: CHAT,
    conversations: [
      {
        id: CHAT,
        title: 'Notes',
        createdAt: START.toISOString(),
        updatedAt: START.toISOString(),
      },
    ],
  });
  authMocks.getToken.mockResolvedValue('session-token');
  vi.stubGlobal('fetch', vi.fn(answerFetch));
  useThisComputer();
});

afterEach(() => {
  closeServerTurns();
  delete window.agiHost;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a turn that waits for a step on this computer', () => {
  it('stays in progress from the question to the end of the answer', async () => {
    const { sent } = await sendAndWaitForStep();
    expect(steps.map(({ command }) => command)).toEqual(['file_read_text']);
    expectWorking();
    expect(activityStatus()).toBe('awaiting-device');

    let resumed: (response: Response) => void = () => undefined;
    server.onResume = () => new Promise<Response>((resolve) => (resumed = resolve));
    steps[0]!.answer(readText);
    await settle();
    expect(server.resumes).toHaveLength(1);
    expectWorking();

    resumed(sse(goesOnAfterStep('The word is Marigold.')));
    await over(sent);
    expectOver();
    expect(reply()?.content).toBe('The word is Marigold.');
    expect(activityStatus()).toBe('completed');
  });

  it('says whether a question is open or the step runs', async () => {
    await sendAndWaitForStep();
    expect(deviceStepProgress('call_1')).toEqual({ asking: false });
    act(() => emit({ kind: 'device-prompt-changed', open: true, stepIds: [`${RUN}:call_1`] }));
    expect(deviceStepProgress('call_1')).toEqual({ asking: true });
    act(() => emit({ kind: 'device-prompt-changed', open: true, stepIds: ['another'] }));
    expect(deviceStepProgress('call_1')).toEqual({ asking: false });
    act(() => emit({ kind: 'device-prompt-changed', open: true }));
    expect(deviceStepProgress('call_1')).toEqual({ asking: true });
  });

  it('stays in progress through one step after another', async () => {
    const { sent } = await sendAndWaitForStep();
    server.onResume = () => {
      server.state = 'running';
      const resolved = eventFrame(
        journal({ type: 'device-step-resolved', toolCallId: 'call_1', outcome: 'completed' }),
      );
      return sse([
        resolved,
        ...pausesForStep({
          callId: 'call_2',
          name: 'device_run_command',
          summary: 'Run cat notes.txt in folder',
          input: { tool: 'device_run_command', rootId: 'root', command: 'cat notes.txt' },
        }),
      ]);
    };
    steps[0]!.answer(readText);
    await settle();
    expect(steps.map(({ command }) => command)).toEqual(['file_read_text', 'shell_run']);
    expectWorking();
    expect(activityStatus()).toBe('awaiting-device');

    server.onResume = () => sse(goesOnAfterStep('Done.', 'call_2'));
    steps[1]!.answer({
      ok: true,
      value: { exitCode: 0, signal: null, stdout: 'Marigold', stderr: '' },
    });
    await over(sent);
    expectOver();
  });

  it('tells the model when the person refuses, and ends in what the model says', async () => {
    const { sent } = await sendAndWaitForStep();
    server.onResume = () =>
      sse(goesOnAfterStep('I was not allowed to read it.', 'call_1', 'failed'));
    steps[0]!.answer({
      ok: false,
      error: { code: 'permission-denied', message: 'Permission was not granted.' },
    });
    await over(sent);
    expect(server.resumes[0]!['device_results']).toEqual([
      { tool_call_id: 'call_1', content: 'Permission was not granted.', is_error: true },
    ]);
    expectOver();
    expect(reply()?.content).toBe('I was not allowed to read it.');
  });

  it('keeps an answer that really is empty as one', async () => {
    const { sent } = await sendAndWaitForStep();
    server.onResume = () => sse(goesOnAfterStep(''));
    steps[0]!.answer(readText);
    await over(sent);
    expectOver();
    expect(reply()?.content.replace(/\u200B/g, '')).toBe('');
    expect(reply()?.error).toBeFalsy();
  });

  it('ends the question, the command and the turn on Stop', async () => {
    const { page, sent } = await sendAndWaitForStep();
    act(() => page.result.current.stopGeneration(CHAT));
    await over(sent);
    await settle(1_000);
    expect(ended).toEqual([`${RUN}:call_1`]);
    expect(server.cancelled).toBe(1);
    expect(server.resumes).toEqual([]);
    expectOver();
    expect(reply()?.metadata?.finishReason).toBe('stopped');
    expect(activityStatus()).toBe('cancelled');

    steps[0]!.answer(readText);
    await settle(10_000);
    expect(server.resumes).toEqual([]);
  });

  it('closes the question when the turn is stopped somewhere else', async () => {
    const { sent } = await sendAndWaitForStep();
    await answerFetch(`${RUNS}/${RUN}`, { method: 'POST' });
    await settle(6_000);
    await over(sent);
    expect(ended).toEqual([`${RUN}:call_1`]);
    expect(server.resumes).toEqual([]);
    expectOver();
    expect(activityStatus()).toBe('cancelled');
  });

  it('does not hang for ever on a question nobody answers', async () => {
    const { sent } = await sendAndWaitForStep();
    await settle(STEP_TTL_MS - 1_000);
    expectWorking();
    await settle(8_000);
    await over(sent);
    expect(ended).toEqual([`${RUN}:call_1`]);
    expect(server.cancelled).toBe(1);
    expectOver();
    expect(reply()?.content).toContain('Stopped after 15 minutes without finishing.');
    expect(activityStatus()).toBe('failed');
  });

  it('goes on for the same person when their session is read again meanwhile', async () => {
    const { page, sent } = await sendAndWaitForStep();
    await readSessionAgain(page);
    expect(ended).toEqual([]);
    expect(steps.map(({ args }) => args['stepId'])).toEqual([`${RUN}:call_1`, `${RUN}:call_1`]);
    expectWorking();
    server.onResume = () => sse(goesOnAfterStep('The word is Marigold.'));
    for (const { answer } of steps) answer(readText);
    await over(sent);
    expect(server.resumes).toHaveLength(1);
    expectOver();
    expect(reply()?.content).toBe('The word is Marigold.');
  });

  it('sends the answer again when the connection drops on it', async () => {
    const { sent } = await sendAndWaitForStep();
    let attempts = 0;
    server.onResume = () => {
      attempts += 1;
      if (attempts === 1) throw new TypeError('Failed to fetch');
      return sse(goesOnAfterStep('The word is Marigold.'));
    };
    steps[0]!.answer(readText);
    await settle(5_000);
    await over(sent);
    expect(attempts).toBe(2);
    expect(reply()?.content).toBe('The word is Marigold.');
  });

  it('says why when the server refuses the answer', async () => {
    const { sent } = await sendAndWaitForStep();
    server.onResume = () => json({ error: { message: 'It appears to contain a secret.' } }, 400);
    steps[0]!.answer(readText);
    await over(sent);
    expectOver();
    expect(reply()?.content).toContain('It appears to contain a secret.');
  });
});

describe('a turn that goes on from an approval to a step on this computer', () => {
  it('stays in progress, and a refused step result does not ask for the approval again', async () => {
    server.onSend = () =>
      sse([
        frame({
          x_tool_approval_request: { tool_call_id: 'ask_1', name: 'mcp__github__merge', args: {} },
        }),
      ]);
    const page = openChat();
    await act(async () => {
      await page.result.current.sendMessage('Merge it', { conversationId: CHAT });
    });
    expectOver();

    server.onApprove = () => sse(pausesForStep());
    let answered: Promise<void> | undefined;
    act(() => {
      answered = page.result.current.resolveToolApproval(reply()!.id, 'ask_1', 'approved');
    });
    await settle();
    expect(steps).toHaveLength(1);
    expectWorking();

    server.onResume = () => json({ error: { message: 'It appears to contain a secret.' } }, 400);
    steps[0]!.answer(readText);
    await over(answered);
    expectOver();
    expect(reply()?.metadata?.tools?.some((tool) => tool.status === 'awaiting_approval')).toBe(
      false,
    );
    expect(reply()?.content).toContain('It appears to contain a secret.');
  });
});

describe('a turn whose session is read again while a step runs here', () => {
  async function send(frames: () => unknown[], open: typeof openChat) {
    server.onSend = () => sse(frames());
    const page = open();
    await settle();
    let turn: Promise<unknown> | undefined;
    act(() => {
      turn = page.result.current.sendMessage('Go on', { conversationId: CHAT });
    });
    await settle();
    return { page, turn };
  }

  const reached = {
    'a message': (open: typeof openChat) => send(() => pausesForStep(), open),
    'an approval': async (open: typeof openChat) => {
      const { page, turn: sent } = await send(
        () => [
          frame({
            x_tool_approval_request: {
              tool_call_id: 'ask_1',
              name: 'mcp__github__merge',
              args: {},
            },
          }),
        ],
        open,
      );
      await over(sent);
      server.onApprove = () => sse(pausesForStep());
      let turn: Promise<unknown> | undefined;
      act(() => {
        turn = page.result.current.resolveToolApproval(reply()!.id, 'ask_1', 'approved');
      });
      await settle();
      return { page, turn };
    },
    'an answer': async (open: typeof openChat) => {
      const { page, turn: sent } = await send(
        () => [
          frame({
            x_tool_input_request: {
              tool_call_id: 'ask_1',
              name: 'mcp__github__merge',
              connector_id: 'github',
              input_requests: { branch: { type: 'string' } },
            },
          }),
        ],
        open,
      );
      await over(sent);
      server.onAnswer = () => sse(pausesForStep());
      let turn: Promise<unknown> | undefined;
      act(() => {
        turn = page.result.current.resolveToolInput(reply()!.id, 'ask_1', { branch: 'main' });
      });
      await settle();
      return { page, turn };
    },
  };
  const paths = Object.keys(reached) as (keyof typeof reached)[];
  const pages = { 'a browser': openChat, 'the desktop app': openDesktopChat };
  const cases = paths.flatMap((path) =>
    (Object.keys(pages) as (keyof typeof pages)[]).map((where) => [path, where] as const),
  );

  it.each(cases)('is stopped at once after %s in %s', async (path, where) => {
    const { page, turn } = await reached[path](pages[where]);
    await readSessionAgain(page);
    act(() => page.result.current.stopGeneration(CHAT));
    await over(turn);
    await settle(1_000);
    expect(ended).toContain(`${RUN}:call_1`);
    expect(server.cancelled).toBe(1);
    expectOver();
  });

  it.each(cases)('goes on after %s in %s', async (path, where) => {
    const { page, turn } = await reached[path](pages[where]);
    expect(steps).toHaveLength(1);
    await readSessionAgain(page, 300);
    await settle(300);
    expectWorking();
    expect(ended).toEqual([]);
    server.onResume = () => sse(goesOnAfterStep('The word is Marigold.'));
    for (const { answer } of steps) answer(readText);
    await over(turn);
    await settle(5_000);
    expect(server.resumes).toHaveLength(1);
    expectOver();
    expect(reply()?.content).toBe('The word is Marigold.');
  });

  it.each(cases)('is stopped after %s in %s', async (path, where) => {
    const { page, turn } = await reached[path](pages[where]);
    await readSessionAgain(page, 300);
    await settle(300);
    act(() => page.result.current.stopGeneration(CHAT));
    await over(turn);
    await settle(5_000);
    expect(ended).toContain(`${RUN}:call_1`);
    expect(server.cancelled).toBe(1);
    expect(server.resumes).toEqual([]);
    expectOver();
    expect(reply()?.metadata?.finishReason).toBe('stopped');
  });
});

describe('a request in the chat whose session is read again before it is answered', () => {
  it.each([
    [
      'an approval',
      { x_tool_approval_request: { tool_call_id: 'ask_1', name: 'mcp__github__merge', args: {} } },
    ],
    [
      'a question',
      {
        x_tool_input_request: {
          tool_call_id: 'ask_1',
          name: 'mcp__github__merge',
          connector_id: 'github',
          input_requests: { branch: { type: 'string' } },
        },
      },
    ],
  ])('takes the answer to %s', async (_name, request) => {
    server.onSend = () => sse([frame(request)]);
    const answered = () => {
      server.state = 'running';
      return sse(goesOnAfterStep('Merged.'));
    };
    server.onApprove = answered;
    server.onAnswer = answered;
    const page = openChat();
    await act(async () => {
      await page.result.current.sendMessage('Merge it', { conversationId: CHAT });
    });
    await readSessionAgain(page, 300);
    const { resolveToolApproval, resolveToolInput } = page.result.current;
    let turn: Promise<unknown> | undefined;
    act(() => {
      turn =
        'x_tool_approval_request' in request
          ? resolveToolApproval(reply()!.id, 'ask_1', 'approved')
          : resolveToolInput(reply()!.id, 'ask_1', { branch: 'main' });
    });
    await over(turn);
    expect(reply()?.content).toBe('Merged.');
    expectOver();
  });
});

describe('a turn that waits for a step on another device', () => {
  const elsewhere: StepOptions = { deviceId: 'device-studio', deviceName: 'Mac Studio' };

  it('neither runs the step here nor answers for that device, and goes on when it did', async () => {
    const { sent } = await sendAndWaitForStep(elsewhere);
    await settle(20_000);
    expect(steps).toEqual([]);
    expect(server.resumes).toEqual([]);
    expectWorking();
    expect(activityStatus()).toBe('awaiting-device');
    expect(deviceStepProgress('call_1')).toBeNull();

    goesOnAfterStep('The word is Marigold.');
    await settle(6_000);
    await over(sent);
    expectOver();
    expect(reply()?.content).toBe('The word is Marigold.');
  });

  it('names the device when it never answers', async () => {
    const { sent } = await sendAndWaitForStep(elsewhere);
    await settle(STEP_TTL_MS + 8_000);
    await over(sent);
    expectOver();
    expect(server.cancelled).toBe(1);
    expect(reply()?.content).toContain('Mac Studio');
  });
});

describe('a page that opens a chat whose turn waits for a step', () => {
  async function reload(options?: StepOptions, laterMs = 0) {
    await sendAndWaitForStep(options);
    return reopen(laterMs);
  }

  it('shows the wait at once, joins the step and goes on', async () => {
    await reload();
    expectWorking();
    expect(activityStatus()).toBe('awaiting-device');
    await settle();
    expect(steps).toHaveLength(2);
    expect(steps[1]!.args['stepId']).toBe(steps[0]!.args['stepId']);

    server.onResume = () => sse(goesOnAfterStep('The word is Marigold.'));
    steps[1]!.answer(readText);
    await settle();
    expectOver();
    expect(reply()?.content).toBe('The word is Marigold.');
    expect(useChatStore.getState().messages).toHaveLength(2);
  });

  it('is told when a step that changes things may have run already', async () => {
    useThisComputer({ deviceSteps: undefined });
    await reload({
      name: 'device_run_command',
      summary: 'Run make in folder',
      input: { tool: 'device_run_command', rootId: 'root', command: 'make' },
    });
    server.onResume = () => sse(goesOnAfterStep('I do not know if it ran.', 'call_1', 'failed'));
    await settle();
    expect(steps).toHaveLength(1);
    const [result] = server.resumes[0]!['device_results'] as {
      content: string;
      is_error: boolean;
    }[];
    expect(result!.is_error).toBe(true);
    expect(result!.content).toContain('not known');
  });

  const LATER_MS = 2 * 24 * 60 * 60_000;

  it.each([
    [
      'command',
      {
        name: 'device_run_command',
        summary: 'Run make deploy in folder',
        input: { tool: 'device_run_command', rootId: 'root', command: 'make deploy' },
      },
    ],
    [
      'write',
      {
        name: 'device_write_file',
        summary: 'Write notes.txt in folder',
        input: { tool: 'device_write_file', rootId: 'root', path: 'notes.txt', content: 'x' },
      },
    ],
  ])('carries out no %s whose time was over days ago', async (_name, step) => {
    await reload(step, LATER_MS);
    await settle(10_000);
    expect(steps).toHaveLength(1);
    expect(server.resumes).toEqual([]);
    expect(server.cancelled).toBe(1);
    expectOver();
    expect(reply()?.content).toContain('Stopped after 15 minutes without finishing.');
    expect(reply()?.content).toContain('may have run');
    expect(activityStatus()).toBe('failed');
  });

  it('is stopped from there', async () => {
    const page = await reload();
    await settle();
    act(() => page.result.current.stopGeneration(CHAT));
    await settle(1_000);
    expect(ended).toEqual([`${RUN}:call_1`]);
    expect(server.cancelled).toBe(1);
    expectOver();
  });

  it('follows in a browser that is not that computer', async () => {
    delete window.agiHost;
    useThisComputer();
    const bridge = window.agiHost;
    await sendAndWaitForStep();
    const saved = savedWaitingReply();
    vi.clearAllTimers();
    delete window.agiHost;
    expect(bridge).toBeDefined();
    useChatStore.setState({
      messages: [],
      messagesByConversation: {},
      streamingConversationIds: [],
      loadingConversationIds: [],
      isStreaming: false,
      isLoading: false,
    });
    openChat();
    await settle();
    act(() => useChatStore.getState().setMessages(saved, CHAT));
    await settle();
    expectWorking();
    expect(server.resumes).toEqual([]);

    goesOnAfterStep('The word is Marigold.');
    await settle(6_000);
    expectOver();
    expect(reply()?.content).toBe('The word is Marigold.');
  });
});

describe('Stop while the server is still asked whether the run waits', () => {
  const command: StepOptions = {
    name: 'device_run_command',
    summary: 'Run make deploy in folder',
    input: { tool: 'device_run_command', rootId: 'root', command: 'make deploy' },
  };

  /** The question whether the run still waits asks for one event. */
  const ANY = () => true;
  const STILL_WAITS = (limit: number) => limit === 1;

  function holdRun(held: (limit: number) => boolean): () => void {
    let release: () => void = () => undefined;
    const answer = new Promise<void>((resolve) => (release = resolve));
    server.holdRun = (limit) => (held(limit) ? answer : undefined);
    return release;
  }

  it.each([0, 1, 20, 300])('starts nothing when the answer comes %i ms later', async (laterMs) => {
    server.saveMs = 800;
    const release = holdRun(STILL_WAITS);
    server.onSend = () => sse(pausesForStep(command));
    const page = openChat();
    act(() => {
      void page.result.current.sendMessage('Deploy it', { conversationId: CHAT });
    });
    await settle(5_000);
    expect(steps).toEqual([]);
    act(() => page.result.current.stopGeneration(CHAT));
    await settle(laterMs);
    release();
    await settle(10_000);
    expect(steps).toEqual([]);
    expect(conversationsWithStepsHere()).toEqual([]);
    expect(server.cancelled).toBe(1);
    expectOver();
  });

  it.each([
    ['before', ANY, 0],
    ['before', ANY, 300],
    ['while', STILL_WAITS, 0],
    ['while', STILL_WAITS, 1],
    ['while', STILL_WAITS, 20],
    ['while', STILL_WAITS, 300],
  ])('ends what the page before began, %s the chat waits again', async (_when, held, laterMs) => {
    await sendAndWaitForStep(command);
    expect(steps).toHaveLength(1);
    server.saveMs = 800;
    const page = await reopen();
    const release = holdRun(held);
    await settle(1_000);
    expect(steps).toHaveLength(1);
    act(() => page.result.current.stopGeneration(CHAT));
    await settle(laterMs);
    release();
    await settle(10_000);
    expect(steps).toHaveLength(1);
    expect(ended).toEqual([`${RUN}:call_1`]);
    expect(conversationsWithStepsHere()).toEqual([]);
    expect(server.cancelled).toBe(1);
    expectOver();
  });
});

describe('a page that is left while a step runs here', () => {
  it('leaves the question open also for a turn answered under a session read again', async () => {
    server.onSend = () =>
      sse([
        frame({
          x_tool_approval_request: { tool_call_id: 'ask_1', name: 'mcp__github__merge', args: {} },
        }),
      ]);
    const page = openChat();
    await act(async () => {
      await page.result.current.sendMessage('Merge it', { conversationId: CHAT });
    });
    await readSessionAgain(page, 300);
    server.onApprove = () => sse(pausesForStep());
    let turn: Promise<unknown> | undefined;
    act(() => {
      turn = page.result.current.resolveToolApproval(reply()!.id, 'ask_1', 'approved');
    });
    await settle();
    expect(steps).toHaveLength(1);
    page.unmount();
    await over(turn);
    expect(ended).toEqual([]);
    expect(server.cancelled).toBe(0);
  });

  it('neither closes the question nor answers for the page that takes it over', async () => {
    await openServerTurns('user-1');
    const { page, sent } = await sendAndWaitForStep();
    page.unmount();
    await over(sent);
    expect(ended).toEqual([]);
    expect(server.cancelled).toBe(0);
    steps[0]!.answer(readText);
    await settle(1_000);
    expect(server.resumes).toEqual([]);
  });
});
