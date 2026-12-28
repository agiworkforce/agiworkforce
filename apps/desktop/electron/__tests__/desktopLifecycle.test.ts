import { PRODUCT_NAMES } from '@agiworkforce/types';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserWindow } from 'electron';
import type { DeveloperSessionEvent } from '@agiworkforce/local-runtime-contract';
import {
  DESKTOP_RUNTIME_CHANNEL,
  HOST_ZOOM_CHANNELS,
  localSessionPath,
} from '@agiworkforce/local-runtime-contract';
import { ELECTRON_IPC_CHANNELS } from '../../src/lib/tauri-electron/bridgeContract';
import type { AgiCodeConfiguration } from '../agiCode';
import { defineShellInkGlobals } from './shellTokenGlobals';

type ComputerUseSessionModule = typeof import('../runtime/computerUseSession');
type Listener = (...args: unknown[]) => void;

const userData = mkdtempSync(path.join(os.tmpdir(), 'agi-lifecycle-'));
const queueFile = path.join(userData, 'deep-link-queue.json');
writeFileSync(
  queueFile,
  JSON.stringify([
    { url: 'agiworkforce-cloud://chat/held-1', receivedAt: Date.now() - 1_000 },
    { url: 'agiworkforce-cloud://chat/held-2', receivedAt: Date.now() - 500 },
    { url: 'agiworkforce-cloud://chat/stale', receivedAt: Date.now() - 60 * 60_000 },
  ]),
);

const appHandlers = new Map<string, Listener>();
const ipcHandlers = new Map<string, Listener>();
const loadedUrls: string[] = [];
const sent: Array<[string, unknown]> = [];
const windowHandlers = new Map<string, Listener[]>();
const ipcListeners = new Map<string, Listener>();
const windowOwnHandlers = new Map<string, Listener[]>();
const createdWindows: Array<{ hide: ReturnType<typeof vi.fn>; show: ReturnType<typeof vi.fn> }> =
  [];
let loading = true;
let pageUrl = 'https://agiworkforce.com/chat';
let zoomFactor = 1;
const unsavedWindows = new Set<number>();

vi.mock('electron', () => {
  class BrowserWindow {
    static fromWebContents = vi.fn(() => null);
    static getAllWindows = vi.fn(() => []);
    static getFocusedWindow = vi.fn((): BrowserWindow | null => null);
    static nextId = 1;
    id = BrowserWindow.nextId++;
    webContents = {
      id: 700 + this.id,
      send: (channel: string, payload: unknown) => sent.push([channel, payload]),
      on: vi.fn((event: string, listener: Listener) => {
        windowHandlers.set(event, [...(windowHandlers.get(event) ?? []), listener]);
      }),
      isDestroyed: () => false,
      once: vi.fn(),
      off: vi.fn(),
      isLoading: () => loading,
      isLoadingMainFrame: () => loading,
      getURL: () => pageUrl,
      setWindowOpenHandler: vi.fn(),
      setZoomLevel: vi.fn(),
      getZoomFactor: () => zoomFactor,
      focus: vi.fn(),
      executeJavaScript: vi.fn(
        async (script: string) => script.includes('beforeunload') && unsavedWindows.has(this.id),
      ),
    };
    constructor(public options: unknown) {
      createdWindows.push(this);
    }
    once = vi.fn((event: string, listener: Listener) => {
      windowOwnHandlers.set(event, [...(windowOwnHandlers.get(event) ?? []), listener]);
    });
    on = vi.fn((event: string, listener: Listener) => {
      windowOwnHandlers.set(event, [...(windowOwnHandlers.get(event) ?? []), listener]);
    });
    hide = vi.fn();
    close = vi.fn();
    setFullScreen = vi.fn();
    loadURL = vi.fn(async (url: string) => {
      loadedUrls.push(url);
    });
    show = vi.fn();
    focus = vi.fn();
    restore = vi.fn();
    maximize = vi.fn();
    getBounds = () => ({ x: 0, y: 0, width: 1280, height: 800 });
    isMinimized = () => false;
    isDestroyed = () => false;
    getTitle = () => '';
    isFocused = () => false;
    isMaximized = () => false;
    isFullScreen = () => false;
    isVisible = () => true;
  }
  const session = {
    setPermissionRequestHandler: vi.fn(),
    setPermissionCheckHandler: vi.fn(),
    setDisplayMediaRequestHandler: vi.fn(),
    on: vi.fn(),
    clearCache: vi.fn(async () => undefined),
    clearCodeCaches: vi.fn(async () => undefined),
    clearStorageData: vi.fn(async () => undefined),
  };
  return {
    net: { isOnline: vi.fn(() => true), fetch: vi.fn(async () => ({ status: 200 })) },
    powerMonitor: { on: vi.fn(), removeListener: vi.fn() },
    powerSaveBlocker: { start: vi.fn(() => 1), stop: vi.fn(), isStarted: vi.fn(() => false) },
    BrowserWindow,
    Notification: Object.assign(
      vi.fn(function Notification() {
        return { on: vi.fn(), show: vi.fn(), close: vi.fn() };
      }),
      { isSupported: () => true },
    ),
    Menu: { buildFromTemplate: vi.fn(() => ({})), setApplicationMenu: vi.fn() },
    nativeTheme: { shouldUseDarkColors: true, on: vi.fn(), off: vi.fn() },
    app: {
      name: 'AGI Desktop',
      isPackaged: true,
      requestSingleInstanceLock: () => true,
      setName: vi.fn(),
      setPath: vi.fn(),
      setAsDefaultProtocolClient: vi.fn(),
      setLoginItemSettings: vi.fn(),
      setBadgeCount: vi.fn(),
      relaunch: vi.fn(),
      // Quick Write listens for a focused window too, so one event has several listeners.
      on: vi.fn((event: string, listener: Listener) => {
        const earlier = appHandlers.get(event);
        appHandlers.set(event, (...args) => {
          earlier?.(...args);
          listener(...args);
        });
      }),
      removeListener: vi.fn(),
      whenReady: () => Promise.resolve(),
      isReady: () => true,
      getVersion: () => '1.2.0',
      getAppPath: () => '/app',
      getPath: () => userData,
      quit: vi.fn(),
      focus: vi.fn(),
      hide: vi.fn(),
      exit: vi.fn(),
      setAboutPanelOptions: vi.fn(),
      isInApplicationsFolder: vi.fn(() => true),
      moveToApplicationsFolder: vi.fn(() => true),
    },
    autoUpdater: {
      setFeedURL: vi.fn(),
      on: vi.fn(),
      checkForUpdates: vi.fn(),
      quitAndInstall: vi.fn(),
    },
    clipboard: { writeText: vi.fn() },
    desktopCapturer: { getSources: vi.fn(async () => []) },
    dialog: { showMessageBox: vi.fn(), showMessageBoxSync: vi.fn(() => 0) },
    ipcMain: {
      handle: vi.fn((channel: string, handler: Listener) => ipcHandlers.set(channel, handler)),
      on: vi.fn((channel: string, listener: Listener) => ipcListeners.set(channel, listener)),
    },
    protocol: { registerSchemesAsPrivileged: vi.fn(), handle: vi.fn() },
    screen: {
      getAllDisplays: vi.fn(() => [{ workArea: { x: 0, y: 0, width: 1440, height: 900 } }]),
      getDisplayMatching: vi.fn(() => ({ workArea: { x: 0, y: 0, width: 1440, height: 900 } })),
    },
    session: { defaultSession: session, fromPartition: () => session },
    shell: { openExternal: vi.fn(), openPath: vi.fn() },
  };
});

let preferences = { showInMenuBar: true };

let downloadedVersion: string | null = null;
let updateWaits = false;
let updaterFails: () => void = () => undefined;
const installDownloadedUpdate = vi.fn(() => downloadedVersion !== null);
vi.mock('../desktopAutoUpdate', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  downloadedUpdate: () => downloadedVersion,
  autoUpdateState: () => (downloadedVersion !== null ? 'ready' : 'idle'),
  installDownloadedUpdate,
  autoUpdateWaiting: () => updateWaits,
  startAutoUpdate: (_architecture: string, _onReady: () => void, onError: () => void) => {
    updaterFails = onError;
  },
}));

const applyQuickWrite = vi.fn(async () => undefined);
type QuickWriteServiceModule = typeof import('../quickWrite/service');
vi.mock('../quickWrite/service', async (importOriginal) => {
  const actual = await importOriginal<QuickWriteServiceModule>();
  return {
    ...actual,
    createQuickWriteService: (deps: Parameters<typeof actual.createQuickWriteService>[0]) => ({
      ...actual.createQuickWriteService(deps),
      apply: applyQuickWrite,
    }),
  };
});

const showLoadingOverlay = vi.fn(() => vi.fn());
vi.mock('../loadingOverlay', () => ({ showLoadingOverlay }));

vi.mock('../settingsStore', async (importOriginal) => {
  const core = await import('../garnishCore');
  return {
    ...(await importOriginal<object>()),
    getSettings: () => ({}),
    getShortcuts: () => ({ ...core.DEFAULT_SHORTCUTS }),
    getPreferences: () => ({ ...core.DEFAULT_PREFERENCES, ...preferences }),
    saveSettings: vi.fn(),
    saveSettingsDurably: vi.fn(),
    settingsFilePath: () => path.join(userData, 'settings.json'),
  };
});

const agiCode = vi.hoisted(() => ({
  running: false,
  turns: 0 as number | null,
  halt: vi.fn(),
  stop: vi.fn(async () => undefined),
  configuration: null as AgiCodeConfiguration | null,
}));
vi.mock('../agiCode', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  configureAgiCode: (next: AgiCodeConfiguration) => {
    agiCode.configuration = next;
  },
  agiCodeIsRunning: () => agiCode.running,
  agiCodeRunningTurns: async () => agiCode.turns,
  haltAgiCode: agiCode.halt,
  stopAgiCode: agiCode.stop,
}));

let trayHandlers: Record<string, unknown> | null = null;
let trayShown = false;
const refreshTrayMenu = vi.fn();
vi.mock('../tray', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createTray: vi.fn((handlers: Record<string, unknown>) => {
    trayHandlers = handlers;
    trayShown = true;
  }),
  destroyTray: vi.fn(() => {
    trayShown = false;
  }),
  hasTray: () => trayShown,
  refreshTrayMenu: (handlers: unknown) => refreshTrayMenu(handlers),
}));

let shortcutHandlers: Record<string, () => void> | null = null;
let aShortcutCameBack = false;
const retryTakenShortcuts = vi.fn(() => aShortcutCameBack);
vi.mock('../shortcuts', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  registerGarnishShortcuts: vi.fn((handlers: Record<string, () => void>) => {
    shortcutHandlers = handlers;
    return [];
  }),
  unregisterGarnishShortcuts: vi.fn(),
  shortcutRegistrations: () => [],
  retryTakenShortcuts: () => retryTakenShortcuts(),
}));

