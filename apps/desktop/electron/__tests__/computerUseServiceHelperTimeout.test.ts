import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type FakeHelper = EventEmitter & {
  killed: boolean;
  exitCode: number | null;
  kill: ReturnType<typeof vi.fn>;
  stdout: EventEmitter & { setEncoding: ReturnType<typeof vi.fn> };
  stderr: EventEmitter;
  stdin: { write: (line: string) => boolean };
  written: Array<Record<string, unknown>>;
};

const host = vi.hoisted(() => ({ helpers: [] as unknown[] }));

vi.mock('electron', () => ({
  app: { isPackaged: true },
  desktopCapturer: { getSources: vi.fn() },
  screen: {},
  systemPreferences: {
    isTrustedAccessibilityClient: () => true,
    getMediaAccessStatus: () => 'granted',
  },
}));

type FsModule = typeof import('node:fs');
type ChildProcessModule = typeof import('node:child_process');

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<FsModule>();
  const helperOnDisk = { existsSync: () => true, statSync: () => ({ mtimeMs: 1 }) };
  return { ...actual, ...helperOnDisk, default: { ...actual, ...helperOnDisk } };
});

function spawnHelper(): FakeHelper {
  const written: Array<Record<string, unknown>> = [];
  const child = Object.assign(new EventEmitter(), {
    killed: false,
    exitCode: null as number | null,
    kill: vi.fn(() => {
      child.killed = true;
      return true;
    }),
    stdout: Object.assign(new EventEmitter(), { setEncoding: vi.fn() }),
    stderr: new EventEmitter(),
    stdin: {
      write: (line: string) => {
        written.push(JSON.parse(line) as Record<string, unknown>);
        return true;
      },
    },
    written,
  });
  host.helpers.push(child);
  return child;
}

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<ChildProcessModule>();
  return { ...actual, spawn: spawnHelper, default: { ...actual, spawn: spawnHelper } };
});

const { ComputerUseRefused, pressKey, stopComputerUseHelper, typeText } =
  await import('../runtime/computerUseService');

const realPlatform = process.platform;
const realResourcesPath = process.resourcesPath;
const HELPER_REPLY_TIMEOUT_MS = 15_000;

function helpers(): FakeHelper[] {
  return host.helpers as FakeHelper[];
}

beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(process, 'platform', { value: 'darwin', configurable: true });
  Object.defineProperty(process, 'resourcesPath', { value: '/app', configurable: true });
  host.helpers.length = 0;
});

afterEach(() => {
  stopComputerUseHelper();
  vi.useRealTimers();
  Object.defineProperty(process, 'platform', { value: realPlatform, configurable: true });
  Object.defineProperty(process, 'resourcesPath', {
    value: realResourcesPath,
    configurable: true,
  });
});

describe('a helper that stops answering (DESKTOP-COMPUTER-USE-TIMEOUT-KEEPS-TYPING-01)', () => {
  it('is killed when the reply is late, so it cannot keep typing after the step failed', async () => {
    const typing = typeText('a long paragraph');
    const outcome = expect(typing).rejects.toThrow(/did not answer, so it was stopped/);

    await vi.advanceTimersByTimeAsync(HELPER_REPLY_TIMEOUT_MS);
    await outcome;

    expect(helpers()).toHaveLength(1);
    expect(helpers()[0]!.kill).toHaveBeenCalledWith('SIGKILL');
  });

  it('rejects a request queued behind the stuck one instead of leaving it to run later', async () => {
    const typing = typeText('a long paragraph');
    const queued = pressKey('Return', []);
    const outcomes = Promise.all([
      expect(typing).rejects.toBeInstanceOf(ComputerUseRefused),
      expect(queued).rejects.toThrow(/did not answer, so it was stopped/),
    ]);

    await vi.advanceTimersByTimeAsync(HELPER_REPLY_TIMEOUT_MS);
    await outcomes;

    expect(helpers()[0]!.written.map((request) => request['action'])).toEqual(['type', 'key']);
    expect(helpers()[0]!.kill).toHaveBeenCalledTimes(1);
  });

  it('starts a fresh helper for the next step and ignores the dead one afterwards', async () => {
    const stuck = typeText('first');
    const stuckOutcome = expect(stuck).rejects.toThrow(/did not answer/);
    await vi.advanceTimersByTimeAsync(HELPER_REPLY_TIMEOUT_MS);
    await stuckOutcome;

    const next = pressKey('Return', []);
    expect(helpers()).toHaveLength(2);
    const [dead, fresh] = helpers() as [FakeHelper, FakeHelper];
    let settled = false;
    void next.then(
      () => {
        settled = true;
      },
      () => {
        settled = true;
      },
    );

    dead.stdout.emit('data', `${JSON.stringify({ ok: true })}\n`);
    dead.emit('exit', 137);
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);

    fresh.stdout.emit('data', `${JSON.stringify({ ok: true })}\n`);
    await expect(next).resolves.toBe(true);
  });

  it('does not kill a helper that answered in time', async () => {
    const typing = typeText('short');
    const child = helpers()[0]!;

    await vi.advanceTimersByTimeAsync(HELPER_REPLY_TIMEOUT_MS - 1);
    child.stdout.emit('data', `${JSON.stringify({ ok: true })}\n`);
    await expect(typing).resolves.toBe(true);
    await vi.advanceTimersByTimeAsync(HELPER_REPLY_TIMEOUT_MS * 2);

    expect(child.kill).not.toHaveBeenCalled();
  });
});
