import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type ChildProcessModule = typeof import('node:child_process');
type FsModule = typeof import('node:fs');
type SettingsModule = typeof import('../settingsStore');
type PermissionManagerModule = typeof import('../runtime/permissionManager');
type SystemPermissionsModule = typeof import('../runtime/systemPermissions');
type TelemetryModule = typeof import('../runtime/desktopTelemetryService');
type Copied = Record<string, string>;

const MY_COPY: Copied = { 'text/plain': 'a private note', 'image/png': 'my copied picture' };

/** One clipboard and one keyboard, as the picker, the helper and the app share them on a Mac. */
const mac = vi.hoisted(() => ({
  clipboard: {} as Record<string, string>,
  keys: new Set<string>(),
  helpers: [] as { alive: boolean; actions: string[] }[],
  picker: null as { close: () => void } | null,
  notifications: [] as { title: string; body: string }[],
}));

vi.mock('electron', () => ({
  app: Object.assign(new EventEmitter(), {
    isPackaged: true,
    focus: vi.fn(),
    hide: vi.fn(),
    getPath: () => '/tmp',
  }),
  clipboard: {
    readText: async () => mac.clipboard['text/plain'] ?? '',
    read: async () => {
      const held = { ...mac.clipboard };
      const types = Object.keys(held);
      const getType = async (type: string) => new Blob([held[type] ?? ''], { type });
      return types.length === 0 ? [] : [{ types, getType }];
    },
  },
  ClipboardItem: class {},
  Notification: Object.assign(
    class {
      constructor(readonly options: { title: string; body: string }) {}
      on() {}
      show() {
        mac.notifications.push(this.options);
      }
    },
    { isSupported: () => true },
  ),
  desktopCapturer: { getSources: vi.fn() },
  globalShortcut: {
    register: (key: string) => mac.keys.add(key).has(key),
    unregister: (key: string) => mac.keys.delete(key),
  },
  nativeImage: {},
  powerMonitor: { getSystemIdleTime: () => 60 },
  screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }) },
  systemPreferences: {
    isTrustedAccessibilityClient: () => true,
    getMediaAccessStatus: () => 'granted',
  },
}));

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<FsModule>();
  const helperOnDisk = { existsSync: () => true, statSync: () => ({ mtimeMs: 1 }) };
  return { ...actual, ...helperOnDisk, default: { ...actual, ...helperOnDisk } };
});

/** The input helper: holds the clipboard, gives it back when it is told to end, and types slowly. */
function startHelper() {
  const seen = { alive: true, actions: [] as string[] };
  let aside: Copied | null = null;
  const putBack = (): void => {
    if (aside) mac.clipboard = aside;
    aside = null;
  };
  const child = Object.assign(new EventEmitter(), {
    killed: false,
    exitCode: null as number | null,
    signalCode: null as string | null,
    stdout: Object.assign(new EventEmitter(), { setEncoding: vi.fn() }),
    stderr: new EventEmitter(),
    kill: () => {
      child.killed = true;
      setTimeout(() => {
        putBack();
        seen.alive = false;
        child.exitCode = 0;
        child.emit('exit', 0, null);
      }, 20);
      return true;
    },
    stdin: {
      write: (line: string) => {
        const { action } = JSON.parse(line) as { action: string };
        seen.actions.push(action);
        if (action === 'clipboardAside') {
          aside = mac.clipboard;
          mac.clipboard = {};
        }
        if (action === 'clipboardRestore') putBack();
        const front = { app: 'Notes', bundleId: 'com.apple.Notes', pid: 4001 };
        const answer = `${JSON.stringify({ ok: true, front })}\n`;
        setTimeout(
          () => seen.alive && child.stdout.emit('data', answer),
          action === 'type' ? 3_000 : 1,
        );
        return true;
      },
    },
  });
  mac.helpers.push(seen);
  return child;
}

function startPicker() {
  const child = Object.assign(new EventEmitter(), { kill: vi.fn() });
  mac.picker = { close: () => child.emit('close', 0) };
  return child;
}

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<ChildProcessModule>();
  const spawn = (command: string) =>
    command.endsWith('screencapture') ? startPicker() : startHelper();
  return { ...actual, spawn, default: { ...actual, spawn } };
});
vi.mock('../settingsStore', async (importOriginal) => ({
  ...(await importOriginal<SettingsModule>()),
  getPreferences: () => ({ computerUseEnabled: true }),
}));
vi.mock('../runtime/desktopTelemetryService', async (importOriginal) => ({
  ...(await importOriginal<TelemetryModule>()),
  recordDesktopEvent: vi.fn(),
}));
vi.mock('../runtime/permissionManager', async (importOriginal) => ({
  ...(await importOriginal<PermissionManagerModule>()),
  getPermissionState: (capability: string) =>
    capability === 'clipboard.read' ? 'prompt' : 'granted',
}));
vi.mock('../runtime/systemPermissions', async (importOriginal) => ({
  ...(await importOriginal<SystemPermissionsModule>()),
  systemPermissionStatus: () => 'granted',
}));