let emitSessionEvent: ((rootId: string, event: DeveloperSessionEvent) => void) | null = null;
const interruptDeveloperTurn = vi.fn(async () => true);
const killAllDeveloperRuntimes = vi.fn();
vi.mock('../runtime/developerSessionService', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  configureDeveloperSessions: vi.fn(
    (config: { emit: (rootId: string, event: DeveloperSessionEvent) => void }) => {
      emitSessionEvent = config.emit;
    },
  ),
  answerDeveloperApproval: vi.fn(async () => true),
  interruptDeveloperTurn,
  resolveBinaryPath: vi.fn(),
  killAllDeveloperRuntimes,
}));

let shellRuns = 0;
const cancelAllShellRuns = vi.fn();
const endShellRunsOfAccount = vi.fn();
vi.mock('../runtime/shellService', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  activeShellRunCount: () => shellRuns,
  cancelAllShellRuns,
  endShellRunsOfAccount,
}));

let remoteStatus: 'idle' | 'connected' = 'idle';
const stopRemoteControl = vi.fn();
vi.mock('../remote/remoteControlService', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  configureRemoteControl: vi.fn(),
  relayDeveloperSessionEvent: vi.fn(),
  remoteControlState: () => ({
    status: remoteStatus,
    pairingCode: null,
    expiresAt: null,
    phoneName: 'Pixel',
    attachedSessions: 0,
    error: null,
  }),
  stopRemoteControl,
}));

let takenOver = false;
let screenRunning = false;
type Ask = () => Promise<boolean>;
const holdScreenWhileAsking = vi.fn((_window: BrowserWindow | null, ask: Ask) => ask());
let screenClosed = false;
const lendScreen = vi.fn(async (use: () => Promise<unknown>) => use());
const takeOverComputerUse = vi.fn(() => {
  takenOver = true;
});
vi.mock('../runtime/computerUseSession', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  computerUsePhase: () => (takenOver ? 'paused' : screenRunning ? 'active' : 'idle'),
  holdScreenWhileAsking: (window: BrowserWindow | null, ask: Ask) =>
    holdScreenWhileAsking(window, ask),
  lendScreen: (use: () => Promise<unknown>) => lendScreen(use),
  closeScreenToAgents: () => {
    screenClosed = true;
    return () => {
      screenClosed = false;
    };
  },
  configureComputerUse: vi.fn(),
  handBackComputerUse: vi.fn(() => {
    takenOver = false;
  }),
  shutDownComputerUse: vi.fn(),
  takeOverComputerUse,
}));

let computerUseGrant: 'granted' | 'prompt' = 'prompt';
vi.mock('../runtime/permissionManager', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPermissionState: (capability: string) =>
    capability === 'computer.use' ? computerUseGrant : 'prompt',
}));

const dispatchRuntime = vi.fn(async (_window: unknown, command: string) => {
  if (command === 'computer_stop') computerUseGrant = 'prompt';
  if (command === 'computer_screenshot') computerUseGrant = 'granted';
  return { ok: true, value: null };
});
vi.mock('../runtime/dispatcher', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  dispatch: (window: unknown, command: string) => dispatchRuntime(window, command),
}));

vi.mock('../runtime/workspaceStore', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getRoot: (id: string) => (id === 'root-1' ? { id, name: 'agiworkforce' } : undefined),
}));
vi.mock('../browser/bridgeServer', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  BrowserBridgeError: class extends Error {},
  pairingState: vi.fn(),
  startBrowserBridge: vi.fn(async () => undefined),
  stopBrowserBridge: vi.fn(async () => undefined),
}));
vi.mock('../quickAsk', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  destroyQuickAsk: vi.fn(),
  hideQuickAsk: vi.fn(),
  isQuickAskVisible: () => false,
  toggleQuickAsk: vi.fn(),
  warmUpQuickAsk: vi.fn(),
}));
vi.mock('../screenshot', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  captureToChat: vi.fn(),
  captureWindowToChat: vi.fn(),
}));
const dictateNewChat = vi.fn(async (_main: unknown, _open: () => Promise<unknown>) => undefined);
vi.mock('../voiceDictation', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  toggleGlobalDictation: vi.fn(),
  dictateNewChat: (main: unknown, open: () => Promise<unknown>) => dictateNewChat(main, open),
}));
vi.mock('../windowPolicy', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  applyRemoteWindowPolicy: vi.fn(),
  openExternally: vi.fn(),
}));
vi.mock('../appMenu', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  installAppMenu: vi.fn(),
}));
vi.mock('../launchAtLogin', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isLaunchAtLoginEnabled: vi.fn(() => false),
  syncLaunchAtLogin: vi.fn(),
  setLaunchAtLogin: vi.fn(),
}));

defineShellInkGlobals();
await import('../main');
await new Promise((resolve) => setTimeout(resolve, 0));
const electron = await import('electron');
const startupAboutCalls = [...vi.mocked(electron.app.setAboutPanelOptions).mock.calls];
const startupPowerCalls = [...vi.mocked(electron.powerMonitor.on).mock.calls] as unknown as Array<
  [string, Listener]
>;
const startupMessageBoxCalls = [...vi.mocked(electron.dialog.showMessageBox).mock.calls];
const startupMoveCalls = [...vi.mocked(electron.app.moveToApplicationsFolder).mock.calls];
const showMessageBox = vi.mocked(electron.dialog.showMessageBox);
const quit = vi.mocked(electron.app.quit);
const { installAppMenu } = await import('../appMenu');
const { captureToChat, captureWindowToChat } = await import('../screenshot');

function emit(event: DeveloperSessionEvent, rootId = 'root-1'): void {
  if (!emitSessionEvent) throw new Error('developer sessions were never configured');
  emitSessionEvent(rootId, event);
}

function beforeQuit(): { preventDefault: ReturnType<typeof vi.fn> } {
  const handler = appHandlers.get('before-quit');
  if (!handler) throw new Error('no before-quit handler');
  const event = { preventDefault: vi.fn() };
  handler(event);
  return event;
}

function menuActions(): import('../appMenu').AppMenuActions {
  appHandlers.get('browser-window-focus')?.();
  const actions = vi.mocked(installAppMenu).mock.calls.at(-1)?.[0];
  if (!actions) throw new Error('the menu was never installed');
  return actions;
}

function leaveUnsavedPage(answer: 'stay' | 'leave'): { preventDefault: ReturnType<typeof vi.fn> } {
  const listener = windowHandlers.get('will-prevent-unload')?.[0];
  if (!listener) throw new Error('nothing asks about unsaved changes');
  vi.mocked(electron.dialog.showMessageBoxSync).mockReturnValueOnce(answer === 'leave' ? 1 : 0);
  const event = { preventDefault: vi.fn() };
  listener(event);
  return event;
}

function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function pageLoaded(): void {
  for (const listener of windowHandlers.get('did-finish-load') ?? []) listener();
  for (const listener of windowHandlers.get('did-stop-loading') ?? []) listener();
}

function deepLinksSent(): unknown[] {
  return sent
    .filter(([channel]) => channel === ELECTRON_IPC_CHANNELS.deepLink)
    .map(([, url]) => url);
}

afterEach(() => {
  takenOver = false;
});

const pageHandlers = new Map<string, Listener>();
const report = (pageId: number, running: string[], onThisComputer: string[] = []): void => {
  const mainFrame = { url: 'https://agiworkforce.com/chat' };
  ipcListeners.get(ELECTRON_IPC_CHANNELS.runningTurns)?.(
    {
      senderFrame: mainFrame,
      sender: {
        id: pageId,
        mainFrame,
        on: (name: string, listener: Listener) => pageHandlers.set(name, listener),
        off: vi.fn(),
      },
    },
    { running, onThisComputer },
  );
};
const windowPage = (): number =>
  (createdWindows[0] as unknown as { webContents: { id: number } }).webContents.id;

describe('the right-click menu of the window', () => {
  it('is there from the first page on', () => {
    expect(windowHandlers.get('context-menu')).toHaveLength(1);
  });
});

describe('the first page of a window', () => {
  it('keeps loading visible through a blank paint and removes it when the page draws', async () => {
    await vi.waitFor(() => expect(showLoadingOverlay).toHaveBeenCalledTimes(1), { timeout: 3_000 });
    expect(createdWindows[0]?.show).toHaveBeenCalled();
    const removeOverlay = showLoadingOverlay.mock.results[0]?.value;
    expect(removeOverlay).toBeDefined();
    const readyToShow = windowOwnHandlers.get('ready-to-show')?.[0];
    expect(readyToShow).toBeDefined();

    const initialPage = pageUrl;
    try {
      pageUrl = '';
      readyToShow?.();
      expect(removeOverlay).not.toHaveBeenCalled();

      pageUrl = initialPage;
      readyToShow?.();
      expect(removeOverlay).toHaveBeenCalledTimes(1);
    } finally {
      pageUrl = initialPage;
    }
  });
});

describe('deep links held until the renderer is ready', () => {
  it('replays links held from the last run, then new ones, in order once the page loads', () => {
    appHandlers.get('open-url')?.({ preventDefault: vi.fn() }, 'agiworkforce-cloud://chat/new-1');
    appHandlers.get('open-url')?.({ preventDefault: vi.fn() }, 'agiworkforce-cloud://chat/new-2');
    expect(deepLinksSent()).toEqual([]);

    for (const listener of windowHandlers.get('did-finish-load') ?? []) listener();
    expect(deepLinksSent()).toEqual([]);

    loading = false;
    pageLoaded();

    expect(deepLinksSent()).toEqual([
      'agiworkforce-cloud://chat/held-1',
      'agiworkforce-cloud://chat/held-2',
      'agiworkforce-cloud://chat/new-1',
      'agiworkforce-cloud://chat/new-2',
    ]);

    sent.length = 0;
    pageLoaded();
    expect(deepLinksSent()).toEqual([]);
  });
});

describe('what main sends to a window', () => {
  const runtimeEvents = () =>
    sent.filter(([channel]) => channel === 'agi:desktop-runtime-event').map(([, event]) => event);

  beforeEach(() => {
    sent.length = 0;
    pageUrl = 'https://agiworkforce.com/chat';
    emit({ type: 'runtime-stopped', message: 'reset' });
    sent.length = 0;
  });

  it('reaches the app page, and not a sign-in provider or an offline screen the window is on', () => {
    const started = { type: 'turn-started', threadId: 'thread-1', turnId: 'turn-1' } as const;

    emit(started);
    expect(runtimeEvents()).toEqual([
      { kind: 'developer-session', rootId: 'root-1', event: started },
    ]);

    sent.length = 0;
    for (const elsewhere of [
      'https://accounts.google.com/o/oauth2/auth',
      'https://agiworkforce.com.evil.example/chat',
      'data:text/html,offline',
    ]) {
      pageUrl = elsewhere;
      emit({ type: 'output-delta', threadId: 'thread-1', turnId: 'turn-1', delta: 'private' });
      appHandlers.get('open-url')?.({ preventDefault: vi.fn() }, 'agiworkforce-cloud://chat/x');
    }
    expect(sent).toEqual([]);

    pageUrl = 'https://agiworkforce.com/chat';
    pageLoaded();
    expect(deepLinksSent()).toEqual(['agiworkforce-cloud://chat/x']);
  });
});

