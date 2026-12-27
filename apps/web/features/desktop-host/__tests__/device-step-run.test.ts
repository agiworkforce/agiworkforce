import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesktopRuntimeResponse, HostBridge } from '@agiworkforce/local-runtime-contract';
import type { CloudAgentRunSnapshotPage } from '@agiworkforce/cloud-contracts';
import { hostBridgeStub } from '@/test/host-bridge-stub';
import {
  conversationsWithStepsHere,
  waitForDeviceSteps,
  type DeviceWait,
  type PendingDeviceStep,
} from '../lib/device-step-run';

const RUN = 'run-1';
const MINUTES = 60_000;

let state = 'awaiting_input';
let kept = true;
let commands: {
  command: string;
  args: Record<string, unknown>;
  answer: (value: unknown) => void;
}[];
let known: string[];
/** The steps the shell still holds something of, from this page or one before a crash. */
let inShell: Set<unknown>;

const step: PendingDeviceStep = {
  toolCallId: 'call_1',
  name: 'device_run_command',
  deviceId: 'this-mac',
  deviceName: 'This Mac',
  summary: 'Run make in folder',
  input: { rootId: 'root', command: 'make' },
};

function wait(overrides: Partial<DeviceWait> = {}): DeviceWait {
  return {
    runId: RUN,
    conversationId: 'chat-1',
    steps: [step],
    lastSequence: 5,
    runs: {
      getRun: async () =>
        ({
          run: { state, ...(kept ? { pendingDeviceStep: {} } : {}) },
          events: [],
          nextAfterSequence: 5,
        }) as unknown as CloudAgentRunSnapshotPage,
    },
    post: vi.fn(async () => new Response('{}')),
    refusal: async ({ status }) => new Error(`refused ${status}`),
    wasStopped: () => true,
    ...overrides,
  };
}

/** The Web Locks of two windows of one computer, which jsdom has none of. */
function stubLocks(): void {
  const queues = new Map<string, Promise<unknown>>();
  const request = async (
    name: string,
    options: { ifAvailable?: boolean; signal?: AbortSignal },
    work: (lock: object | null) => Promise<unknown>,
  ): Promise<unknown> => {
    const held = queues.get(name);
    if (held && options.ifAvailable) return work(null);
    if (held) {
      await new Promise<void>((resolve, reject) => {
        void held.then(() => resolve());
        options.signal?.addEventListener('abort', () =>
          reject(new DOMException('Aborted', 'AbortError')),
        );
      });
    }
    const run = work({ name });
    const settled = run
      .catch(() => undefined)
      .then(() => {
        if (queues.get(name) === settled) queues.delete(name);
      });
    queues.set(name, settled);
    return run;
  };
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { locks: { request } }));
}

const settle = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const named = (command: string) => commands.filter((entry) => entry.command === command);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-26T10:00:00.000Z') });
  state = 'awaiting_input';
  kept = true;
  commands = [];
  known = ['device_step_end', 'shell_cancel'];
  inShell = new Set();
  window.localStorage.clear();
  window.agiHost = hostBridgeStub({
    deviceSteps: { rejoin: true },
    invokeRuntime: (async (command: string, args: Record<string, unknown> = {}) => {
      if (command === 'device_host_declaration') {
        return { ok: true, value: { deviceId: 'this-mac', capabilities: [], roots: [] } };
      }
      return new Promise<DesktopRuntimeResponse>((resolve) => {
        const answer = (value: unknown) => resolve({ ok: true, value });
        commands.push({ command, args, answer });
        if (command !== 'device_step_end' && command !== 'shell_cancel') {
          inShell.add(args['stepId']);
          return;
        }
        if (known.includes(command)) {
          answer(command === 'shell_cancel' || inShell.delete(args['stepId']));
        } else resolve({ ok: false, error: { code: 'unknown-command', message: 'no' } });
      });
    }) as HostBridge['invokeRuntime'],
  });
});

