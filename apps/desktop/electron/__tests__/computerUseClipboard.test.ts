import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Helper = EventEmitter & {
  exitCode: number | null;
  signalCode: string | null;
  kill: ReturnType<typeof vi.fn>;
};

const host = vi.hoisted(() => ({
  requests: [] as Array<Record<string, unknown>>,
  reply: (request: Record<string, unknown>): string | undefined => {
    void request;
    return JSON.stringify({ ok: true });
  },
  children: [] as unknown[],
  clipboardText: 'copied from the password manager',
  written: [] as unknown[],
  cleared: 0,
}));

vi.mock('electron', () => ({
  app: { isPackaged: true },
  clipboard: {
    readText: async () => host.clipboardText,
    read: async () => [],
    write: async (items: unknown[]) => {
      host.written.push(...items);
    },
    clear: () => {
      host.cleared += 1;
    },
  },
  ClipboardItem: class {
    constructor(readonly entries: Record<string, unknown>) {}
  },
  desktopCapturer: { getSources: vi.fn() },
  nativeImage: { createFromBuffer: vi.fn() },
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

function spawnHelper() {
  const child = Object.assign(new EventEmitter(), {
    killed: false,
    exitCode: null as number | null,
    signalCode: null as string | null,
    kill: vi.fn(),
    stdout: Object.assign(new EventEmitter(), { setEncoding: vi.fn() }),
    stderr: new EventEmitter(),
    stdin: {
      write: (line: string) => {
        const request = JSON.parse(line) as Record<string, unknown>;
        host.requests.push(request);
        const answer = host.reply(request);
        if (answer !== undefined) queueMicrotask(() => child.stdout.emit('data', `${answer}\n`));
        return true;
      },
    },
  });
  host.children.push(child);
  return child;
}

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<ChildProcessModule>();
  return { ...actual, spawn: spawnHelper, default: { ...actual, spawn: spawnHelper } };
});

const { restoreClipboard, setClipboardAside, stopComputerUseHelper } =
  await import('../runtime/computerUseService');

const realPlatform = process.platform;
const realResourcesPath = process.resourcesPath;

function actions(): unknown[] {
  return host.requests.map((request) => request['action']);
}

function exit(child: unknown, code: number | null, signal: string | null): void {
  const helper = child as Helper;
  helper.exitCode = code;
  helper.signalCode = signal;
  helper.emit('exit', code, signal);
}

beforeEach(() => {
  Object.defineProperty(process, 'platform', { value: 'darwin', configurable: true });
  Object.defineProperty(process, 'resourcesPath', { value: '/app', configurable: true });
  host.requests.length = 0;
  host.children.length = 0;
  host.written.length = 0;
  host.cleared = 0;
  host.reply = () => JSON.stringify({ ok: true });
});

afterEach(async () => {
  const running = host.children.at(-1);
  stopComputerUseHelper();
  if (running) exit(running, 0, null);
  await Promise.resolve();
  Object.defineProperty(process, 'platform', { value: realPlatform, configurable: true });
  Object.defineProperty(process, 'resourcesPath', {
    value: realResourcesPath,
    configurable: true,
  });
});

describe('the clipboard during a run without the clipboard grant', () => {
  it('is set aside once and given back when the run asks', async () => {
    await setClipboardAside();
    await setClipboardAside();
    expect(actions()).toEqual(['clipboardAside']);

    await restoreClipboard();
    await restoreClipboard();
    expect(actions()).toEqual(['clipboardAside', 'clipboardRestore']);
    expect(host.written).toEqual([]);
  });

  it('is put back by the helper itself when the run stops it, so nothing is written from here', async () => {
    await setClipboardAside();
    const helper = host.children.at(-1) as Helper;

    stopComputerUseHelper();
    expect(helper.kill).toHaveBeenCalledOnce();
    exit(helper, 0, null);
    await restoreClipboard();

    expect(actions()).toEqual(['clipboardAside']);
    expect(host.written).toEqual([]);
  });

  it('is written back from here when the helper dies holding it', async () => {
    await setClipboardAside();
    exit(host.children.at(-1), null, 'SIGKILL');
    await vi.waitFor(() => expect(host.written).toHaveLength(1));

    expect(host.written[0]).toMatchObject({
      entries: { 'text/plain': 'copied from the password manager' },
    });

    await setClipboardAside();
    expect(actions()).toEqual(['clipboardAside', 'clipboardAside']);
    expect(host.children).toHaveLength(2);
  });

  it('is given back when the run asks for it while it is still being set aside', async () => {
    const aside = setClipboardAside();
    await restoreClipboard();
    await aside;

    expect(actions()).toEqual([]);
    expect(host.children).toHaveLength(0);
  });

  it('is left in place, and the step refused, when the helper cannot set it aside', async () => {
    host.reply = () =>
      JSON.stringify({
        ok: false,
        error: 'The clipboard could not be read, so it was not set aside.',
      });

    await expect(setClipboardAside()).rejects.toMatchObject({
      reason: 'failed',
      message: expect.stringContaining('could not be set aside'),
    });
    await restoreClipboard();
    expect(actions()).toEqual(['clipboardAside']);
  });

  it('waits for a stopped helper to put the clipboard back before a new one sets it aside', async () => {
    await setClipboardAside();
    const first = host.children.at(-1);
    stopComputerUseHelper();

    let setAside = false;
    const next = setClipboardAside().then(() => {
      setAside = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(setAside).toBe(false);
    expect(host.children).toHaveLength(1);

    exit(first, 0, null);
    await next;
    expect(host.children).toHaveLength(2);
    expect(actions()).toEqual(['clipboardAside', 'clipboardAside']);
  });
});