// Regression for desktop VQ-1: the page cannot measure its own zoom after a window
// resize, so main tells it the factor whenever it applies the stored level.
describe('the zoom main tells the page', () => {
  const zoomSent = () =>
    sent.filter(([channel]) => channel === HOST_ZOOM_CHANNELS.changed).map(([, factor]) => factor);

  beforeEach(() => {
    sent.length = 0;
    pageUrl = 'https://agiworkforce.com/chat';
    zoomFactor = 1;
  });

  afterEach(() => {
    zoomFactor = 1;
  });

  it('sends the factor in force when the app page finishes loading', () => {
    zoomFactor = 1.2;

    pageLoaded();

    expect(zoomSent()).toContain(1.2);
  });

  it('sends nothing while a sign-in provider holds the window', () => {
    pageUrl = 'https://accounts.google.com/o/oauth2/auth';
    zoomFactor = 1.2;

    pageLoaded();

    expect(zoomSent()).toEqual([]);
  });
});

describe('closing the main window', () => {
  const realPlatform = process.platform;
  const asPlatform = (platform: NodeJS.Platform): void => {
    Object.defineProperty(process, 'platform', { value: platform, configurable: true });
  };
  const closeMainWindow = (): { preventDefault: ReturnType<typeof vi.fn> } => {
    const event = { preventDefault: vi.fn() };
    for (const listener of windowOwnHandlers.get('close') ?? []) listener(event);
    return event;
  };
  const mainWindowStub = createdWindows[0];

  beforeEach(() => {
    showMessageBox.mockReset();
    shellRuns = 0;
    remoteStatus = 'idle';
    emit({ type: 'runtime-stopped', message: 'reset' });
  });

  afterEach(() => {
    asPlatform(realPlatform);
  });

  it('hides it on a Mac instead of destroying it, so the dock reopens the same page', () => {
    asPlatform('darwin');
    mainWindowStub?.hide.mockClear();

    const event = closeMainWindow();

    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(mainWindowStub?.hide).toHaveBeenCalledTimes(1);
  });

  it('shows the same window again when the dock icon is clicked', () => {
    mainWindowStub?.show.mockClear();

    appHandlers.get('activate')?.();

    expect(mainWindowStub?.show).toHaveBeenCalled();
    expect(createdWindows).toHaveLength(1);
  });

  it('lets it close on Windows and Linux', () => {
    asPlatform('win32');
    expect(closeMainWindow().preventDefault).not.toHaveBeenCalled();
    asPlatform('linux');
    expect(closeMainWindow().preventDefault).not.toHaveBeenCalled();
  });

  it('lets it close for the restart that installs an update', async () => {
    vi.useFakeTimers();
    try {
      downloadedVersion = '1.3.0';
      const restart = ipcHandlers.get(ELECTRON_IPC_CHANNELS.restartToUpdate);
      const frame = { url: 'https://agiworkforce.com/chat' };
      await restart?.({ senderFrame: frame, sender: { mainFrame: frame } });
      asPlatform('darwin');

      expect(closeMainWindow().preventDefault).not.toHaveBeenCalled();
    } finally {
      downloadedVersion = null;
      vi.advanceTimersByTime(61_000);
      vi.useRealTimers();
    }
  });

  it('keeps hiding it after a restart that was never carried out', () => {
    asPlatform('darwin');

    expect(closeMainWindow().preventDefault).toHaveBeenCalledTimes(1);
  });

  it('keeps it when a quit is held for running work and the person cancels', async () => {
    shellRuns = 1;
    showMessageBox.mockReset();
    showMessageBox.mockResolvedValueOnce({ response: 0, checkboxChecked: false });
    try {
      beforeQuit();
      await settle();
      asPlatform('darwin');

      expect(closeMainWindow().preventDefault).toHaveBeenCalledTimes(1);
    } finally {
      shellRuns = 0;
    }
  });

  it('lets it close for Cmd+Q, which is what the quit then closes', () => {
    asPlatform('darwin');
    beforeQuit();

    expect(closeMainWindow().preventDefault).not.toHaveBeenCalled();
  });
});

describe('what the app sets up when it starts', () => {
  it('names the product, its version and the company in the About panel', () => {
    expect(startupAboutCalls).toEqual([
      [
        expect.objectContaining({
          applicationName: PRODUCT_NAMES.desktop,
          applicationVersion: '1.2.0',
        }),
      ],
    ]);
  });

  it('offers no move to Applications for a copy that is already there', () => {
    expect(startupMessageBoxCalls).toEqual([]);
    expect(startupMoveCalls).toEqual([]);
  });
});

