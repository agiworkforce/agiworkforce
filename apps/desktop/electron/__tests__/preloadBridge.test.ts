import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HOST_FULL_SCREEN_CHANNELS,
  HOST_NAVIGATION_CHANNELS,
  HOST_ZOOM_CHANNELS,
  type HostFullScreen,
} from '@agiworkforce/local-runtime-contract';
import {
  ELECTRON_IPC_CHANNELS,
  QUICK_WRITE_PANEL_ARGUMENT,
} from '../../src/lib/tauri-electron/bridgeContract';

const exposed = new Map<string, Record<string, unknown>>();

const invoke = vi.fn(async (..._args: unknown[]): Promise<unknown> => undefined);
const send = vi.fn();
const subscriptions = new Map<string, (event: unknown, payload: unknown) => void>();
const getPathForFile = vi.fn((_file: unknown) => '');

vi.mock('electron', () => ({
  contextBridge: {
    exposeInMainWorld: vi.fn((key: string, value: Record<string, unknown>) => {
      exposed.set(key, value);
    }),
  },
  ipcRenderer: {
    invoke,
    send: (...args: unknown[]) => send(...args),
    on: vi.fn((channel: string, listener: (event: unknown, payload: unknown) => void) => {
      subscriptions.set(channel, listener);
    }),
    removeListener: vi.fn((channel: string) => {
      subscriptions.delete(channel);
    }),
  },
  webUtils: { getPathForFile },
}));

const RETIRED = ['handles', 'invokeBridge', 'windowControl', 'dialog', 'relaunch'];
const HOSTED_PAGE = [
  'invokeRuntime',
  'onDeepLink',
  'onVoiceHotkey',
  'onHostCommand',
  'onRuntimeEvent',
  'readPreferences',
  'writePreferences',
  'openExternal',
  'notify',
  'checkForUpdate',
  'openUpdateInstaller',
  'restartToUpdate',
  'setTerminalState',
  'setSideChatState',
  'setPaneState',
  'setRunningTurns',
];

const originalArgv = [...process.argv];
const hostedOrigin = location.origin;
const observers = vi.spyOn(MutationObserver.prototype, 'observe');

async function loadPreload(extraArguments: string[]): Promise<Record<string, unknown>> {
  process.argv = [
    ...originalArgv,
    '--agi-app-version=1.8.0',
    `--agi-app-origin=${hostedOrigin}`,
    ...extraArguments,
  ];
  exposed.clear();
  vi.resetModules();
  await import('../preload');
  const bridge = exposed.get('agiHost');
  if (!bridge) throw new Error('the preload exposed no bridge');
  return bridge;
}

afterEach(() => {
  process.argv = [...originalArgv];
  for (const observer of observers.mock.contexts) observer.disconnect();
  observers.mockClear();
});

describe('what the preload puts on the page', () => {
  it('exposes the hosted page bridge and nothing that drives the window or the account', async () => {
    const bridge = await loadPreload([]);

    for (const name of RETIRED) expect(name in bridge, name).toBe(false);
    for (const name of HOSTED_PAGE) expect(typeof bridge[name], name).toBe('function');
    expect(bridge['appVersion']).toBe('1.8.0');
    expect(bridge['browserSignIn']).toEqual({ cancellation: true });
  });
});

describe('a dictation press for the page', () => {
  it('is answered to main only while the page listens for it', async () => {
    const bridge = await loadPreload([]);
    const pressed = vi.fn();
    const stop = (bridge['onVoiceHotkey'] as (callback: () => void) => () => void)(pressed);

    subscriptions.get(ELECTRON_IPC_CHANNELS.voiceHotkey)?.({}, undefined);

    expect(pressed).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(ELECTRON_IPC_CHANNELS.voiceHeard);
    stop();
    expect(subscriptions.has(ELECTRON_IPC_CHANNELS.voiceHotkey)).toBe(false);
  });
});

describe('Quick Write for the page', () => {
  type Panel = {
    onRequest: (callback: (request: unknown) => void) => () => void;
    ready: () => void;
    insert: (id: number, result: unknown) => Promise<unknown>;
  };
  const platform = process.platform;
  afterEach(() => Object.defineProperty(process, 'platform', { value: platform }));
  const on = (value: NodeJS.Platform) =>
    Object.defineProperty(process, 'platform', { value, configurable: true });

  it('offers the settings on a Mac only, and the panel to its own window only', async () => {
    on('darwin');
    const page = await loadPreload([]);
    expect(page).toHaveProperty('quickWrite');
    expect(page).not.toHaveProperty('quickWritePanel');
    expect(await loadPreload([QUICK_WRITE_PANEL_ARGUMENT])).toHaveProperty('quickWritePanel');
    on('win32');
    expect(await loadPreload([])).not.toHaveProperty('quickWrite');
  });

  it('carries a press to the panel and its text back', async () => {
    on('darwin');
    const bridge = await loadPreload([QUICK_WRITE_PANEL_ARGUMENT]);
    const panel = bridge['quickWritePanel'] as Panel;
    const seen = vi.fn();
    const stop = panel.onRequest(seen);
    panel.ready();
    expect(send).toHaveBeenCalledWith(
      ELECTRON_IPC_CHANNELS.quickWriteSignal,
      'ready',
      undefined,
      undefined,
    );
    const request = { kind: 'finish', id: 4 };
    subscriptions.get(ELECTRON_IPC_CHANNELS.quickWriteRequest)?.({}, request);
    expect(seen).toHaveBeenCalledExactlyOnceWith(request);
    await panel.insert(4, { text: 'hello' });
    expect(invoke).toHaveBeenLastCalledWith(ELECTRON_IPC_CHANNELS.quickWritePanel, 'insert', 4, {
      text: 'hello',
    });
    stop();
    expect(subscriptions.has(ELECTRON_IPC_CHANNELS.quickWriteRequest)).toBe(false);
  });
});