afterEach(() => {
  delete window.agiHost;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('two windows of the computer a run waits for', () => {
  it('ask once, and the other one follows when the first has answered', async () => {
    stubLocks();
    const first = wait();
    const second = wait();
    const one = waitForDeviceSteps(first);
    await settle();
    const two = waitForDeviceSteps(second);
    await settle(20_000);
    expect(named('shell_run')).toHaveLength(1);
    expect(conversationsWithStepsHere()).toEqual(['chat-1']);

    vi.mocked(first.post).mockImplementation(async () => {
      state = 'running';
      return new Response('{}');
    });
    named('shell_run')[0]!.answer({ exitCode: 0, stdout: 'ok' });
    await settle();
    expect(await one).toMatchObject({ kind: 'answered' });
    await settle(5_000);
    expect(await two).toEqual({ kind: 'moved-on' });
    expect(second.post).not.toHaveBeenCalled();
    expect(named('shell_run')).toHaveLength(1);
    expect(conversationsWithStepsHere()).toEqual([]);
  });

  it('hand the step over when the one that has it goes, without ending it', async () => {
    stubLocks();
    const gone = new AbortController();
    const one = waitForDeviceSteps(wait({ signal: gone.signal, wasStopped: () => false }));
    await settle();
    const second = wait();
    const two = waitForDeviceSteps(second);
    await settle();
    gone.abort();
    await expect(one).rejects.toMatchObject({ name: 'AbortError' });
    await settle();
    expect(named('device_step_end')).toEqual([]);
    expect(named('shell_run').map(({ args }) => args['stepId'])).toEqual([
      'run-1:call_1',
      'run-1:call_1',
    ]);
    expect(named('shell_run')[1]!.args['stepStartedBefore']).toBe(true);
    named('shell_run')[1]!.answer({ exitCode: 0, stdout: 'ok' });
    await settle();
    expect(await two).toMatchObject({ kind: 'answered' });
  });
});

describe('a step the server let go of', () => {
  it('is not carried out, and what it left on this computer is closed', async () => {
    kept = false;
    const late = wait();
    expect(await waitForDeviceSteps(late)).toEqual({
      kind: 'expired',
      message:
        'This step waited 15 minutes on this computer without finishing, so it was stopped. Send your message again to go on.',
    });
    expect(named('shell_run')).toEqual([]);
    expect(named('device_step_end').map(({ args }) => args['stepId'])).toEqual(['run-1:call_1']);
    expect(late.post).not.toHaveBeenCalled();
  });

  it('may have run when only the shell still knows of it, as after a crash', async () => {
    kept = false;
    inShell.add('run-1:call_1');
    expect(window.localStorage.getItem('agi.device-steps')).toBeNull();
    expect(await waitForDeviceSteps(wait())).toMatchObject({
      kind: 'expired',
      message: expect.stringContaining('It may have run before that, so check what it changed'),
    });
    expect(named('shell_run')).toEqual([]);
  });

  it('starts once the run can be asked, and not before', async () => {
    const getRun = vi.fn(wait().runs.getRun).mockRejectedValueOnce(new Error('offline'));
    const waiting = wait({ runs: { getRun } });
    void waitForDeviceSteps(waiting);
    await settle();
    expect(named('shell_run')).toEqual([]);
    await settle(1_000);
    expect(named('shell_run')).toHaveLength(1);
  });

  it('stays known as begun until its run is over, however late the next page comes', async () => {
    const gone = new AbortController();
    const one = waitForDeviceSteps(wait({ signal: gone.signal, wasStopped: () => false }));
    await settle();
    gone.abort();
    await expect(one).rejects.toMatchObject({ name: 'AbortError' });
    vi.setSystemTime(Date.now() + 60 * MINUTES);
    const next = new AbortController();
    const two = waitForDeviceSteps(wait({ signal: next.signal }));
    await settle();
    expect(named('shell_run')[1]!.args['stepStartedBefore']).toBe(true);
    named('shell_run')[1]!.answer({ exitCode: 0, stdout: 'ok' });
    await settle();
    expect(await two).toMatchObject({ kind: 'answered' });
    expect(window.localStorage.getItem('agi.device-steps')).toBeNull();
  });
});

describe('Stop before a step has begun', () => {
  /** A run the server is asked about, whose answer waits. */
  function held() {
    let release: () => void = () => undefined;
    const answer = new Promise<void>((resolve) => (release = resolve));
    const runs: DeviceWait['runs'] = {
      getRun: async (...asked) => {
        const page = await wait().runs.getRun(...asked);
        await answer;
        return page;
      },
    };
    return { runs, release };
  }

  it('starts no step once the server says that the run still waits', async () => {
    const { runs, release } = held();
    const stop = new AbortController();
    const waiting = waitForDeviceSteps(wait({ runs, signal: stop.signal }));
    await settle();
    stop.abort();
    await expect(waiting).rejects.toMatchObject({ name: 'AbortError' });
    release();
    await settle(1_000);
    expect(named('shell_run')).toEqual([]);
    expect(conversationsWithStepsHere()).toEqual([]);
    expect(window.localStorage.getItem('agi.device-steps')).toBeNull();
    // What a page before this one may have begun is not this page's to know, so it is ended too.
    expect(named('device_step_end').map(({ args }) => args['stepId'])).toEqual(['run-1:call_1']);
  });

  it('leaves the step alone when only the page is gone', async () => {
    const { runs, release } = held();
    const gone = new AbortController();
    const waiting = waitForDeviceSteps(
      wait({ runs, signal: gone.signal, wasStopped: () => false }),
    );
    await settle();
    gone.abort();
    await expect(waiting).rejects.toMatchObject({ name: 'AbortError' });
    release();
    await settle(1_000);
    expect(commands).toEqual([]);
  });
});

describe('the end of a wait', () => {
  it('stops the command itself on a shell from before steps had names', async () => {
    known = ['shell_cancel'];
    const stop = new AbortController();
    const waiting = waitForDeviceSteps(wait({ signal: stop.signal }));
    await settle();
    stop.abort();
    await expect(waiting).rejects.toMatchObject({ name: 'AbortError' });
    await settle();
    expect(named('shell_cancel')[0]!.args['runId']).toBe(named('shell_run')[0]!.args['runId']);
  });

  it('is the end of the time the server gives, not of a clock that runs ahead', async () => {
    const waiting = waitForDeviceSteps(wait());
    let ended = false;
    void waiting.then(() => (ended = true));
    await settle(16 * MINUTES);
    expect(ended).toBe(false);
    kept = false;
    await settle(5_000);
    expect(await waiting).toMatchObject({ kind: 'expired' });
    expect(named('device_step_end')).toHaveLength(1);
  });

  it('comes also when nobody can be asked for that long', async () => {
    const waiting = waitForDeviceSteps(
      wait({ runs: { getRun: () => Promise.reject(new Error('offline')) } }),
    );
    await settle(17 * MINUTES);
    expect(await waiting).toMatchObject({ kind: 'expired' });
  });
});