describe('the screen drawn when the app cannot be reached', () => {
  const failLoad = (errorCode: number, url: string): void => {
    for (const listener of windowHandlers.get('did-fail-load') ?? []) {
      listener({}, errorCode, '', url, true);
    }
  };
  const pageCommitted = (url: string, status = 200): void => {
    windowHandlers.get('did-navigate')?.[0]?.({}, url, status);
  };
  const loadedScreens = () => loadedUrls.filter((url) => url.startsWith('data:'));

  it('goes back to the page by itself once the app answers again', async () => {
    vi.useFakeTimers();
    try {
      loadedUrls.length = 0;
      failLoad(-106, 'https://agiworkforce.com/chat/abc');
      expect(loadedScreens()).toHaveLength(1);
      expect(decodeURIComponent(loadedScreens()[0] ?? '')).toContain("You're offline");

      await vi.advanceTimersByTimeAsync(5_000);

      expect(loadedUrls.at(-1)).toBe('https://agiworkforce.com/chat/abc');
    } finally {
      pageCommitted('https://agiworkforce.com/chat/abc');
      vi.useRealTimers();
    }
  });

  it('keeps the conversation and backs off while its server returns 503', async () => {
    vi.useFakeTimers();
    const conversation = 'https://agiworkforce.com/chat/temporarily-unavailable?tab=files';
    try {
      loadedUrls.length = 0;
      pageCommitted(conversation, 503);
      expect(loadedScreens()).toHaveLength(1);
      const screen = decodeURIComponent(loadedScreens()[0] ?? '');
      expect(screen).toContain('Reference: http-503');
      expect(screen).toContain(`data-retry-url="${conversation}"`);
      expect(loadedUrls).not.toContain('https://agiworkforce.com/chat');

      await vi.advanceTimersByTimeAsync(5_000);
      expect(loadedUrls.at(-1)).toBe(conversation);

      pageCommitted(conversation, 503);
      await vi.advanceTimersByTimeAsync(9_999);
      expect(loadedScreens()).toHaveLength(2);
      expect(loadedUrls.filter((url) => url === conversation)).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(loadedUrls.filter((url) => url === conversation)).toHaveLength(2);

      pageCommitted(conversation);
      const count = loadedUrls.length;
      await vi.advanceTimersByTimeAsync(60_000);
      expect(loadedUrls).toHaveLength(count);
    } finally {
      pageCommitted(conversation);
      vi.useRealTimers();
    }
  });

  it('stops retrying once the page has loaded', async () => {
    vi.useFakeTimers();
    try {
      failLoad(-106, 'https://agiworkforce.com/chat');
      pageCommitted('https://agiworkforce.com/chat');
      loadedUrls.length = 0;

      await vi.advanceTimersByTimeAsync(10 * 60_000);

      expect(loadedUrls).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not touch the window while the app still does not answer', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.mocked(electron.net.fetch);
    fetchMock.mockRejectedValue(new Error('offline'));
    try {
      loadedUrls.length = 0;
      failLoad(-106, 'https://agiworkforce.com/chat');
      const drawn = loadedUrls.length;

      await vi.advanceTimersByTimeAsync(5_000 + 10_000);

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(loadedUrls).toHaveLength(drawn);
    } finally {
      fetchMock.mockReset();
      fetchMock.mockResolvedValue({ status: 200 } as Response);
      pageCommitted('https://agiworkforce.com/chat');
      vi.useRealTimers();
    }
  });
});

describe('quitting with work in flight', () => {
  beforeEach(() => {
    showMessageBox.mockReset();
    quit.mockClear();
    cancelAllShellRuns.mockClear();
    killAllDeveloperRuntimes.mockClear();
    stopRemoteControl.mockClear();
    shellRuns = 0;
    remoteStatus = 'idle';
    emit({ type: 'runtime-stopped', message: 'reset' });
  });

  it('quits without asking when nothing is running', () => {
    const event = beforeQuit();

    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(showMessageBox).not.toHaveBeenCalled();
  });

  it('asks, naming the work, and Cancel keeps everything running', async () => {
    shellRuns = 1;
    remoteStatus = 'connected';
    emit({ type: 'turn-started', threadId: 'thread-1', turnId: 'turn-1' });
    showMessageBox.mockResolvedValueOnce({ response: 0, checkboxChecked: false });

    const event = beforeQuit();
    await settle();

    expect(event.preventDefault).toHaveBeenCalled();
    const options = showMessageBox.mock.calls[0]?.at(-1) as { detail: string; defaultId: number };
    expect(options.detail).toContain('1 coding agent turn');
    expect(options.detail).toContain('1 local command');
    expect(options.detail).toContain('Remote Control with Pixel');
    expect(options.defaultId).toBe(0);
    expect(quit).not.toHaveBeenCalled();
    expect(cancelAllShellRuns).not.toHaveBeenCalled();
    expect(killAllDeveloperRuntimes).not.toHaveBeenCalled();
    expect(stopRemoteControl).not.toHaveBeenCalled();
  });

  it('asks before a quit that would end a computer use run, and Cancel leaves it running', async () => {
    screenRunning = true;
    holdScreenWhileAsking.mockClear();
    try {
      showMessageBox.mockResolvedValueOnce({ response: 0, checkboxChecked: false });
      const event = beforeQuit();
      await settle();

      expect(event.preventDefault).toHaveBeenCalled();
      const options = showMessageBox.mock.calls[0]?.at(-1) as { detail: string };
      expect(options.detail).toContain('Computer use is controlling your screen');
      expect(holdScreenWhileAsking).toHaveBeenCalledTimes(1);
      expect(quit).not.toHaveBeenCalled();
      expect(takeOverComputerUse).not.toHaveBeenCalled();
    } finally {
      screenRunning = false;
    }
  });

  it('asks before a quit that would cut a chat off from this computer, and not for any other', async () => {
    report(windowPage(), ['chat-1']);
    expect(beforeQuit().preventDefault).not.toHaveBeenCalled();

    report(windowPage(), ['chat-1'], ['chat-1']);
    showMessageBox.mockResolvedValueOnce({ response: 0, checkboxChecked: false });
    expect(beforeQuit().preventDefault).toHaveBeenCalled();
    await settle();
    report(windowPage(), []);
    const { detail } = showMessageBox.mock.calls[0]?.at(-1) as { detail: string };
    expect(detail).toContain('1 chat or task using this computer');
  });

  it('quits without asking while computer use is allowed but idle', () => {
    computerUseGrant = 'granted';
    try {
      expect(beforeQuit().preventDefault).not.toHaveBeenCalled();
      expect(showMessageBox).not.toHaveBeenCalled();
    } finally {
      computerUseGrant = 'prompt';
    }
  });

  it('quits once the user confirms', async () => {
    shellRuns = 2;
    showMessageBox.mockResolvedValueOnce({ response: 1, checkboxChecked: false });

    beforeQuit();
    await settle();

    expect(quit).toHaveBeenCalledTimes(1);
    expect(beforeQuit().preventDefault).not.toHaveBeenCalled();
  });
});

describe('leaving a page with unsaved changes', () => {
  beforeEach(() => {
    showMessageBox.mockReset();
    vi.mocked(electron.dialog.showMessageBoxSync).mockClear();
    quit.mockClear();
    shellRuns = 0;
    remoteStatus = 'idle';
    pageUrl = 'https://agiworkforce.com/chat';
    emit({ type: 'runtime-stopped', message: 'reset' });
  });

  afterEach(() => {
    shellRuns = 0;
    downloadedVersion = null;
    pageUrl = 'https://agiworkforce.com/chat';
  });

  it('asks in front of the page and stays unless the person chooses to leave', () => {
    createdWindows[0]?.show.mockClear();

    expect(leaveUnsavedPage('stay').preventDefault).not.toHaveBeenCalled();

    expect(vi.mocked(electron.dialog.showMessageBoxSync).mock.calls).toEqual([
      [
        createdWindows[0],
        {
          type: 'question',
          title: 'Unsaved changes',
          message: 'Discard unsaved changes?',
          detail: 'Your changes have not been saved. If you leave now, they will be lost.',
          buttons: ['Keep editing', 'Discard'],
          defaultId: 0,
          cancelId: 0,
          noLink: true,
        },
      ],
    ]);
    expect(createdWindows[0]?.show).toHaveBeenCalledTimes(1);
    expect(leaveUnsavedPage('leave').preventDefault).toHaveBeenCalledTimes(1);
  });

  it('asks for every window before it stops AGI Code, so one refusal keeps everything', async () => {
    const dialogSync = vi.mocked(electron.dialog.showMessageBoxSync);
    menuActions().newWindow();
    const second = createdWindows.at(-1) as unknown as {
      id: number;
      isDestroyed: () => boolean;
    };
    agiCode.stop.mockClear();
    agiCode.running = true;
    unsavedWindows.add(second.id);
    try {
      dialogSync.mockReturnValueOnce(0);
      expect(beforeQuit().preventDefault).toHaveBeenCalledTimes(1);
      await settle();
      expect(dialogSync).toHaveBeenCalledTimes(1);
      expect(showMessageBox).not.toHaveBeenCalled();
      expect(agiCode.stop).not.toHaveBeenCalled();
      expect(quit).not.toHaveBeenCalled();

      dialogSync.mockReturnValueOnce(1);
      beforeQuit();
      await settle();
      expect(agiCode.stop).toHaveBeenCalledTimes(1);
      expect(quit).toHaveBeenCalledTimes(1);
    } finally {
      leaveUnsavedPage('stay');
      agiCode.running = false;
      unsavedWindows.clear();
      second.isDestroyed = () => true;
    }
  });

  it('asks about running work again at the next quit after Stay', async () => {
    shellRuns = 1;
    showMessageBox.mockResolvedValue({ response: 1, checkboxChecked: false });
    beforeQuit();
    await settle();
    expect(quit).toHaveBeenCalledTimes(1);
    expect(beforeQuit().preventDefault).not.toHaveBeenCalled();

    leaveUnsavedPage('stay');

    expect(beforeQuit().preventDefault).toHaveBeenCalledTimes(1);
    await settle();
    expect(showMessageBox).toHaveBeenCalledTimes(2);

    leaveUnsavedPage('leave');
    expect(beforeQuit().preventDefault).not.toHaveBeenCalled();
    leaveUnsavedPage('stay');
  });

  it('asks about running work again after Stay stopped the restart into an update', async () => {
    const restart = ipcHandlers.get(ELECTRON_IPC_CHANNELS.restartToUpdate);
    const frame = { url: 'https://agiworkforce.com/chat' };
    downloadedVersion = '1.3.0';
    await restart?.({ senderFrame: frame, sender: { mainFrame: frame } });

    leaveUnsavedPage('stay');

    shellRuns = 1;
    showMessageBox.mockResolvedValueOnce({ response: 0, checkboxChecked: false });
    expect(beforeQuit().preventDefault).toHaveBeenCalledTimes(1);
    await settle();
  });

  it('hides the window on a Mac again after Stay', () => {
    const realPlatform = process.platform;
    Object.defineProperty(process, 'platform', { value: 'darwin', configurable: true });
    try {
      beforeQuit();
      leaveUnsavedPage('stay');

      const event = { preventDefault: vi.fn() };
      for (const listener of windowOwnHandlers.get('close') ?? []) listener(event);
      expect(event.preventDefault).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(process, 'platform', { value: realPlatform, configurable: true });
    }
  });

  it('opens the same page again after Stay refused it once', () => {
    const open = trayHandlers?.['onOpenSession'] as (rootId: string, threadId: string) => void;
    loadedUrls.length = 0;
    open('root-1', 'thread-unsaved');
    expect(loadedUrls).toHaveLength(1);

    leaveUnsavedPage('stay');
    open('root-1', 'thread-unsaved');

    expect(loadedUrls).toHaveLength(2);
    expect(loadedUrls[1]).toBe(loadedUrls[0]);
    leaveUnsavedPage('stay');
  });
});

describe('closing the last window', () => {
  const realPlatform = process.platform;
  const runAs = (platform: NodeJS.Platform, body: () => void): void => {
    Object.defineProperty(process, 'platform', { value: platform, configurable: true });
    try {
      body();
    } finally {
      Object.defineProperty(process, 'platform', { value: realPlatform, configurable: true });
    }
  };

  beforeEach(() => {
    quit.mockClear();
  });

  it('keeps the app running on Windows and Linux while a tray icon exists', () => {
    trayShown = true;
    runAs('linux', () => appHandlers.get('window-all-closed')?.());
    runAs('win32', () => appHandlers.get('window-all-closed')?.());

    expect(quit).not.toHaveBeenCalled();
  });

  it('quits as before when the preference is on but no tray icon was made', () => {
    trayShown = false;
    preferences = { showInMenuBar: true };
    runAs('linux', () => appHandlers.get('window-all-closed')?.());

    expect(quit).toHaveBeenCalledTimes(1);
    trayShown = true;
  });

  it('never quits on macOS', () => {
    trayShown = false;
    runAs('darwin', () => appHandlers.get('window-all-closed')?.());

    expect(quit).not.toHaveBeenCalled();
    trayShown = true;
  });
});

describe('shortcuts another app held', () => {
  const monitored = (event: string): Listener | undefined =>
    startupPowerCalls.find(([name]) => name === event)?.[1];

  it.each([
    ['the computer wakes', () => monitored('resume')],
    ['the screen is unlocked', () => monitored('unlock-screen')],
    ['a window of the app is focused', () => appHandlers.get('browser-window-focus')],
  ])('are asked for again when %s, and the tray follows only a change', (_moment, listener) => {
    retryTakenShortcuts.mockClear();
    refreshTrayMenu.mockClear();
    aShortcutCameBack = false;
    const run = listener();
    expect(run).toBeDefined();

    run?.();
    expect(retryTakenShortcuts).toHaveBeenCalledTimes(1);
    expect(refreshTrayMenu).not.toHaveBeenCalled();

    aShortcutCameBack = true;
    run?.();
    expect(refreshTrayMenu).toHaveBeenCalledTimes(1);
    aShortcutCameBack = false;
  });
});

describe('the shortcut that dictates a new chat', () => {
  it('starts in the main window on a new chat', async () => {
    shortcutHandlers?.['onVoiceNewChat']?.();

    expect(dictateNewChat).toHaveBeenCalledTimes(1);
    const [, openNewChat] = dictateNewChat.mock.calls[0] ?? [];
    loadedUrls.length = 0;
    pageUrl = 'https://agiworkforce.com/chat/held-1';
    try {
      expect(await openNewChat?.()).toBe(createdWindows[0]);
    } finally {
      pageUrl = 'https://agiworkforce.com/chat';
    }
    expect(createdWindows[0]?.show).toHaveBeenCalled();
  });

  it('keeps an untouched new chat as it is, unless Settings lies over it', async () => {
    shortcutHandlers?.['onVoiceNewChat']?.();
    const openNewChat = dictateNewChat.mock.calls.at(-1)?.[1];
    const page = createdWindows[0] as unknown as {
      webContents: { executeJavaScript: ReturnType<typeof vi.fn> };
    };
    const before = loading;
    loading = false;
    try {
      await openNewChat?.();
      loadedUrls.length = 0;
      await openNewChat?.();
      expect(loadedUrls).toEqual([]);

      page.webContents.executeJavaScript.mockResolvedValueOnce(true);
      await openNewChat?.();
      expect(loadedUrls).toEqual(['https://agiworkforce.com/chat']);
    } finally {
      loading = before;
    }
  });
});

describe('stopping agents', () => {
  beforeEach(() => {
    showMessageBox.mockReset();
    interruptDeveloperTurn.mockClear();
    takeOverComputerUse.mockClear();
    takenOver = false;
    emit({ type: 'runtime-stopped', message: 'reset' });
  });

  it('the global shortcut takes the screen back and interrupts every running turn', () => {
    emit({ type: 'turn-started', threadId: 'thread-1', turnId: 'turn-1' });
    emit({ type: 'turn-started', threadId: 'thread-2', turnId: 'turn-2' });

    shortcutHandlers?.['onStop']?.();

    expect(takeOverComputerUse).toHaveBeenCalledTimes(1);
    expect(interruptDeveloperTurn).toHaveBeenCalledWith('root-1', 'thread-1', 'turn-1');
    expect(interruptDeveloperTurn).toHaveBeenCalledWith('root-1', 'thread-2', 'turn-2');
    expect(showMessageBox).not.toHaveBeenCalled();
  });

  it('the tray stop-all asks first, and Cancel stops nothing', async () => {
    emit({ type: 'turn-started', threadId: 'thread-1', turnId: 'turn-1' });
    showMessageBox.mockResolvedValueOnce({ response: 0, checkboxChecked: false });

    (trayHandlers?.['onStopAll'] as () => void)();
    await settle();

    expect(showMessageBox).toHaveBeenCalledTimes(1);
    expect(interruptDeveloperTurn).not.toHaveBeenCalled();
    expect(takeOverComputerUse).not.toHaveBeenCalled();

    showMessageBox.mockResolvedValueOnce({ response: 1, checkboxChecked: false });
    (trayHandlers?.['onStopAll'] as () => void)();
    await settle();
    expect(interruptDeveloperTurn).toHaveBeenCalledWith('root-1', 'thread-1', 'turn-1');
  });
});

describe('a question about the run while computer use works', () => {
  beforeEach(() => {
    showMessageBox.mockReset();
    holdScreenWhileAsking.mockReset();
    takeOverComputerUse.mockClear();
    screenRunning = true;
    takenOver = false;
    emit({ type: 'runtime-stopped', message: 'reset' });
  });
  afterEach(() => {
    holdScreenWhileAsking.mockImplementation((_window, ask) => ask());
    screenRunning = false;
  });

  it('takes the screen on a yes before a waiting step is let go', async () => {
    const takenWhenAnswered: boolean[] = [];
    holdScreenWhileAsking.mockImplementation(async (_window, ask) => {
      const answer = await ask();
      takenWhenAnswered.push(takenOver);
      return answer;
    });
    showMessageBox.mockResolvedValueOnce({ response: 0, checkboxChecked: false });
    (trayHandlers?.['onStopAll'] as () => void)();
    await settle();
    expect(takeOverComputerUse).not.toHaveBeenCalled();

    showMessageBox.mockResolvedValueOnce({ response: 1, checkboxChecked: false });
    (trayHandlers?.['onStopAll'] as () => void)();
    await settle();
    expect(takenWhenAnswered).toEqual([false, true]);
  });

  it('asks from the menu bar in a window that is brought to the front first', async () => {
    const session = await vi.importActual<ComputerUseSessionModule>(
      '../runtime/computerUseSession',
    );
    holdScreenWhileAsking.mockImplementation(session.holdScreenWhileAsking);
    const main = createdWindows[0]!;
    main.show.mockClear();
    const forward = vi.mocked(electron.app.focus);
    forward.mockClear();
    showMessageBox.mockResolvedValueOnce({ response: 0, checkboxChecked: false });
    (trayHandlers?.['onStopAll'] as () => void)();
    await vi.waitFor(() => expect(showMessageBox).toHaveBeenCalledTimes(1));
    expect(showMessageBox.mock.calls[0]?.[0]).toBe(main);
    const [shown] = main.show.mock.invocationCallOrder;
    const [raised] = forward.mock.invocationCallOrder;
    const [asked] = showMessageBox.mock.invocationCallOrder;
    expect(shown).toBeLessThan(asked!);
    expect(raised).toBeLessThan(asked!);
  });

  it('holds the screen over both questions of Clear Cache and Restart', async () => {
    holdScreenWhileAsking.mockImplementation((_window, ask) => ask());
    appHandlers.get('browser-window-focus')?.();
    const cleared = vi.mocked(electron.session.fromPartition('').clearCache);
    showMessageBox
      .mockResolvedValueOnce({ response: 1, checkboxChecked: false })
      .mockImplementationOnce(async () => {
        expect(holdScreenWhileAsking.mock.settledResults[0]?.type).toBe('incomplete');
        return { response: 0, checkboxChecked: false };
      });
    vi.mocked(installAppMenu).mock.calls.at(-1)?.[0].clearCacheAndRestart();
    await settle();
    expect(showMessageBox).toHaveBeenCalledTimes(2);
    expect(takeOverComputerUse).not.toHaveBeenCalled();
    expect(cleared).not.toHaveBeenCalled();
  });
});

describe('the screen after a yes that closes the app', () => {
  const clearCache = vi.mocked(electron.session.fromPartition('').clearCache);
  const restart = async (): Promise<void> => {
    appHandlers.get('browser-window-focus')?.();
    vi.mocked(installAppMenu).mock.calls.at(-1)?.[0].clearCacheAndRestart();
    await vi.waitFor(() => expect(clearCache).toHaveBeenCalled());
    await vi.advanceTimersByTimeAsync(0);
  };
  beforeEach(() => {
    vi.useFakeTimers();
    showMessageBox.mockReset();
    showMessageBox.mockResolvedValue({ response: 1, checkboxChecked: false });
    clearCache.mockClear();
    quit.mockClear();
    screenClosed = false;
    emit({ type: 'runtime-stopped', message: 'reset' });
  });
  afterEach(() => {
    vi.advanceTimersByTime(61_000);
    vi.useRealTimers();
    showMessageBox.mockReset();
  });

  it('is closed to agents until the app is gone, or for a minute when it stays', async () => {
    clearCache.mockImplementationOnce(async () => expect(screenClosed).toBe(true));
    await restart();
    expect(quit).toHaveBeenCalled();
    expect(screenClosed).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(screenClosed).toBe(false);
  });

  it('is open again when the restart is given up', async () => {
    vi.spyOn(console, 'warn').mockImplementationOnce(() => undefined);
    clearCache.mockRejectedValueOnce(new Error('the cache is busy'));
    await restart();
    expect(quit).not.toHaveBeenCalled();
    expect(screenClosed).toBe(false);
  });

  it('is closed by the yes of a quit too', async () => {
    shellRuns = 1;
    try {
      beforeQuit();
      await vi.waitFor(() => expect(quit).toHaveBeenCalled());
      expect(screenClosed).toBe(true);
    } finally {
      shellRuns = 0;
    }
  });
});

describe('stopping the chats and tasks of the windows', () => {
  const notified = (): { title: string; body: string } =>
    vi.mocked(electron.Notification).mock.calls.at(-1)?.[0] as { title: string; body: string };
  const stopSent = (): number =>
    sent.filter(
      ([channel, command]) =>
        channel === ELECTRON_IPC_CHANNELS.hostCommand && command === 'stop-running-turns',
    ).length;

  beforeEach(() => {
    emit({ type: 'runtime-stopped', message: 'reset' });
    vi.mocked(electron.Notification).mockClear();
    showMessageBox.mockReset();
    takeOverComputerUse.mockImplementation(() => undefined);
    pageUrl = 'https://agiworkforce.com/chat';
    sent.length = 0;
  });
  afterEach(() => {
    takeOverComputerUse.mockImplementation(() => {
      takenOver = true;
    });
    report(windowPage(), []);
  });

  it('sends the page its own Stop, and says how many ended once the page does', async () => {
    report(windowPage(), ['chat-1', 'chat-2']);
    shortcutHandlers?.['onStop']?.();
    expect(stopSent()).toBeGreaterThan(0);
    expect(electron.Notification).not.toHaveBeenCalled();

    report(windowPage(), []);
    await vi.waitFor(() => expect(electron.Notification).toHaveBeenCalled());
    expect(notified()).toMatchObject({ title: 'Stopped', body: 'Stopped 2 chats and tasks.' });
  });

  it('says that nothing was running when every page said so', async () => {
    report(windowPage(), []);
    shortcutHandlers?.['onStop']?.();
    await vi.waitFor(() => expect(electron.Notification).toHaveBeenCalled());
    expect(notified()).toMatchObject({
      title: 'Nothing to stop',
      body: 'No agent, chat or task was running in this app.',
    });
  });

  it('does not speak for a page that never said what it has working', async () => {
    report(windowPage(), []);
    pageHandlers.get('did-navigate')?.();

    shortcutHandlers?.['onStop']?.();
    await vi.waitFor(() => expect(electron.Notification).toHaveBeenCalled());
    expect(notified().title).toBe('Check your chats');
  });
});

describe('tray activity and the dock badge', () => {
  it('lists running sessions and pending approvals and counts approvals on the badge', () => {
    emit({ type: 'runtime-stopped', message: 'reset' });
    takenOver = false;
    refreshTrayMenu.mockClear();
    emit({ type: 'turn-started', threadId: 'thread-1', turnId: 'turn-1' });
    emit({
      type: 'approval-requested',
      threadId: 'thread-1',
      turnId: 'turn-1',
      requestId: 'req-1',
      kind: 'command',
      summary: 'Run pnpm test',
      detail: '',
      command: 'pnpm test',
      riskLevel: 'low',
      reversible: true,
    });

    const activity = (trayHandlers?.['activity'] as () => unknown)();
    expect(activity).toEqual({
      runningTurns: [{ rootId: 'root-1', threadId: 'thread-1', label: 'Coding in agiworkforce' }],
      pendingApprovals: [
        { rootId: 'root-1', threadId: 'thread-1', label: 'Run pnpm test (agiworkforce)' },
      ],
      agiCodeTurns: 0,
      hostedTurns: 0,
      screenTakenOver: false,
      computerUseGranted: false,
    });
    expect(refreshTrayMenu).toHaveBeenCalled();
    expect(electron.app.setBadgeCount).toHaveBeenLastCalledWith(1);

    emit({
      type: 'approval-answered',
      threadId: 'thread-1',
      turnId: 'turn-1',
      requestId: 'req-1',
      decision: 'approve_once',
      approved: true,
    });
    expect(electron.app.setBadgeCount).toHaveBeenLastCalledWith(0);
  });
});

describe('revoking computer use from the tray', () => {
  const runtimeCall = (command: string) => {
    const handler = ipcHandlers.get(DESKTOP_RUNTIME_CHANNEL);
    if (!handler) throw new Error('the runtime channel was never registered');
    const frame = { url: 'https://agiworkforce.com/chat' };
    return handler({ senderFrame: frame, sender: { mainFrame: frame } }, command, {});
  };

  beforeEach(() => {
    showMessageBox.mockReset();
    dispatchRuntime.mockClear();
    refreshTrayMenu.mockClear();
    computerUseGrant = 'prompt';
  });

  it('offers the item only while a grant is live, and rebuilds the tray when one is given', async () => {
    expect((trayHandlers?.['activity'] as () => { computerUseGranted: boolean })()).toMatchObject({
      computerUseGranted: false,
    });

    await runtimeCall('computer_screenshot');

    expect(refreshTrayMenu).toHaveBeenCalledTimes(1);
    expect((trayHandlers?.['activity'] as () => { computerUseGranted: boolean })()).toMatchObject({
      computerUseGranted: true,
    });

    await runtimeCall('computer_screenshot');
    expect(refreshTrayMenu).toHaveBeenCalledTimes(1);
  });

  it('asks first, naming that the agent loses the screen, and Cancel revokes nothing', async () => {
    computerUseGrant = 'granted';
    showMessageBox.mockResolvedValueOnce({ response: 0, checkboxChecked: false });

    (trayHandlers?.['onRevokeComputerUse'] as () => void)();
    await settle();

    const options = showMessageBox.mock.calls[0]?.at(-1) as { message: string; defaultId: number };
    expect(options.message).toContain('lose control of this screen until you allow it again');
    expect(options.defaultId).toBe(0);
    expect(dispatchRuntime).not.toHaveBeenCalled();
    expect(computerUseGrant).toBe('granted');
  });

  it('sends the same computer_stop the page sends once confirmed', async () => {
    computerUseGrant = 'granted';
    showMessageBox.mockResolvedValueOnce({ response: 1, checkboxChecked: false });

    (trayHandlers?.['onRevokeComputerUse'] as () => void)();
    await settle();

    expect(dispatchRuntime).toHaveBeenCalledWith(expect.anything(), 'computer_stop');
    expect(computerUseGrant).toBe('prompt');
  });
});

describe('opening a local session', () => {
  it('loads the code page on that session, and only raises a window already on it', async () => {
    const { CLOUD_APP_ORIGIN } = await import('../config');
    const open = trayHandlers?.['onOpenSession'] as (rootId: string, threadId: string) => void;
    loadedUrls.length = 0;

    open('root-1', 'thread-9');
    expect(loadedUrls).toEqual([`${CLOUD_APP_ORIGIN}${localSessionPath('root-1', 'thread-9')}`]);
    expect(loadedUrls[0]).toContain('/code?local=root-1&thread=thread-9');

    open('root-1', 'thread-9');
    expect(loadedUrls).toHaveLength(1);
  });
});

describe('keeping the computer awake while an agent works', () => {
  it('holds off system sleep for a running turn and lets go when it finishes', () => {
    const blocker = vi.mocked(electron.powerSaveBlocker);
    blocker.isStarted.mockReturnValue(true);
    emit({ type: 'runtime-stopped', message: 'reset' });
    blocker.start.mockClear();
    blocker.stop.mockClear();
    try {
      emit({ type: 'turn-started', threadId: 'thread-keep', turnId: 'turn-keep' });
      expect(blocker.start).toHaveBeenCalledWith('prevent-app-suspension');

      emit({
        type: 'turn-finished',
        threadId: 'thread-keep',
        turnId: 'turn-keep',
        outcome: 'completed',
        response: 'Done.',
      } as DeveloperSessionEvent);
      expect(blocker.stop).toHaveBeenCalledOnce();
    } finally {
      blocker.isStarted.mockReturnValue(false);
    }
  });
});

describe('the menu bar icon and sleep while only AGI Code works', () => {
  it('keeps the icon and the computer awake, and Stop All says and does what it should', async () => {
    if (!agiCode.configuration) throw new Error('AGI Code was never configured');
    const { emit: report } = agiCode.configuration;
    const window = {
      webContents: { getURL: () => 'about:blank', isDestroyed: () => false },
    } as unknown as BrowserWindow;
    const blocker = vi.mocked(electron.powerSaveBlocker);
    const activity = () =>
      (trayHandlers?.['activity'] as () => { agiCodeTurns: number | null })().agiCodeTurns;
    emit({ type: 'runtime-stopped', message: 'reset' });
    computerUseGrant = 'prompt';
    preferences = { showInMenuBar: false };
    trayShown = false;
    blocker.isStarted.mockReturnValue(true);
    blocker.start.mockClear();
    blocker.stop.mockClear();
    try {
      agiCode.running = true;
      agiCode.turns = 1;
      report(window, { visible: true, status: 'ready', failure: null });
      await vi.waitFor(() => expect(trayShown).toBe(true));
      expect(activity()).toBe(1);
      expect(blocker.start).toHaveBeenCalledWith('prevent-app-suspension');

      agiCode.halt.mockImplementationOnce(async () => {
        agiCode.running = false;
        agiCode.turns = 0;
      });
      showMessageBox.mockResolvedValueOnce({ response: 1, checkboxChecked: false });
      (trayHandlers?.['onStopAll'] as () => void)();
      await vi.waitFor(() => expect(trayShown).toBe(false));

      const question = showMessageBox.mock.calls.at(-1)?.at(-1) as { detail: string };
      expect(question.detail).toContain('AGI Code itself stops too');
      expect(agiCode.halt).toHaveBeenCalledOnce();
      expect(blocker.stop).toHaveBeenCalledOnce();
    } finally {
      agiCode.running = false;
      agiCode.turns = 0;
      preferences = { showInMenuBar: true };
      blocker.isStarted.mockReturnValue(false);
    }
  });
});

describe('the menu bar icon while only a chat works', () => {
  it('comes back when the person turned it off, for as long as there is a chat to stop', () => {
    emit({ type: 'runtime-stopped', message: 'reset' });
    computerUseGrant = 'prompt';
    preferences = { showInMenuBar: false };
    trayShown = false;
    pageUrl = 'https://agiworkforce.com/chat';
    try {
      report(windowPage(), ['chat-1']);
      expect(trayShown).toBe(true);
      report(windowPage(), []);
      expect(trayShown).toBe(false);
    } finally {
      preferences = { showInMenuBar: true };
    }
  });
});

describe('notifications the page asks for', () => {
  const caller = { senderFrame: { url: 'https://agiworkforce.com/chat' } } as {
    senderFrame: { url: string };
    sender?: unknown;
  };
  caller.sender = { mainFrame: caller.senderFrame };

  function windowThat(focused: boolean, visible = true) {
    return { isDestroyed: () => false, isVisible: () => visible, isFocused: () => focused };
  }

  async function ask(window: ReturnType<typeof windowThat> | null): Promise<number> {
    const notify = ipcHandlers.get(ELECTRON_IPC_CHANNELS.notify);
    if (!notify) throw new Error('the notify channel was never registered');
    const created = vi.mocked(electron.Notification);
    created.mockClear();
    vi.mocked(electron.BrowserWindow.fromWebContents).mockReturnValueOnce(
      window as unknown as null,
    );
    await notify(caller, { title: 'Reply ready', body: 'The sea is wide.' });
    return created.mock.calls.length;
  }

  it('shows one when the window that asked is behind another app, hidden or minimized', async () => {
    expect(await ask(windowThat(false))).toBe(1);
    expect(await ask(windowThat(false, false))).toBe(1);
    expect(await ask(null)).toBe(1);
  });

  it('stays quiet while the user is looking at the window that asked', async () => {
    expect(await ask(windowThat(true))).toBe(0);
  });
});

function trustedCaller() {
  const frame = { url: 'https://agiworkforce.com/chat' };
  return { senderFrame: frame, sender: { mainFrame: frame } };
}

describe('the update buttons', () => {
  it('reports the staged version independently of newer release metadata', async () => {
    const check = ipcHandlers.get(ELECTRON_IPC_CHANNELS.checkUpdate);
    if (!check) throw new Error('the update channel was never registered');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          version: '1.4.0',
          platforms: { mac: true },
          architectures: { arm64: true, x64: true },
        }),
      ),
    );
    downloadedVersion = '1.3.0';
    try {
      await expect(check(trustedCaller())).resolves.toMatchObject({
        available: true,
        version: '1.3.0',
        stagedVersion: '1.3.0',
        latestVersion: '1.4.0',
        readyToInstall: true,
        downloading: false,
        nativeUpdateState: 'ready',
      });
    } finally {
      downloadedVersion = null;
      vi.unstubAllGlobals();
    }
  });

  it('says that a newer version waits for another network, and not once it is downloaded', async () => {
    const check = ipcHandlers.get(ELECTRON_IPC_CHANNELS.checkUpdate);
    if (!check) throw new Error('the update channel was never registered');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          version: '1.4.0',
          platforms: { mac: true },
          architectures: { arm64: true, x64: true },
        }),
      ),
    );
    updateWaits = true;
    try {
      await expect(check(trustedCaller())).resolves.toMatchObject({
        available: true,
        downloading: false,
        waitingForNetwork: true,
      });
      downloadedVersion = '1.4.0';
      expect(await check(trustedCaller())).not.toHaveProperty('waitingForNetwork');
    } finally {
      updateWaits = false;
      downloadedVersion = null;
      vi.unstubAllGlobals();
    }
  });

  it.each(['1.3.0', ''])('keeps staged %s restartable when metadata fails', async (version) => {
    const check = ipcHandlers.get(ELECTRON_IPC_CHANNELS.checkUpdate);
    if (!check) throw new Error('the update channel was never registered');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline');
      }),
    );
    downloadedVersion = version;
    try {
      await expect(check(trustedCaller())).resolves.toMatchObject({
        available: true,
        version,
        stagedVersion: version || null,
        readyToInstall: true,
        metadataError: expect.any(String),
        downloadUrl: expect.stringContaining('/api/download?platform=mac&app=cloud&arch='),
      });
    } finally {
      downloadedVersion = null;
      vi.unstubAllGlobals();
    }
  });

  it('answers a check that failed with the reason, not with a rejection Electron would reword', async () => {
    const check = ipcHandlers.get(ELECTRON_IPC_CHANNELS.checkUpdate);
    if (!check) throw new Error('the update channel was never registered');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('getaddrinfo ENOTFOUND');
      }),
    );
    try {
      await expect(check(trustedCaller())).resolves.toMatchObject({
        available: false,
        failure: expect.stringContaining('could not reach the update service'),
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('observes a staged update arriving while metadata is pending', async () => {
    const check = ipcHandlers.get(ELECTRON_IPC_CHANNELS.checkUpdate);
    if (!check) throw new Error('the update channel was never registered');
    let finish!: (value: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            finish = resolve;
          }),
      ),
    );
    try {
      const pending = check(trustedCaller());
      downloadedVersion = '1.3.0';
      finish(new Response(null, { status: 404 }));
      await expect(pending).resolves.toMatchObject({
        available: true,
        version: '1.3.0',
        readyToInstall: true,
      });
    } finally {
      downloadedVersion = null;
      vi.unstubAllGlobals();
    }
  });

  it('tells a page that attaches later which update is already downloaded', async () => {
    const pending = ipcHandlers.get(ELECTRON_IPC_CHANNELS.pendingUpdate);
    if (!pending) throw new Error('the pending update channel was never registered');

    await expect(pending(trustedCaller())).resolves.toBeNull();
    downloadedVersion = '1.3.0';
    try {
      await expect(pending(trustedCaller())).resolves.toEqual({ version: '1.3.0' });
      downloadedVersion = '';
      await expect(pending(trustedCaller())).resolves.toEqual({ version: '' });
    } finally {
      downloadedVersion = null;
    }
  });

  it('does not tell a page it does not trust which update is downloaded', async () => {
    const pending = ipcHandlers.get(ELECTRON_IPC_CHANNELS.pendingUpdate);
    if (!pending) throw new Error('the pending update channel was never registered');
    const frame = { url: 'https://untrusted.example/page' };
    downloadedVersion = '1.3.0';
    try {
      await expect(pending({ senderFrame: frame, sender: { mainFrame: frame } })).rejects.toThrow(
        'Untrusted bridge caller.',
      );
    } finally {
      downloadedVersion = null;
    }
  });

  it('opens the installer download while no update is downloaded, and restart says not ready', async () => {
    const download = ipcHandlers.get(ELECTRON_IPC_CHANNELS.openUpdateInstaller);
    const restart = ipcHandlers.get(ELECTRON_IPC_CHANNELS.restartToUpdate);
    if (!download || !restart) throw new Error('the update channels were never registered');
    const openExternal = vi.mocked(electron.shell.openExternal);
    openExternal.mockClear();

    await download(trustedCaller());

    expect(openExternal).toHaveBeenCalledTimes(1);
    await expect(restart(trustedCaller())).resolves.toBe('not-ready');
    expect(installDownloadedUpdate).not.toHaveBeenCalled();
  });

  it('opens only the installer even when an update is already staged', async () => {
    const download = ipcHandlers.get(ELECTRON_IPC_CHANNELS.openUpdateInstaller);
    if (!download) throw new Error('the installer channel was never registered');
    const openExternal = vi.mocked(electron.shell.openExternal);
    openExternal.mockClear();
    showMessageBox.mockReset();
    installDownloadedUpdate.mockClear();
    downloadedVersion = '1.3.0';
    shellRuns = 1;
    try {
      await download(trustedCaller());
      expect(openExternal).toHaveBeenCalledTimes(1);
      expect(showMessageBox).not.toHaveBeenCalled();
      expect(installDownloadedUpdate).not.toHaveBeenCalled();
    } finally {
      downloadedVersion = null;
      shellRuns = 0;
    }
  });

  it('restarts into a downloaded update only once work a quit would stop is agreed to', async () => {
    const restart = ipcHandlers.get(ELECTRON_IPC_CHANNELS.restartToUpdate);
    if (!restart) throw new Error('the update channels were never registered');
    const openExternal = vi.mocked(electron.shell.openExternal);
    openExternal.mockClear();
    showMessageBox.mockReset();
    installDownloadedUpdate.mockClear();
    downloadedVersion = '1.3.0';
    shellRuns = 1;
    try {
      showMessageBox.mockResolvedValueOnce({ response: 0, checkboxChecked: false });
      await expect(restart(trustedCaller())).resolves.toBe('deferred');
      expect(installDownloadedUpdate).not.toHaveBeenCalled();

      showMessageBox.mockResolvedValueOnce({ response: 1, checkboxChecked: false });
      await expect(restart(trustedCaller())).resolves.toBe('restarting');
      expect(installDownloadedUpdate).toHaveBeenCalledTimes(1);
      expect(openExternal).not.toHaveBeenCalled();
      expect(beforeQuit().preventDefault).not.toHaveBeenCalled();
    } finally {
      downloadedVersion = null;
      shellRuns = 0;
    }
  });

  it('does not restart into an update over a computer use run the person keeps', async () => {
    const restart = ipcHandlers.get(ELECTRON_IPC_CHANNELS.restartToUpdate);
    if (!restart) throw new Error('the restart channel was never registered');
    showMessageBox.mockReset();
    installDownloadedUpdate.mockClear();
    downloadedVersion = '1.3.0';
    screenRunning = true;
    try {
      showMessageBox.mockResolvedValueOnce({ response: 0, checkboxChecked: false });
      await expect(restart(trustedCaller())).resolves.toBe('deferred');
      expect(installDownloadedUpdate).not.toHaveBeenCalled();
    } finally {
      downloadedVersion = null;
      screenRunning = false;
    }
  });

  describe('while a window can still refuse to close', () => {
    const allWindows = vi.mocked(electron.BrowserWindow.getAllWindows);
    type Closable = { close: () => void; once: (event: string, tell: () => void) => void };
    let open: Closable[] = [];
    function openWindow(onClose: (closed: () => void) => void): void {
      let tell: () => void = () => undefined;
      const window: Closable = {
        once: (_event, listener) => (tell = listener),
        close: () =>
          onClose(() => {
            open = open.filter((candidate) => candidate !== window);
            tell();
          }),
      };
      open.push(window);
    }
    const restart = () => {
      const handler = ipcHandlers.get(ELECTRON_IPC_CHANNELS.restartToUpdate);
      if (!handler) throw new Error('the restart channel was never registered');
      return handler(trustedCaller()) as Promise<unknown>;
    };
    beforeEach(() => {
      open = [];
      allWindows.mockImplementation(() => open as never);
      showMessageBox.mockReset();
      installDownloadedUpdate.mockClear();
      agiCode.stop.mockClear();
      downloadedVersion = '1.3.0';
    });
    afterEach(() => {
      allWindows.mockImplementation(() => []);
      downloadedVersion = null;
    });

    it('asks Electron to install only once every window has closed', async () => {
      const closing: (() => void)[] = [];
      openWindow((closed) => closing.push(closed));
      openWindow((closed) => closing.push(closed));
      const restarting = restart();
      await vi.waitFor(() => expect(closing).toHaveLength(2));
      closing[0]!();
      await settle();
      expect(installDownloadedUpdate).not.toHaveBeenCalled();
      closing[1]!();
      await expect(restarting).resolves.toBe('restarting');
      expect(installDownloadedUpdate).toHaveBeenCalledTimes(1);
    });

    it('never asks Electron to install when a page refuses to close', async () => {
      openWindow((closed) => closed());
      openWindow(() => leaveUnsavedPage('stay'));
      await expect(restart()).resolves.toBe('deferred');
      expect(open).toHaveLength(1);
      expect(installDownloadedUpdate).not.toHaveBeenCalled();
    });

    it('stays given up when it was given up while AGI Code was closing', async () => {
      const close = vi.fn();
      openWindow(close);
      agiCode.stop.mockImplementationOnce(async () => {
        leaveUnsavedPage('stay');
      });
      await expect(restart()).resolves.toBe('deferred');
      expect(close).not.toHaveBeenCalled();
      expect(installDownloadedUpdate).not.toHaveBeenCalled();
    });
  });

  it('stays open when a quit is given up while AGI Code is closing', async () => {
    showMessageBox.mockReset();
    showMessageBox.mockResolvedValueOnce({ response: 1, checkboxChecked: false });
    quit.mockClear();
    shellRuns = 1;
    agiCode.stop.mockImplementationOnce(async () => {
      leaveUnsavedPage('stay');
    });
    try {
      expect(beforeQuit().preventDefault).toHaveBeenCalled();
      await settle();
      await settle();
      expect(quit).not.toHaveBeenCalled();
    } finally {
      shellRuns = 0;
    }
  });

  it('restores the live-work quit guard immediately when installation throws synchronously', async () => {
    const restart = ipcHandlers.get(ELECTRON_IPC_CHANNELS.restartToUpdate);
    if (!restart) throw new Error('the restart channel was never registered');
    const failure = new Error('native restart failed');
    showMessageBox.mockReset();
    installDownloadedUpdate.mockImplementationOnce(() => {
      throw failure;
    });
    downloadedVersion = '1.3.0';
    shellRuns = 1;
    try {
      showMessageBox.mockResolvedValueOnce({ response: 1, checkboxChecked: false });
      await expect(restart(trustedCaller())).rejects.toBe(failure);
      // No timer advancement: a failed restart must not authorize a later quit.
      showMessageBox.mockResolvedValueOnce({ response: 0, checkboxChecked: false });
      expect(beforeQuit().preventDefault).toHaveBeenCalledOnce();
      await settle();
    } finally {
      downloadedVersion = null;
      shellRuns = 0;
    }
  });
});