describe('window history for the page', () => {
  type Navigation = {
    read: () => Promise<unknown>;
    go: (direction: string) => Promise<void>;
    onChange: (callback: (state: unknown) => void) => () => void;
  };

  async function navigation(): Promise<Navigation> {
    const bridge = await loadPreload([]);
    return bridge['navigation'] as Navigation;
  }

  it('reads the state main reports, and answers nowhere to go for anything else', async () => {
    const nav = await navigation();

    invoke.mockResolvedValueOnce({ canGoBack: true, canGoForward: false });
    await expect(nav.read()).resolves.toEqual({ canGoBack: true, canGoForward: false });
    expect(invoke).toHaveBeenLastCalledWith(HOST_NAVIGATION_CHANNELS.read);

    invoke.mockResolvedValueOnce({ canGoBack: 'yes' });
    await expect(nav.read()).resolves.toEqual({ canGoBack: false, canGoForward: false });
  });

  it('asks main to step in a direction', async () => {
    const nav = await navigation();

    await nav.go('forward');

    expect(invoke).toHaveBeenLastCalledWith(HOST_NAVIGATION_CHANNELS.go, 'forward');
  });

  it('passes on well-formed changes until the page unsubscribes', async () => {
    const nav = await navigation();
    const seen = vi.fn();

    const stop = nav.onChange(seen);
    const send = subscriptions.get(HOST_NAVIGATION_CHANNELS.changed);
    send?.({}, { canGoBack: false, canGoForward: true, extra: 'dropped' });
    send?.({}, 'not a state');
    stop();

    expect(seen.mock.calls).toEqual([[{ canGoBack: false, canGoForward: true }]]);
    expect(subscriptions.has(HOST_NAVIGATION_CHANNELS.changed)).toBe(false);
  });
});

describe('the window zoom for the page', () => {
  type Zoom = {
    read: () => Promise<unknown>;
    onChange: (callback: (factor: number) => void) => () => void;
  };

  async function zoom(): Promise<Zoom> {
    const bridge = await loadPreload([]);
    return bridge['zoom'] as Zoom;
  }

  it('reads the factor main holds, and reads anything else as no zoom', async () => {
    const zoomBridge = await zoom();

    invoke.mockResolvedValueOnce(1.44);
    await expect(zoomBridge.read()).resolves.toBe(1.44);
    expect(invoke).toHaveBeenLastCalledWith(HOST_ZOOM_CHANNELS.read);

    for (const bad of [0, -2, Number.NaN, '1.2', null, undefined]) {
      invoke.mockResolvedValueOnce(bad);
      await expect(zoomBridge.read(), String(bad)).resolves.toBe(1);
    }
  });

  it('passes on well-formed changes until the page unsubscribes', async () => {
    const zoomBridge = await zoom();
    const seen = vi.fn();

    const stop = zoomBridge.onChange(seen);
    const send = subscriptions.get(HOST_ZOOM_CHANNELS.changed);
    send?.({}, 1.2);
    send?.({}, 0);
    send?.({}, 'not a factor');
    stop();

    expect(seen.mock.calls).toEqual([[1.2]]);
    expect(subscriptions.has(HOST_ZOOM_CHANNELS.changed)).toBe(false);
  });
});

describe('full screen for the page', () => {
  it('reads it from main and takes anything but yes for no', async () => {
    const fullScreen = (await loadPreload([]))['fullScreen'] as HostFullScreen;
    invoke.mockResolvedValueOnce(true);
    await expect(fullScreen.read()).resolves.toBe(true);
    expect(invoke).toHaveBeenLastCalledWith(HOST_FULL_SCREEN_CHANNELS.read);
    invoke.mockResolvedValueOnce('yes');
    await expect(fullScreen.read()).resolves.toBe(false);
  });

  it('passes on the changes until the page unsubscribes', async () => {
    const fullScreen = (await loadPreload([]))['fullScreen'] as HostFullScreen;
    const seen = vi.fn();
    const stop = fullScreen.onChange(seen);
    const send = subscriptions.get(HOST_FULL_SCREEN_CHANNELS.changed);
    send?.({}, true);
    send?.({}, 1);
    send?.({}, false);
    stop();
    expect(seen.mock.calls).toEqual([[true], [false]]);
    expect(subscriptions.has(HOST_FULL_SCREEN_CHANNELS.changed)).toBe(false);
  });
});