const { pickScreenArea } = await import('../areaPicker');
const { typeText } = await import('../runtime/computerUseService');
const { runScreenAction } = await import('../runtime/computerUseSteps');
const {
  computerUsePhase,
  enterScreenStep,
  finishComputerUse,
  handBackComputerUse,
  holdScreenWhileAsking,
  lendScreen,
} = await import('../runtime/computerUseSession');

const platform = process.platform;
const resourcesPath = process.resourcesPath;
const set = (name: string, value: string): void => {
  Object.defineProperty(process, name, { value, configurable: true });
};
const pickerOpened = () => vi.waitFor(() => expect(mac.picker).not.toBeNull());
const later = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(() => {
  set('platform', 'darwin');
  set('resourcesPath', '/app');
  mac.clipboard = { ...MY_COPY };
  mac.picker = null;
  mac.helpers.length = 0;
  mac.notifications.length = 0;
});

afterEach(async () => {
  handBackComputerUse();
  finishComputerUse(null);
  await later();
  expect(mac.keys.size).toBe(0);
  set('platform', platform);
  set('resourcesPath', resourcesPath);
});

describe('a screenshot the person takes while an agent may use the screen', () => {
  it('gives the clipboard back before the picker opens, so Escape attaches and loses nothing', async () => {
    await enterScreenStep(null, 'computer_screenshot');
    expect(mac.clipboard).toEqual({});

    const picked = lendScreen(pickScreenArea);
    await pickerOpened();
    expect(mac.clipboard).toEqual(MY_COPY);
    expect(mac.keys).toEqual(new Set(['Return']));
    expect(mac.notifications.map(({ title }) => title)).not.toContain('AGI paused');
    mac.picker?.close();

    await expect(picked).resolves.toEqual({ kind: 'cancelled' });
    expect(mac.clipboard).toEqual(MY_COPY);
    expect(computerUsePhase()).toBe('paused');
    expect(mac.notifications.at(-1)?.title).toBe('AGI paused');
  });

  it('keeps a capture sent to the clipboard there, through the rest of the run', async () => {
    await enterScreenStep(null, 'computer_screenshot');
    const picked = lendScreen(pickScreenArea);
    await pickerOpened();
    mac.clipboard = { 'image/png': 'capture' };
    mac.picker?.close();
    await expect(picked).resolves.toEqual({ kind: 'clipboard-changed' });

    handBackComputerUse();
    await enterScreenStep(null, 'computer_screenshot');
    expect(mac.clipboard).toEqual({});
    finishComputerUse(null);
    await later();
    expect(mac.clipboard).toEqual({ 'image/png': 'capture' });
  });

  it('lets no run start under the picker, and one that waited finds no clipboard', async () => {
    const picked = lendScreen(pickScreenArea);
    await pickerOpened();
    const step = enterScreenStep(null, 'computer_screenshot');
    await later();
    expect(computerUsePhase()).toBe('idle');
    mac.clipboard = { 'image/png': 'capture' };
    mac.picker?.close();

    await expect(picked).resolves.toEqual({ kind: 'clipboard-changed' });
    await step;
    expect(computerUsePhase()).toBe('active');
    expect(mac.clipboard).toEqual({});
    await enterScreenStep(null, 'computer_screenshot');
    expect(mac.clipboard).toEqual({});
  });
});

describe('a question that opens while the agent types', () => {
  it('is asked once the typing has stopped, and the step is told it was cut off', async () => {
    await enterScreenStep(null, 'computer_type');
    const typing = runScreenAction(null, 'computer_type', { text: 'a long text' }, () =>
      typeText('a long text'),
    );
    const outcome = typing.then(
      () => 'typed to the end',
      (error: Error) => error.message,
    );
    await vi.waitFor(() => expect(mac.helpers.at(-1)?.actions).toContain('type'));

    const aliveWhenAsked: boolean[] = [];
    await holdScreenWhileAsking(null, async () => {
      aliveWhenAsked.push(mac.helpers.some(({ alive }) => alive));
      expect(mac.clipboard).toEqual(MY_COPY);
      return false;
    });

    expect(aliveWhenAsked).toEqual([false]);
    await expect(outcome).resolves.toMatch(/cut off and may be partly done.*fresh screenshot/);
    expect(computerUsePhase()).toBe('active');
  });
});