describe('menu commands with a second window open', () => {
  type Shown = {
    loadURL: ReturnType<typeof vi.fn>;
    webContents: { executeJavaScript: ReturnType<typeof vi.fn> };
  };
  let first: Shown;
  let inFront: Shown;
  let committed: Listener;

  beforeEach(() => {
    const earlier = windowHandlers.get('did-navigate')?.length ?? 0;
    menuActions().newWindow();
    committed = windowHandlers.get('did-navigate')![earlier]!;
    const windows = createdWindows as unknown as Shown[];
    first = windows[0]!;
    inFront = windows.at(-1)!;
    vi.mocked(electron.BrowserWindow.getFocusedWindow).mockReturnValue(inFront as never);
    first.loadURL.mockClear();
    inFront.loadURL.mockClear();
  });
  afterEach(() => {
    vi.mocked(electron.BrowserWindow.getFocusedWindow).mockReturnValue(null);
  });

  it('opens New Chat and Settings in the window in front, not the first one', async () => {
    menuActions().newChat();
    await settle();
    menuActions().openSettings();
    await settle();

    expect(inFront.loadURL.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual([
      '/chat',
      '/settings',
    ]);
    expect(first.loadURL).not.toHaveBeenCalled();
  });

  it('loads a new chat only once the page has saved the name being written', async () => {
    let saved!: () => void;
    inFront.webContents.executeJavaScript.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        saved = resolve;
      }),
    );
    menuActions().newChat();
    await settle();
    expect(inFront.loadURL).not.toHaveBeenCalled();

    saved();
    await settle();
    expect(inFront.loadURL.mock.calls).toEqual([['https://agiworkforce.com/chat']]);
  });

  it('opens Settings over the page in the window, and loads none for it', async () => {
    inFront.webContents.executeJavaScript.mockResolvedValueOnce(true);
    menuActions().openSettings();
    await settle();
    expect(inFront.loadURL).not.toHaveBeenCalled();
  });

  it('loads Settings where no page of the product is shown, such as the sign-in screen', async () => {
    inFront.webContents.executeJavaScript.mockClear();
    pageUrl = 'data:text/html,';
    try {
      menuActions().openSettings();
      await settle();
    } finally {
      pageUrl = 'https://agiworkforce.com/chat';
    }
    expect(inFront.webContents.executeJavaScript).not.toHaveBeenCalled();
    expect(inFront.loadURL.mock.calls).toEqual([['https://agiworkforce.com/settings']]);
  });

  it('keeps the chat that a screen would try again, and opens Settings over it', async () => {
    const chat = 'https://agiworkforce.com/chat/abc?tab=files';
    const failLoad = windowHandlers.get('did-fail-load')!.at(-1)!;
    pageUrl = 'data:text/html,';
    try {
      failLoad({}, -102, '', chat, true);
      inFront.loadURL.mockClear();
      menuActions().openSettings();
      await settle();
      expect(inFront.loadURL.mock.calls).toEqual([[`${chat}#settings/general`]]);

      failLoad({}, -102, '', `${chat}#settings/general`, true);
      const screen = decodeURIComponent(String(inFront.loadURL.mock.calls.at(-1)?.[0]));
      expect(screen).toContain(`data-retry-url="${chat}#settings/general"`);
    } finally {
      pageUrl = 'https://agiworkforce.com/chat';
      committed({}, pageUrl, 200);
    }

    inFront.loadURL.mockClear();
    menuActions().openSettings();
    await settle();
    expect(inFront.loadURL.mock.calls).toEqual([['https://agiworkforce.com/settings']]);
  });

  it('uses the main window when the command comes from outside the app', async () => {
    vi.mocked(electron.BrowserWindow.getFocusedWindow).mockReturnValue(null);
    const [first] = createdWindows as unknown as Array<{ loadURL: ReturnType<typeof vi.fn> }>;
    if (!first) throw new Error('no main window');
    first.loadURL.mockClear();

    menuActions().newChat();
    await settle();

    expect(first.loadURL.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual([
      '/chat',
    ]);
  });
});