describe('a drop on the page', () => {
  async function dropListener(): Promise<(event: unknown) => void> {
    const listen = vi.spyOn(window, 'addEventListener');
    try {
      await loadPreload([]);
      const registered = listen.mock.calls.find(([type]) => type === 'drop')?.[1];
      if (typeof registered !== 'function') throw new Error('the preload listens for no drop');
      return registered as (event: unknown) => void;
    } finally {
      listen.mockRestore();
    }
  }

  const folder = { name: 'project' };
  const drop = (isTrusted: boolean) => ({ isTrusted, dataTransfer: { files: [folder] } });
  const sentPaths = () =>
    invoke.mock.calls.filter(
      ([, paths]) => Array.isArray(paths) && paths.includes('/work/project'),
    );

  it('sends the folder a person dropped to main for a grant', async () => {
    const listener = await dropListener();
    getPathForFile.mockClear().mockReturnValue('/work/project');
    invoke.mockClear();

    listener(drop(true));

    expect(sentPaths()).toHaveLength(1);
  });

  it('ignores a drop the page dispatched itself', async () => {
    const listener = await dropListener();
    getPathForFile.mockClear().mockReturnValue('/work/project');
    invoke.mockClear();

    listener(drop(false));
    window.dispatchEvent(new Event('drop'));

    expect(sentPaths()).toHaveLength(0);
    expect(getPathForFile).not.toHaveBeenCalledWith(folder);
  });
});

describe('the theme report', () => {
  const themeCalls = () =>
    invoke.mock.calls.filter(([channel]) => channel === ELECTRON_IPC_CHANNELS.rendererTheme);

  afterEach(() => {
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-theme-preference');
    vi.unstubAllGlobals();
  });

  it('reports a resolved theme from an older hosted app', async () => {
    document.documentElement.setAttribute('data-theme', 'dark');
    invoke.mockClear();
    await loadPreload([]);

    expect(themeCalls()).toEqual([[ELECTRON_IPC_CHANNELS.rendererTheme, 'dark']]);
  });

  it('keeps the system preference when the resolved palette changes', async () => {
    const root = document.documentElement;
    root.setAttribute('data-theme-preference', 'system');
    root.setAttribute('data-theme', 'dark');
    invoke.mockClear();
    await loadPreload([]);
    root.setAttribute('data-theme', 'light');
    await Promise.resolve();

    expect(themeCalls()).toEqual([[ELECTRON_IPC_CHANNELS.rendererTheme, 'system']]);
    root.setAttribute('data-theme-preference', 'light');
    await vi.waitFor(() => expect(themeCalls()).toHaveLength(2));
    expect(themeCalls()[1]).toEqual([ELECTRON_IPC_CHANNELS.rendererTheme, 'light']);
  });

  it.each(['null', 'https://signin.example.test'])(
    'makes no theme bridge call from origin %s',
    async (origin) => {
      vi.stubGlobal('location', { origin });
      document.documentElement.setAttribute('data-theme', 'dark');
      invoke.mockClear();
      await loadPreload([]);

      expect(themeCalls()).toEqual([]);
    },
  );

  it('waits for the hosted app to declare a theme', async () => {
    invoke.mockClear();
    await loadPreload([]);

    expect(themeCalls()).toEqual([]);
  });
});

describe('a downloaded update the page missed', () => {
  type RuntimeEvents = { onRuntimeEvent: (callback: (event: unknown) => void) => () => void };

  async function runtimeEvents(): Promise<RuntimeEvents> {
    return (await loadPreload([])) as unknown as RuntimeEvents;
  }

  it('is replayed to a page that subscribes after the update finished downloading', async () => {
    const bridge = await runtimeEvents();
    invoke.mockClear();
    invoke.mockResolvedValueOnce({ version: '1.3.0' });
    const seen = vi.fn();

    bridge.onRuntimeEvent(seen);
    await vi.waitFor(() => expect(seen).toHaveBeenCalledTimes(1));

    expect(invoke).toHaveBeenCalledWith(ELECTRON_IPC_CHANNELS.pendingUpdate);
    expect(seen).toHaveBeenCalledWith({ kind: 'update-ready', version: '1.3.0' });
  });

  it('says nothing when no update is downloaded', async () => {
    const bridge = await runtimeEvents();
    invoke.mockClear();
    invoke.mockResolvedValueOnce(null);
    const seen = vi.fn();

    bridge.onRuntimeEvent(seen);
    await vi.waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(ELECTRON_IPC_CHANNELS.pendingUpdate),
    );
    await Promise.resolve();

    expect(seen).not.toHaveBeenCalled();
  });

  it('is not delivered to a page that already unsubscribed', async () => {
    const bridge = await runtimeEvents();
    invoke.mockClear();
    let answer!: (value: unknown) => void;
    invoke.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const seen = vi.fn();

    const stop = bridge.onRuntimeEvent(seen);
    stop();
    answer({ version: '1.3.0' });
    await Promise.resolve();
    await Promise.resolve();

    expect(seen).not.toHaveBeenCalled();
  });
});