describe('Help > Troubleshooting > Clear Cache and Restart', () => {
  function cloudSession() {
    return electron.session.fromPartition('persist:agi-cloud') as unknown as Record<
      'clearCache' | 'clearCodeCaches' | 'clearStorageData',
      ReturnType<typeof vi.fn>
    >;
  }

  it('clears nothing and keeps running when the person cancels', async () => {
    showMessageBox.mockReset();
    showMessageBox.mockResolvedValueOnce({ response: 0, checkboxChecked: false });
    vi.mocked(electron.app.relaunch).mockClear();

    menuActions().clearCacheAndRestart();
    await settle();

    expect(cloudSession().clearCache).not.toHaveBeenCalled();
    expect(electron.app.relaunch).not.toHaveBeenCalled();
    expect(quit).not.toHaveBeenCalled();
  });

  it('asks a second time when computer use is running, and clears nothing on Cancel', async () => {
    showMessageBox.mockReset();
    showMessageBox
      .mockResolvedValueOnce({ response: 1, checkboxChecked: false })
      .mockResolvedValueOnce({ response: 0, checkboxChecked: false });
    vi.mocked(electron.app.relaunch).mockClear();
    screenRunning = true;
    try {
      menuActions().clearCacheAndRestart();
      await settle();
      await settle();

      const question = showMessageBox.mock.calls[1]?.at(-1) as { detail: string };
      expect(question.detail).toContain('Computer use is controlling your screen');
      expect(cloudSession().clearCache).not.toHaveBeenCalled();
      expect(electron.app.relaunch).not.toHaveBeenCalled();
    } finally {
      screenRunning = false;
    }
  });

  it('clears only the downloaded caches, never the sign-in or stored data, then restarts', async () => {
    showMessageBox.mockReset();
    showMessageBox.mockResolvedValueOnce({ response: 1, checkboxChecked: false });
    vi.mocked(electron.app.relaunch).mockClear();
    quit.mockClear();

    menuActions().clearCacheAndRestart();
    await settle();
    await settle();

    const options = (showMessageBox.mock.calls[0] as unknown[]).at(-1) as {
      buttons: string[];
      defaultId: number;
      detail: string;
    };
    expect(options.buttons).toEqual(['Cancel', 'Clear and Restart']);
    expect(options.defaultId).toBe(0);
    expect(options.detail).toMatch(/stay signed in/);
    expect(cloudSession().clearCache).toHaveBeenCalledTimes(1);
    expect(cloudSession().clearCodeCaches).toHaveBeenCalledTimes(1);
    expect(cloudSession().clearStorageData).toHaveBeenCalledWith({
      storages: ['shadercache', 'cachestorage'],
    });
    expect(quit).toHaveBeenCalledTimes(1);
    appHandlers.get('will-quit')?.();
    expect(electron.app.relaunch).toHaveBeenCalledTimes(1);
  });

  it('does not restart when it was given up while the cache was being cleared', async () => {
    showMessageBox.mockReset();
    showMessageBox.mockResolvedValueOnce({ response: 1, checkboxChecked: false });
    vi.mocked(electron.app.relaunch).mockClear();
    quit.mockClear();
    cloudSession().clearCache.mockImplementationOnce(async () => {
      leaveUnsavedPage('stay');
    });

    menuActions().clearCacheAndRestart();
    await settle();
    await settle();
    expect(quit).not.toHaveBeenCalled();
    appHandlers.get('will-quit')?.();
    expect(electron.app.relaunch).not.toHaveBeenCalled();
  });

  it('does not start again at a later quit once the person stayed on an unsaved page', async () => {
    showMessageBox.mockReset();
    showMessageBox.mockResolvedValueOnce({ response: 1, checkboxChecked: false });
    vi.mocked(electron.app.relaunch).mockClear();
    quit.mockClear();

    menuActions().clearCacheAndRestart();
    await settle();
    await settle();
    expect(quit).toHaveBeenCalledTimes(1);

    leaveUnsavedPage('stay');
    appHandlers.get('will-quit')?.();

    expect(electron.app.relaunch).not.toHaveBeenCalled();
  });
});

describe('the window a capture goes to', () => {
  it('is the one the person was in, also after they left it for the app to capture', () => {
    const focusOf = (count: number): void => windowOwnHandlers.get('focus')?.at(count)?.();
    appHandlers.get('browser-window-focus')?.();
    const actions = vi.mocked(installAppMenu).mock.calls.at(-1)?.[0];
    const capture = trayHandlers?.['onScreenshot'] as () => void;
    const captureWindow = trayHandlers?.['onWindowShot'] as () => void;
    const first = createdWindows[0];

    const closedBefore = windowOwnHandlers.get('closed')?.length ?? 0;
    actions?.newWindow();
    const second = createdWindows.at(-1);
    expect(second).not.toBe(first);
    try {
      focusOf(-1);
      capture();
      captureWindow();
      expect(lendScreen).toHaveBeenCalledTimes(1);
      expect(vi.mocked(captureToChat).mock.calls.at(-1)?.[0]).toBe(second);
      expect(vi.mocked(captureWindowToChat).mock.calls.at(-1)?.[0]).toBe(second);

      focusOf(0);
      capture();
      expect(vi.mocked(captureToChat).mock.calls.at(-1)?.[0]).toBe(first);

      focusOf(-1);
    } finally {
      for (const close of windowOwnHandlers.get('closed')?.slice(closedBefore) ?? []) close();
    }
    capture();
    expect(vi.mocked(captureToChat).mock.calls.at(-1)?.[0]).toBe(first);
  });
});

describe('the account of the app changing while a chat uses this computer', () => {
  /** A step that goes on until the app ends it. */
  async function begin(stepId: string): Promise<{ ended: () => boolean }> {
    const { deviceStepSignal, runDeviceStep } = await import('../runtime/deviceStepRuns');
    let signal: AbortSignal | undefined;
    void runDeviceStep({ stepId, command: 'shell_run', startedBefore: false }, async () => {
      signal = deviceStepSignal();
      await new Promise<void>((resolve) => signal!.addEventListener('abort', () => resolve()));
      return { ok: true, value: null };
    });
    return { ended: () => signal!.aborted };
  }
  const report = async (signedIn: boolean, email: string | null) => {
    const { reportShellIdentity } = await import('../shellIdentity');
    reportShellIdentity({ signedIn, email });
  };

  it('ends the steps of the account that is gone, and of no other', async () => {
    await report(true, 'one@example.com');
    const first = await begin('run-1:call_1');
    await report(true, 'one@example.com');
    expect(first.ended()).toBe(false);
    await report(true, 'two@example.com');
    expect(first.ended()).toBe(true);

    const second = await begin('run-2:call_1');
    await report(false, null);
    expect(second.ended()).toBe(true);
  });

  it('ends them at a sign-out also when the account has no email to tell it by', async () => {
    await report(true, null);
    const step = await begin('run-3:call_1');
    await report(false, null);
    expect(step.ended()).toBe(true);
  });

  it('takes a report without an email for another account, because nothing tells them apart', async () => {
    await report(true, null);
    const step = await begin('run-4:call_1');
    endShellRunsOfAccount.mockClear();
    await report(true, null);
    expect(step.ended()).toBe(true);
    expect(endShellRunsOfAccount).toHaveBeenCalled();
  });

  it('ends the commands kept running for the account that is gone, and of no other', async () => {
    await report(true, 'one@example.com');
    endShellRunsOfAccount.mockClear();
    await report(true, 'one@example.com');
    expect(endShellRunsOfAccount).not.toHaveBeenCalled();
    await report(true, 'two@example.com');
    expect(endShellRunsOfAccount).toHaveBeenCalled();

    endShellRunsOfAccount.mockClear();
    await report(false, null);
    expect(endShellRunsOfAccount).toHaveBeenCalled();
  });
});

describe('what the app has under way on this computer', () => {
  it('is kept in its own folder, and a quit leaves none of it marked as running', async () => {
    const { runDeviceStep } = await import('../runtime/deviceStepRuns');
    const kept = () => readFileSync(path.join(userData, 'device-work.json'), 'utf8');
    void runDeviceStep(
      { stepId: 'run-9:call_1', command: 'shell_run', startedBefore: false },
      () => {
        expect(JSON.parse(kept())).toContainEqual(['run-9:call_1', 'working']);
        return new Promise(() => undefined);
      },
    );
    appHandlers.get('will-quit')?.();
    expect(JSON.parse(kept())).toContainEqual(['run-9:call_1', 'stopped']);
  });
});

/** Last in this file, because the app has another main window after it. */
describe('an update that is not installed once the windows have closed', () => {
  type Stub = { isDestroyed: () => boolean };
  const allWindows = vi.mocked(electron.BrowserWindow.getAllWindows);
  const restart = () => {
    const handler = ipcHandlers.get(ELECTRON_IPC_CHANNELS.restartToUpdate);
    if (!handler) throw new Error('the restart channel was never registered');
    return handler(trustedCaller()) as Promise<unknown>;
  };
  function closeAll(): void {
    for (const window of createdWindows as unknown as Stub[]) window.isDestroyed = () => true;
  }
  beforeEach(() => {
    showMessageBox.mockReset();
    installDownloadedUpdate.mockClear();
    downloadedVersion = '1.3.0';
    screenClosed = false;
  });
  afterEach(() => {
    allWindows.mockImplementation(() => []);
    downloadedVersion = null;
    vi.useRealTimers();
  });

  // llm-guardrail-allow: the updater runs on macOS only
  it.skipIf(process.platform !== 'darwin')(
    'opens the app again when Electron says later that the install failed',
    async () => {
      updaterFails();
      const before = createdWindows.length;
      installDownloadedUpdate.mockImplementationOnce(() => {
        closeAll();
        return true;
      });
      await expect(restart()).resolves.toBe('restarting');
      expect(createdWindows).toHaveLength(before);
      applyQuickWrite.mockClear();
      updaterFails();
      expect(createdWindows).toHaveLength(before + 1);
      expect(screenClosed).toBe(false);
      expect(applyQuickWrite).toHaveBeenCalledOnce();

      closeAll();
      updaterFails();
      expect(createdWindows).toHaveLength(before + 1);
    },
  );

  it('opens the app again when a window that is not a page hangs', async () => {
    vi.useFakeTimers();
    allWindows.mockImplementation(
      () => [{ once: vi.fn(), close: closeAll, isDestroyed: () => true }] as never,
    );
    const before = createdWindows.length;
    const restarting = restart();
    await vi.advanceTimersByTimeAsync(59_000);
    expect(createdWindows).toHaveLength(before);
    await vi.advanceTimersByTimeAsync(2_000);
    await expect(restarting).resolves.toBe('deferred');
    expect(createdWindows).toHaveLength(before + 1);
    expect(installDownloadedUpdate).not.toHaveBeenCalled();
  });
});
