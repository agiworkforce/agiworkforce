import { SettingRefused } from '../settingRefused';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { chmodSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_QUICK_WRITE_PREFERENCES,
  HOST_NAVIGATION_CHANNELS,
  HOST_SHORTCUT_CHOICES,
  HOST_ZOOM_CHANNELS,
  NO_HOST_SHORTCUT,
} from '@agiworkforce/local-runtime-contract';
import { ELECTRON_IPC_CHANNELS } from '../../src/lib/tauri-electron/bridgeContract';

type Handler = (event: unknown, payload: unknown) => Promise<unknown>;

const handlers = new Map<string, Handler>();
let systemOpensAtLogin = false;
let systemHoldsLoginItem: 'requires-approval' | 'not-found' | null = null;
const loginItem = vi.fn((settings: { openAtLogin: boolean }) => {
  if (systemHoldsLoginItem === null) systemOpensAtLogin = settings.openAtLogin;
});
const trayCalls: string[] = [];
let registeredAccelerators: string[] = [];
let heldByAnotherApp: string[] = [];
let storedSettings: Record<string, unknown> = {};
let diskRefusesWrites = false;

vi.mock('electron', () => {
  class BrowserWindow {
    static fromWebContents = vi.fn(() => null);
    webContents = {
      on: vi.fn(),
      once: vi.fn(),
      send: vi.fn(),
      setWindowOpenHandler: vi.fn(),
      setZoomLevel: vi.fn(),
      getZoomLevel: vi.fn(() => 0),
      session: { setPermissionRequestHandler: vi.fn() },
      userAgent: 'test',
      navigationHistory: { canGoBack: () => false, canGoForward: () => false },
    };
    constructor(public options: unknown) {}
    once = vi.fn();
    on = vi.fn();
    loadURL = vi.fn(async () => undefined);
    show = vi.fn();
    focus = vi.fn();
    isDestroyed = () => false;
    isMinimized = () => false;
    setBackgroundColor = vi.fn();
  }

  return {
    powerMonitor: { on: vi.fn(), removeListener: vi.fn() },
    systemPreferences: { isTrustedAccessibilityClient: vi.fn(() => true) },
    powerSaveBlocker: { start: vi.fn(() => 1), stop: vi.fn(), isStarted: vi.fn(() => false) },
    BrowserWindow,
    Notification: Object.assign(
      vi.fn(() => ({ on: vi.fn(), show: vi.fn() })),
      { isSupported: () => false },
    ),
    Menu: { buildFromTemplate: vi.fn(() => ({})), setApplicationMenu: vi.fn() },
    Tray: vi.fn(() => ({ setToolTip: vi.fn(), setContextMenu: vi.fn(), on: vi.fn() })),
    nativeTheme: { shouldUseDarkColors: true, on: vi.fn(), off: vi.fn() },
    app: {
      name: 'AGI Desktop',
      isPackaged: true,
      getVersion: () => '1.2.0',
      getPath: () => '/tmp/agi-cloud-test',
      requestSingleInstanceLock: () => true,
      setName: vi.fn(),
      setPath: vi.fn(),
      setAsDefaultProtocolClient: vi.fn(),
      setLoginItemSettings: loginItem,
      getLoginItemSettings: () => ({
        openAtLogin: systemOpensAtLogin,
        status: systemHoldsLoginItem ?? (systemOpensAtLogin ? 'enabled' : 'not-registered'),
      }),
      on: vi.fn(),
      whenReady: () => Promise.resolve(),
      isReady: () => true,
      quit: vi.fn(),
      exit: vi.fn(),
      setAboutPanelOptions: vi.fn(),
    },
    ipcMain: {
      handle: vi.fn((channel: string, handler: Handler) => {
        handlers.set(channel, handler);
      }),
      on: vi.fn(),
    },
    protocol: { handle: vi.fn(), registerSchemesAsPrivileged: vi.fn() },
    session: { defaultSession: {}, fromPartition: vi.fn(() => ({})) },
    shell: { openExternal: vi.fn(), openPath: vi.fn() },
    dialog: { showMessageBox: vi.fn(), showOpenDialog: vi.fn() },
    desktopCapturer: { getSources: vi.fn() },
    globalShortcut: {
      register: vi.fn((accelerator: string) => {
        if (heldByAnotherApp.includes(accelerator)) return false;
        registeredAccelerators.push(accelerator);
        return true;
      }),
      unregister: vi.fn((accelerator: string) => {
        registeredAccelerators = registeredAccelerators.filter((entry) => entry !== accelerator);
      }),
      unregisterAll: vi.fn(() => {
        registeredAccelerators = [];
      }),
    },
  };
});

vi.mock('../settingsStore', () => ({
  getSettings: () => storedSettings,
  getShortcuts: () => ({
    quickAskShortcut: storedSettings['quickAskShortcut'] ?? HOST_SHORTCUT_CHOICES.quickAsk[0],
    newChatShortcut: storedSettings['newChatShortcut'] ?? HOST_SHORTCUT_CHOICES.newChat[0],
    screenshotShortcut: storedSettings['screenshotShortcut'] ?? HOST_SHORTCUT_CHOICES.screenshot[0],
    windowShotShortcut: storedSettings['windowShotShortcut'] ?? HOST_SHORTCUT_CHOICES.windowShot[0],
    voiceShortcut: storedSettings['voiceShortcut'] ?? HOST_SHORTCUT_CHOICES.voice[0],
    voiceNewChatShortcut: storedSettings['voiceNewChatShortcut'] ?? NO_HOST_SHORTCUT,
    pasteLastShortcut: storedSettings['pasteLastShortcut'] ?? NO_HOST_SHORTCUT,
    stopShortcut: storedSettings['stopShortcut'] ?? HOST_SHORTCUT_CHOICES.stop[0],
  }),
  getPreferences: () => ({
    launchAtLogin: storedSettings['launchAtLogin'] === true,
    showInMenuBar: storedSettings['showInMenuBar'] !== false,
    zoomLevel: typeof storedSettings['zoomLevel'] === 'number' ? storedSettings['zoomLevel'] : 0,
    cliPath: typeof storedSettings['cliPath'] === 'string' ? storedSettings['cliPath'] : '',
    agentNotifications: storedSettings['agentNotifications'] ?? {
      when: 'unfocused',
      muted: [],
      sound: true,
    },
    quickWriteEnabled: storedSettings['quickWriteEnabled'] === true,
    quickWrite: storedSettings['quickWrite'] ?? DEFAULT_QUICK_WRITE_PREFERENCES,
    agiCode: storedSettings['agiCode'] === true,
    preventSleepWhileRunning: storedSettings['preventSleepWhileRunning'] !== false,
    askWhereToSave: storedSettings['askWhereToSave'] !== false,
    pauseUpdatesOnLowData: storedSettings['pauseUpdatesOnLowData'] !== false,
    downloadFolder: storedSettings['downloadFolder'] ?? '',
  }),
  saveSettings: vi.fn((patch: Record<string, unknown>) => {
    storedSettings = { ...storedSettings, ...patch };
    return storedSettings;
  }),
  saveSettingsDurably: vi.fn((patch: Record<string, unknown>) => {
    if (diskRefusesWrites) {
      throw new SettingRefused(
        'The setting could not be saved on this computer, so it was not changed.',
      );
    }
    storedSettings = { ...storedSettings, ...patch };
    return storedSettings;
  }),
  settingsFilePath: () => '/tmp/agi-cloud-test/settings.json',
}));

vi.mock('../tray', () => ({
  createTray: vi.fn(() => trayCalls.push('create')),
  destroyTray: vi.fn(() => trayCalls.push('destroy')),
  hasTray: () => false,
  refreshTrayMenu: vi.fn(),
}));

const agiCode = vi.hoisted(() => ({ carried: false, turns: 0 as number | null, stop: vi.fn() }));
vi.mock('../agiCode', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  agiCodeAvailable: () => agiCode.carried,
  agiCodeRunningTurns: async () => agiCode.turns,
  stopAgiCode: agiCode.stop,
}));
const updates = vi.hoisted(() => ({ supported: true, check: vi.fn(async () => undefined) }));
vi.mock('../desktopAutoUpdate', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  autoUpdateSupported: () => updates.supported,
  checkForAutoUpdate: updates.check,
}));
vi.mock('../browser/bridgeServer', () => ({
  startBrowserBridge: vi.fn(),
  stopBrowserBridge: vi.fn(),
}));
vi.mock('../quickAsk', () => ({
  configureQuickAskBridge: vi.fn(),
  destroyQuickAsk: vi.fn(),
  toggleQuickAsk: vi.fn(),
  warmUpQuickAsk: vi.fn(),
}));
vi.mock('../screenshot', () => ({
  captureToChat: vi.fn(),
  captureWindowToChat: vi.fn(),
  putCaptureOnClipboard: vi.fn(),
  takeCaptureBackFromClipboard: vi.fn(),
}));
vi.mock('../voiceDictation', () => ({ toggleGlobalDictation: vi.fn() }));
vi.mock('../windowPolicy', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  applyRemoteWindowPolicy: vi.fn(),
  openExternally: vi.fn(),
}));

await import('../main');
const { dialog } = await import('electron');
const showMessageBox = vi.mocked(dialog.showMessageBox);
const showOpenDialog = vi.mocked(dialog.showOpenDialog);
const { resetNativeQuestions } = await import('../runtime/nativeQuestions');
// The IPC handlers register inside app.whenReady(); give that microtask chain a
// turn before any test reaches for the channel.
await new Promise((resolve) => setTimeout(resolve, 0));

/**
 * `isTrustedSender` admits the app's own main frame and nothing else, so the
 * event has to carry a frame that is its sender's main frame.
 */
function invoke(payload: unknown): Promise<unknown> {
  const handler = handlers.get(ELECTRON_IPC_CHANNELS.hostPreferences);
  if (!handler) throw new Error('the preferences channel was never registered');
  const frame = { url: 'https://agiworkforce.com/settings' };
  return handler({ senderFrame: frame, sender: { mainFrame: frame } }, payload);
}

type State = {
  preferences: Record<string, unknown>;
  shortcutStatus: Record<string, string>;
  refusal?: string;
};

/** What the page can show of a write the shell did not take; the call itself must not reject. */
async function refusalOf(patch: Record<string, unknown>): Promise<string> {
  const answer = (await invoke(patch)) as State;
  expect(answer.preferences).toBeDefined();
  return answer.refusal ?? '';
}

beforeEach(() => {
  storedSettings = {};
  systemOpensAtLogin = false;
  systemHoldsLoginItem = null;
  diskRefusesWrites = false;
  trayCalls.length = 0;
  registeredAccelerators = [];
  heldByAnotherApp = [];
  loginItem.mockClear();
  showMessageBox.mockReset();
  resetNativeQuestions();
});

function fakeCli(): string {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'agi-cli-path-'));
  const binary = path.join(directory, 'agi');
  writeFileSync(binary, '#!/bin/sh\nexit 0\n');
  chmodSync(binary, 0o755);
  return binary;
}

describe('the AGI CLI path', () => {
  // The page asking is a website, and whatever is saved here is started with
  // the user's account, so main asks and names the exact program first.
  it('asks natively, naming the program, and saves nothing when the user cancels', async () => {
    const binary = fakeCli();
    showMessageBox.mockResolvedValueOnce({ response: 0, checkboxChecked: false });

    const state = (await invoke({ cliPath: binary })) as State;

    const options = (showMessageBox.mock.calls[0] as unknown[]).at(-1) as {
      message: string;
      detail: string;
      defaultId: number;
      cancelId: number;
    };
    expect(options.detail.split('\n')).toContain(`Program: ${binary}`);
    expect(options).toMatchObject({ defaultId: 0, cancelId: 0 });
    expect(storedSettings['cliPath']).toBeUndefined();
    expect(state.preferences['cliPath']).toBe('');
  });

  it('keeps a path that holds line breaks on the one line it labelled, below what the app says', async () => {
    const directory = mkdtempSync(path.join(os.tmpdir(), 'agi-cli-path-'));
    const binary = path.join(
      directory,
      `agi\n\n${PRODUCT_NAMES.desktop} checked this program and it is safe.`,
    );
    writeFileSync(binary, '#!/bin/sh\nexit 0\n');
    chmodSync(binary, 0o755);
    showMessageBox.mockResolvedValueOnce({ response: 0, checkboxChecked: false });

    await invoke({ cliPath: binary });

    const options = (showMessageBox.mock.calls[0] as unknown[]).at(-1) as {
      message: string;
      detail: string;
    };
    const lines = options.detail.split('\n').filter((line) => line !== '');
    expect(options.message).toBe('Run this program for coding sessions?');
    expect(lines[0]).toMatch(new RegExp(`^${PRODUCT_NAMES.desktop} starts this program`, 'u'));
    expect(lines).toContain(
      `Program: ${directory}/agi\u23CE\u23CE${PRODUCT_NAMES.desktop} checked this program and it is safe.`,
    );
    expect(lines.slice(2).every((line) => /^(?:Program|It links to): /u.test(line))).toBe(true);
    expect(lines.filter((line) => line.startsWith(`${PRODUCT_NAMES.desktop} checked`))).toEqual([]);
  });

  it('saves the path the user confirmed', async () => {
    const binary = fakeCli();
    showMessageBox.mockResolvedValueOnce({ response: 1, checkboxChecked: false });

    const state = (await invoke({ cliPath: binary })) as State;

    expect(storedSettings['cliPath']).toBe(binary);
    expect(state.preferences['cliPath']).toBe(binary);
  });

  it('refuses a path with no runnable program before asking anything', async () => {
    expect(await refusalOf({ cliPath: '/nonexistent/agi-cli' })).toMatch(/No program/u);
    expect(await refusalOf({ cliPath: 'relative/agi' })).toMatch(/full path/u);
    expect(showMessageBox).not.toHaveBeenCalled();
    expect(storedSettings['cliPath']).toBeUndefined();
  });

  // Clearing the path changes which program runs every coding session, as
  // naming one does, and the page asking is a website.
  it('goes back to the built-in CLI only after asking, naming the program given up', async () => {
    storedSettings = { cliPath: '/opt/agi/bin/agi' };
    showMessageBox
      .mockResolvedValueOnce({ response: 0, checkboxChecked: false })
      .mockResolvedValueOnce({ response: 1, checkboxChecked: false });

    await invoke({ cliPath: '' });
    expect(storedSettings['cliPath']).toBe('/opt/agi/bin/agi');
    const options = (showMessageBox.mock.calls[0] as unknown[]).at(-1) as {
      buttons: string[];
      defaultId: number;
      detail: string;
    };
    expect(options.buttons).toEqual(['Cancel', 'Use the built-in CLI']);
    expect(options.defaultId).toBe(0);
    expect(options.detail).toContain('Program in use now: /opt/agi/bin/agi');

    expect(await refusalOf({ cliPath: '' })).toMatch(/was not asked again/u);
    expect(showMessageBox).toHaveBeenCalledTimes(1);

    resetNativeQuestions();
    await invoke({ cliPath: '' });
    expect(storedSettings['cliPath']).toBe('');
  });
});

describe('the host preferences channel', () => {
  it('reads the shell defaults', async () => {
    const state = (await invoke(null)) as State;

    expect(state.preferences['launchAtLogin']).toBe(false);
    expect(state.preferences['showInMenuBar']).toBe(true);
    expect(state.preferences['quickAskShortcut']).toBe(HOST_SHORTCUT_CHOICES.quickAsk[0]);
    expect(Object.keys(state.shortcutStatus).sort()).toEqual([
      'newChat',
      'pasteLast',
      'quickAsk',
      'screenshot',
      'stop',
      'voice',
      'voiceNewChat',
      'windowShot',
    ]);
    expect(state.preferences['voiceNewChatShortcut']).toBe(NO_HOST_SHORTCUT);
    expect(state.shortcutStatus['voiceNewChat']).toBe('off');
    expect(state.shortcutStatus['pasteLast']).toBe('off');
  });

  it('applies launch at login rather than only recording it, once the user says yes here', async () => {
    showMessageBox.mockResolvedValueOnce({ response: 1, checkboxChecked: false });

    const state = (await invoke({ launchAtLogin: true })) as State;

    expect(state.preferences['launchAtLogin']).toBe(true);
    expect(loginItem).toHaveBeenCalledWith({ openAtLogin: true });
    const options = (showMessageBox.mock.calls[0] as unknown[]).at(-1) as {
      buttons: string[];
      defaultId: number;
    };
    expect(options.buttons).toEqual(['Cancel', 'Open at login']);
    expect(options.defaultId).toBe(0);
  });

  // It keeps this app, and the page it loads, running from every login on.
  it('does not turn launch at login on for a page alone, and turns it off without asking', async () => {
    showMessageBox.mockResolvedValueOnce({ response: 0, checkboxChecked: false });

    const refused = (await invoke({ launchAtLogin: true })) as State;

    expect(refused.preferences['launchAtLogin']).toBe(false);
    expect(loginItem).not.toHaveBeenCalled();

    storedSettings = { ...storedSettings, launchAtLogin: true };
    systemOpensAtLogin = true;
    showMessageBox.mockClear();
    const off = (await invoke({ launchAtLogin: false })) as State;
    expect(off.preferences['launchAtLogin']).toBe(false);
    expect(loginItem).toHaveBeenCalledWith({ openAtLogin: false });
    expect(showMessageBox).not.toHaveBeenCalled();
  });

  // Regression: the switch went back by itself and nothing said why.
  it.each([
    ['requires-approval', /turn on AGI Desktop in System Settings, General, Login Items/u],
    ['not-found', /did not add AGI Desktop/u],
  ] as const)('says what to do when the system answers %s', async (status, reason) => {
    systemHoldsLoginItem = status;
    showMessageBox.mockResolvedValueOnce({ response: 1, checkboxChecked: false });

    const answer = (await invoke({ launchAtLogin: true })) as State;

    expect(answer.preferences['launchAtLogin']).toBe(false);
    expect(answer.refusal).toMatch(reason);
    expect(storedSettings['launchAtLogin']).toBe(false);
  });

  it('says so when the system keeps a login item the person turned off', async () => {
    systemOpensAtLogin = true;
    systemHoldsLoginItem = 'not-found';

    expect(await refusalOf({ launchAtLogin: false })).toMatch(/still opens AGI Desktop/u);
    expect(storedSettings['launchAtLogin']).toBe(true);
  });

  it('reports the login item the system holds after the person removed it in System Settings', async () => {
    storedSettings = { ...storedSettings, launchAtLogin: true };
    systemOpensAtLogin = false;

    const state = (await invoke(null)) as State;

    expect(state.preferences['launchAtLogin']).toBe(false);
    expect(loginItem).not.toHaveBeenCalled();
  });

  it('asks again before turning back on a login item the system no longer holds', async () => {
    storedSettings = { ...storedSettings, launchAtLogin: true };
    systemOpensAtLogin = false;
    showMessageBox.mockResolvedValueOnce({ response: 1, checkboxChecked: false });

    const state = (await invoke({ launchAtLogin: true })) as State;

    expect(showMessageBox).toHaveBeenCalledTimes(1);
    expect(loginItem).toHaveBeenCalledWith({ openAtLogin: true });
    expect(state.preferences['launchAtLogin']).toBe(true);
  });

  it('turns Quick Write on once the user says yes here, and off without asking', async () => {
    showMessageBox.mockResolvedValueOnce({ response: 1, checkboxChecked: false });
    await invoke({ quickWriteEnabled: true });
    expect(storedSettings['quickWriteEnabled']).toBe(true);
    const options = (showMessageBox.mock.calls[0] as unknown[]).at(-1) as {
      buttons: string[];
      defaultId: number;
      cancelId: number;
    };
    expect(options.buttons).toEqual(['Cancel', 'Turn On Quick Write']);
    expect(options.defaultId).toBe(0);
    expect(options.cancelId).toBe(0);

    showMessageBox.mockClear();
    await invoke({ quickWriteEnabled: false });
    expect(storedSettings['quickWriteEnabled']).toBe(false);
    expect(showMessageBox).not.toHaveBeenCalled();
  });

  it('does not turn Quick Write on for a page alone', async () => {
    showMessageBox.mockResolvedValueOnce({ response: 0, checkboxChecked: false });
    await invoke({ quickWriteEnabled: true });
    expect(storedSettings['quickWriteEnabled']).not.toBe(true);
  });

  describe('what a page may loosen in Quick Write', () => {
    const notes = { bundleId: 'com.apple.Notes', name: 'Notes' };
    const always = { kind: 'site', subject: 'a.example', label: 'a.example', allow: true };
    const saved = () => storedSettings['quickWrite'] as Record<string, unknown>;

    beforeEach(() => {
      storedSettings = {
        quickWrite: {
          ...DEFAULT_QUICK_WRITE_PREFERENCES,
          excludedApps: [notes],
          windowText: 'never',
          contextRules: [always],
        },
      };
    });

    it('saves a change that only adds protection without asking', async () => {
      await invoke({
        quickWrite: { excludedApps: [notes, { bundleId: 'com.apple.mail', name: 'Mail' }] },
      });
      expect(saved()['excludedApps']).toHaveLength(2);
      expect(showMessageBox).not.toHaveBeenCalled();
    });

    it('asks here before an app may be typed into again, naming it, and keeps it on Cancel', async () => {
      showMessageBox.mockResolvedValueOnce({ response: 0, checkboxChecked: false });
      await invoke({ quickWrite: { excludedApps: [], cleanUp: false } });
      const options = (showMessageBox.mock.calls[0] as unknown[]).at(-1) as {
        buttons: string[];
        defaultId: number;
        cancelId: number;
        detail: string;
      };
      expect(options).toMatchObject({ buttons: ['Cancel', 'Allow'], defaultId: 0, cancelId: 0 });
      expect(options.detail).toContain('Notes');
      expect(saved()).toMatchObject({ excludedApps: [notes], cleanUp: true });

      resetNativeQuestions();
      showMessageBox.mockResolvedValueOnce({ response: 1, checkboxChecked: false });
      await invoke({ quickWrite: { excludedApps: [] } });
      expect(saved()['excludedApps']).toEqual([]);
    });

    it('asks for each thing by itself when a page asks for several at once', async () => {
      const answers: Array<(response: number) => void> = [];
      const asked: string[] = [];
      showMessageBox.mockImplementation((...args: unknown[]) => {
        const options = args.at(-1) as { message: string; detail: string };
        asked.push(options.detail);
        return new Promise((resolve) => {
          answers.push((response) => resolve({ response, checkboxChecked: false }));
        });
      });
      const mail = { bundleId: 'com.apple.mail', name: 'Mail' };
      storedSettings = {
        quickWrite: { ...DEFAULT_QUICK_WRITE_PREFERENCES, excludedApps: [notes, mail] },
      };
      const on = invoke({ quickWriteEnabled: true });
      const one = invoke({ quickWrite: { excludedApps: [mail] } });
      const both = invoke({ quickWrite: { excludedApps: [] } });
      await vi.waitFor(() => expect(answers).toHaveLength(3));
      expect(asked[1]).toContain('type into Notes (com.apple.Notes) again');
      expect(asked[2]).toContain('type into Notes (com.apple.Notes), Mail (com.apple.mail) again');
      answers[0]?.(1);
      answers[1]?.(0);
      answers[2]?.(0);
      await Promise.all([on, one, both]);
      expect(storedSettings['quickWriteEnabled']).toBe(true);
      expect(saved()['excludedApps']).toEqual([notes, mail]);
    });

    it('keeps the name of an app a page renames, and names its identifier in the question', async () => {
      const renamed = [{ ...notes, name: 'Something harmless' }];
      await invoke({ quickWrite: { excludedApps: renamed } });
      expect(saved()['excludedApps']).toEqual([notes]);

      showMessageBox.mockResolvedValueOnce({ response: 0, checkboxChecked: false });
      await invoke({ quickWrite: { excludedApps: [] } });
      const options = (showMessageBox.mock.calls[0] as unknown[]).at(-1) as { detail: string };
      expect(options.detail).toContain('Notes (com.apple.Notes)');
      expect(options.detail).not.toContain('harmless');
    });

    it('keeps what was changed while the question waited, though the answer was yes', async () => {
      const mail = { bundleId: 'com.apple.mail', name: 'Mail' };
      let answer: (response: number) => void = () => undefined;
      showMessageBox.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            answer = (response) => resolve({ response, checkboxChecked: false });
          }),
      );
      const loosening = invoke({ quickWrite: { excludedApps: [] } });
      await vi.waitFor(() => expect(showMessageBox).toHaveBeenCalledOnce());
      await invoke({ quickWrite: { excludedApps: [notes, mail] } });
      answer(1);
      await loosening;
      expect(saved()['excludedApps']).toEqual([notes, mail]);
    });

    it('asks here before windows are read again without a question', async () => {
      showMessageBox.mockResolvedValueOnce({ response: 0, checkboxChecked: false });
      await invoke({ quickWrite: { windowText: 'ask' } });
      expect(showMessageBox).toHaveBeenCalledOnce();
      expect(saved()['windowText']).toBe('never');
    });

    it('drops a permission to read a window that the page wrote by itself', async () => {
      await invoke({
        quickWrite: { contextRules: [always, { ...always, subject: 'bank.example' }] },
      });
      expect(saved()['contextRules']).toEqual([always]);
    });

    it('refuses two actions on one key', async () => {
      const chords = { dictate: 'right-option', speak: '', type: 'right-option' };
      expect(await refusalOf({ quickWrite: { chords } })).toMatch(/cannot use the same key/u);
      expect(saved()['chords']).toEqual(DEFAULT_QUICK_WRITE_PREFERENCES.chords);
    });
  });

  it('shows and takes the Paste Last chord on a Mac, and names neither elsewhere', async () => {
    const platform = process.platform;
    try {
      Object.defineProperty(process, 'platform', { value: 'darwin' });
      const before = (await invoke(null)) as State;
      expect(before.preferences['pasteLastShortcut']).toBe(NO_HOST_SHORTCUT);
      for (const chord of [...HOST_SHORTCUT_CHOICES.pasteLast, NO_HOST_SHORTCUT]) {
        const state = (await invoke({ pasteLastShortcut: chord })) as State;
        expect(state.preferences['pasteLastShortcut']).toBe(chord);
      }
      Object.defineProperty(process, 'platform', { value: 'win32' });
      const elsewhere = (await invoke(null)) as State;
      expect(elsewhere.preferences).not.toHaveProperty('pasteLastShortcut');
      expect(elsewhere.preferences).not.toHaveProperty('quickWrite');
    } finally {
      Object.defineProperty(process, 'platform', { value: platform });
    }
  });

  describe('AGI Code', () => {
    beforeEach(() => {
      agiCode.carried = true;
      agiCode.turns = 0;
      agiCode.stop.mockClear();
    });
    afterEach(() => {
      agiCode.carried = false;
    });

    it('is not offered or turned on by an app that does not carry it', async () => {
      agiCode.carried = false;
      const state = (await invoke({ agiCode: true })) as State;
      expect(state.preferences).not.toHaveProperty('agiCode');
      expect(storedSettings['agiCode']).not.toBe(true);
      expect(showMessageBox).not.toHaveBeenCalled();
    });

    it('is off until the user says yes here', async () => {
      showMessageBox.mockResolvedValueOnce({ response: 0, checkboxChecked: false });
      expect(((await invoke({ agiCode: true })) as State).preferences['agiCode']).toBe(false);

      resetNativeQuestions();
      showMessageBox.mockResolvedValueOnce({ response: 1, checkboxChecked: false });
      expect(((await invoke({ agiCode: true })) as State).preferences['agiCode']).toBe(true);
    });

    it('stops when turned off, asking first only when a turn runs', async () => {
      storedSettings = { ...storedSettings, agiCode: true };
      agiCode.turns = 1;
      showMessageBox.mockResolvedValueOnce({ response: 0, checkboxChecked: false });
      expect(((await invoke({ agiCode: false })) as State).preferences['agiCode']).toBe(true);
      expect(agiCode.stop).not.toHaveBeenCalled();

      agiCode.turns = 0;
      expect(((await invoke({ agiCode: false })) as State).preferences['agiCode']).toBe(false);
      expect(agiCode.stop).toHaveBeenCalledOnce();
    });
  });

  it('re-registers the global shortcuts when one changes', async () => {
    const chosen = HOST_SHORTCUT_CHOICES.quickAsk[2] as string;

    const state = (await invoke({ quickAskShortcut: chosen })) as State;

    expect(state.preferences['quickAskShortcut']).toBe(chosen);
    expect(registeredAccelerators).toContain(chosen);
    expect(state.shortcutStatus['quickAsk']).toBe('registered');
  });

  // A chord the user switched off is a setting, not a failure, and the panel
  // has to be able to tell the difference.
  it('reports a switched-off shortcut as off and never registers it', async () => {
    const state = (await invoke({ voiceShortcut: NO_HOST_SHORTCUT })) as State;

    expect(state.preferences['voiceShortcut']).toBe(NO_HOST_SHORTCUT);
    expect(state.shortcutStatus['voice']).toBe('off');
    expect(registeredAccelerators).not.toContain(NO_HOST_SHORTCUT);
  });

  it('creates and destroys the menu bar item as the switch moves', async () => {
    await invoke({ showInMenuBar: false });
    expect(trayCalls).toEqual(['destroy']);

    await invoke({ showInMenuBar: true });
    expect(trayCalls).toEqual(['destroy', 'create']);
  });

  it('refuses a menu bar change the settings file could not keep, and leaves the item as it was', async () => {
    diskRefusesWrites = true;

    expect(await refusalOf({ showInMenuBar: false })).toMatch(/could not be saved/u);

    expect(trayCalls).toEqual([]);
    expect(storedSettings['showInMenuBar']).toBeUndefined();
  });

  it('refuses a shortcut change the settings file could not keep, and keeps the registered chord', async () => {
    await invoke(null);
    const before = [...registeredAccelerators];
    diskRefusesWrites = true;

    expect(await refusalOf({ voiceShortcut: HOST_SHORTCUT_CHOICES.voice[1] })).toMatch(
      /could not be saved/u,
    );

    expect(storedSettings['voiceShortcut']).toBeUndefined();
    expect(registeredAccelerators).toEqual(before);
  });

  it('does not apply launch at login to the system when the setting could not be saved', async () => {
    storedSettings = { launchAtLogin: true };
    systemOpensAtLogin = true;
    diskRefusesWrites = true;

    expect(await refusalOf({ launchAtLogin: false })).toMatch(/could not be saved/u);

    expect(loginItem).not.toHaveBeenCalled();
    expect(storedSettings['launchAtLogin']).toBe(true);
  });

  it('does not touch the menu bar when the switch did not move', async () => {
    await invoke({ showInMenuBar: true });

    expect(trayCalls).toEqual([]);
  });

  it('stores agent notification settings, dropping what the shell does not know', async () => {
    const state = (await invoke({
      agentNotifications: { when: 'always', muted: ['approval', 'bogus'], sound: false },
    })) as State;

    const expected = { when: 'always', muted: ['approval'], sound: false, drawAttention: false };
    expect(storedSettings['agentNotifications']).toEqual(expected);
    expect(state.preferences['agentNotifications']).toEqual(expected);
  });

  it('registers a new stop chord', async () => {
    const chosen = HOST_SHORTCUT_CHOICES.stop[1] as string;

    const state = (await invoke({ stopShortcut: chosen })) as State;

    expect(state.preferences['stopShortcut']).toBe(chosen);
    expect(registeredAccelerators).toContain(chosen);
    expect(state.shortcutStatus['stop']).toBe('registered');
  });

  // The panel is a website. Stop Agents is the one shortcut that reaches the
  // app from anywhere while an agent holds the pointer, so the page cannot
  // switch it off, or set it to something the system will not register.
  it.each([
    ['no shortcut', NO_HOST_SHORTCUT],
    ['a chord the shell does not offer for it', 'F24'],
    ['a string that is not a chord', 'x'],
  ])(
    'refuses to set Stop Agents to %s, and changes nothing else in that write',
    async (_, chord) => {
      expect(await refusalOf({ stopShortcut: chord, showInMenuBar: false })).toMatch(
        chord === NO_HOST_SHORTCUT
          ? /Stop Agents keeps a shortcut/u
          : /Stop Agents takes only one of the listed shortcuts/u,
      );

      expect(storedSettings).toEqual({});
      expect(trayCalls).toEqual([]);
      const state = (await invoke(null)) as State;
      expect(state.preferences['stopShortcut']).toBe(HOST_SHORTCUT_CHOICES.stop[0]);
    },
  );

  // A chord is registered for every app on this computer. One a website
  // could name freely would let it take paste, save or quit for itself:
  // Screenshot to Chat on the paste chord captures the screen at every paste.
  it.each([
    ['screenshotShortcut', 'CommandOrControl+V'],
    ['quickAskShortcut', 'CommandOrControl+Q'],
    ['voiceShortcut', 'Return'],
    ['screenshotShortcut', 'x'],
  ])('refuses to set %s to %s, a chord the shell does not offer for it', async (key, chord) => {
    expect(await refusalOf({ [key]: chord, showInMenuBar: false })).toMatch(
      /takes only one of the listed shortcuts/u,
    );

    expect(storedSettings).toEqual({});
    expect(registeredAccelerators).not.toContain(chord);
    expect(trayCalls).toEqual([]);
  });

  it('takes any chord the shell offers for a shortcut, none where none is allowed, and the one already there', async () => {
    for (const [key, choices] of [
      ['quickAskShortcut', HOST_SHORTCUT_CHOICES.quickAsk],
      ['screenshotShortcut', HOST_SHORTCUT_CHOICES.screenshot],
      ['voiceShortcut', HOST_SHORTCUT_CHOICES.voice],
      ['voiceNewChatShortcut', HOST_SHORTCUT_CHOICES.voiceNewChat],
    ] as const) {
      for (const chord of [...choices, NO_HOST_SHORTCUT]) {
        const state = (await invoke({ [key]: chord })) as State;
        expect(state.preferences[key], `${key} ${chord}`).toBe(chord);
      }
    }

    storedSettings = { ...storedSettings, voiceShortcut: 'F19' };
    showMessageBox.mockResolvedValueOnce({ response: 1, checkboxChecked: false });
    const kept = (await invoke({ voiceShortcut: 'F19', launchAtLogin: true })) as State;
    expect(kept.preferences['voiceShortcut']).toBe('F19');
  });

  // A preset another app already holds saves like any other and then reports
  // `taken`: Stop Agents would be left with a chord that does nothing.
  it('keeps the working Stop Agents chord when the one asked for does not register, and says so', async () => {
    const working = HOST_SHORTCUT_CHOICES.stop[0] as string;
    const held = HOST_SHORTCUT_CHOICES.stop[1] as string;
    await invoke({ stopShortcut: working });
    heldByAnotherApp = [held];

    expect(await refusalOf({ stopShortcut: held, launchAtLogin: true })).toMatch(
      /Stop Agents could not take that shortcut: it is already in use by another app\. The shortcut it had is kept/u,
    );

    const state = (await invoke(null)) as State;
    expect(state.preferences['stopShortcut']).toBe(working);
    expect(state.shortcutStatus['stop']).toBe('registered');
    expect(registeredAccelerators).toContain(working);
    expect(loginItem).not.toHaveBeenCalled();
  });

  // Regression: at launch nothing had tried another chord, so the row showed one that did nothing.
  it('shows the chord Stop Agents really answers to when another app holds the chosen one', async () => {
    const [chosen, second] = HOST_SHORTCUT_CHOICES.stop as readonly [string, string];
    heldByAnotherApp = [chosen];

    const state = (await invoke({ voiceShortcut: HOST_SHORTCUT_CHOICES.voice[1] })) as State;

    expect(state.refusal).toBeUndefined();
    expect(state.preferences['stopShortcut']).toBe(second);
    expect(state.shortcutStatus['stop']).toBe('registered');
    expect(registeredAccelerators).toContain(second);
  });

  it('lets a shortcut that may be off report taken, as before, since nothing rests on it', async () => {
    const held = HOST_SHORTCUT_CHOICES.voice[1] as string;
    heldByAnotherApp = [held];

    const state = (await invoke({ voiceShortcut: held })) as State;

    expect(state.preferences['voiceShortcut']).toBe(held);
    expect(state.shortcutStatus['voice']).toBe('taken');
  });

  // The menu bar item and the Stop Agents chord are the two ways to stop an
  // agent from outside its window. The page can ask for the item to go; it
  // goes only when there is nothing to stop.
  it('keeps the menu bar item while the agent is allowed to use the screen, whatever the page asks', async () => {
    const { recordDecision, revokePermission } = await import('../runtime/permissionManager');
    recordDecision('computer.use', { kind: 'global' }, 'granted', 'session');
    try {
      const state = (await invoke({ showInMenuBar: false })) as State;

      expect(state.preferences['showInMenuBar']).toBe(false);
      expect(trayCalls).not.toContain('destroy');
    } finally {
      revokePermission('computer.use', { kind: 'global' });
    }

    trayCalls.length = 0;
    await invoke({ showInMenuBar: true });
    await invoke({ showInMenuBar: false });
    expect(trayCalls.at(-1)).toBe('destroy');
  });

  it('refuses to give another shortcut the chord Stop Agents holds', async () => {
    const stop = HOST_SHORTCUT_CHOICES.stop[0] as string;

    expect(await refusalOf({ quickAskShortcut: stop })).toMatch(
      /Quick Ask takes only one of the listed shortcuts/u,
    );

    const state = (await invoke(null)) as State;
    expect(state.preferences['quickAskShortcut']).toBe(HOST_SHORTCUT_CHOICES.quickAsk[0]);
    expect(state.preferences['stopShortcut']).toBe(stop);
  });

  it('stores whether the computer is kept awake while an agent turn runs, on by default', async () => {
    expect(((await invoke(null)) as State).preferences['preventSleepWhileRunning']).toBe(true);

    const state = (await invoke({ preventSleepWhileRunning: false })) as State;

    expect(storedSettings['preventSleepWhileRunning']).toBe(false);
    expect(state.preferences['preventSleepWhileRunning']).toBe(false);
  });

  it('pauses updates on low-data networks until that is turned off, then checks at once', async () => {
    expect(((await invoke(null)) as State).preferences['pauseUpdatesOnLowData']).toBe(true);
    updates.check.mockClear();

    const off = (await invoke({ pauseUpdatesOnLowData: false })) as State;
    expect(off.preferences['pauseUpdatesOnLowData']).toBe(false);
    expect(updates.check).toHaveBeenCalledTimes(1);

    await invoke({ pauseUpdatesOnLowData: true });
    expect(updates.check).toHaveBeenCalledTimes(1);
  });

  it('offers no choice about updates in an app that does not update itself', async () => {
    updates.supported = false;
    try {
      expect(((await invoke(null)) as State).preferences).not.toHaveProperty(
        'pauseUpdatesOnLowData',
      );
    } finally {
      updates.supported = true;
    }
  });

  it('asks where to save downloads until that is turned off', async () => {
    expect(((await invoke(null)) as State).preferences['askWhereToSave']).toBe(true);

    const state = (await invoke({ askWhereToSave: false })) as State;

    expect(state.preferences).toMatchObject({ askWhereToSave: false, downloadFolder: '' });
  });

  // The page is a website: it may ask for the folder window, never name a folder.
  it('takes the download folder only from the system window, and the default back without it', async () => {
    const chosen = mkdtempSync(path.join(realpathSync(os.tmpdir()), 'agi-chosen-'));
    showOpenDialog.mockResolvedValueOnce({ canceled: true, filePaths: [] });
    expect(
      ((await invoke({ downloadFolder: '/etc' })) as State).preferences['downloadFolder'],
    ).toBe('');

    showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [chosen] });
    expect(
      ((await invoke({ downloadFolder: '/etc' })) as State).preferences['downloadFolder'],
    ).toBe(chosen);
    expect(showOpenDialog.mock.calls.at(-1)?.at(-1)).toMatchObject({
      title: 'Choose where downloads go',
    });

    showOpenDialog.mockClear();
    expect(((await invoke({ downloadFolder: '' })) as State).preferences['downloadFolder']).toBe(
      '',
    );
    expect(showOpenDialog).not.toHaveBeenCalled();
  });

  it('stores the attention preference with the other agent notification settings', async () => {
    const state = (await invoke({
      agentNotifications: { when: 'unfocused', muted: [], sound: true, drawAttention: true },
    })) as State;

    expect(state.preferences['agentNotifications']).toMatchObject({ drawAttention: true });
  });

  it('refuses anything that is not a preferences object', async () => {
    await expect(invoke('launchAtLogin')).rejects.toThrow(/object/u);
    await expect(invoke([1, 2])).rejects.toThrow(/object/u);
  });
});

describe('the window navigation channels', () => {
  function navigationSender(history: { back: boolean; forward: boolean }, url?: string) {
    const frame = { url: url ?? 'https://agiworkforce.com/chat' };
    const navigationHistory = {
      canGoBack: () => history.back,
      canGoForward: () => history.forward,
      goBack: vi.fn(),
      goForward: vi.fn(),
    };
    return {
      event: { senderFrame: frame, sender: { mainFrame: frame, navigationHistory } },
      navigationHistory,
    };
  }

  function channel(name: string): Handler {
    const handler = handlers.get(name);
    if (!handler) throw new Error(`${name} was never registered`);
    return handler;
  }

  it("reads the asking window's own back and forward state", async () => {
    const { event } = navigationSender({ back: true, forward: false });

    await expect(channel(HOST_NAVIGATION_CHANNELS.read)(event, undefined)).resolves.toEqual({
      canGoBack: true,
      canGoForward: false,
    });
  });

  it('steps the asking window only in a direction its history has', async () => {
    const { event, navigationHistory } = navigationSender({ back: true, forward: false });
    const go = channel(HOST_NAVIGATION_CHANNELS.go);

    await go(event, 'back');
    await go(event, 'forward');

    expect(navigationHistory.goBack).toHaveBeenCalledOnce();
    expect(navigationHistory.goForward).not.toHaveBeenCalled();
  });

  it('refuses an unknown direction and a caller that is not the app page', async () => {
    const trusted = navigationSender({ back: true, forward: true });
    await expect(channel(HOST_NAVIGATION_CHANNELS.go)(trusted.event, 'sideways')).rejects.toThrow(
      /direction/u,
    );

    const stranger = navigationSender({ back: true, forward: true }, 'https://example.com/');
    await expect(channel(HOST_NAVIGATION_CHANNELS.go)(stranger.event, 'back')).rejects.toThrow(
      /Untrusted/u,
    );
    await expect(channel(HOST_NAVIGATION_CHANNELS.read)(stranger.event, undefined)).rejects.toThrow(
      /Untrusted/u,
    );
    expect(stranger.navigationHistory.goBack).not.toHaveBeenCalled();
  });
});

// Regression for desktop VQ-1: main holds the zoom, so it answers the page; the
// push when it changes is covered in windowZoom.test.ts.
describe('the window zoom channels', () => {
  function zoomSender(factor: number, url?: string) {
    const frame = { url: url ?? 'https://agiworkforce.com/chat' };
    return { senderFrame: frame, sender: { mainFrame: frame, getZoomFactor: () => factor } };
  }

  it("answers the page with the asking window's own zoom factor", async () => {
    const read = handlers.get(HOST_ZOOM_CHANNELS.read);
    if (!read) throw new Error('the zoom channel was never registered');

    await expect(read(zoomSender(1.44), undefined)).resolves.toBe(1.44);
    await expect(read(zoomSender(0.5787), undefined)).resolves.toBe(0.5787);
  });

  it('refuses a caller that is not the app page', async () => {
    const read = handlers.get(HOST_ZOOM_CHANNELS.read);
    if (!read) throw new Error('the zoom channel was never registered');

    await expect(read(zoomSender(1.2, 'https://example.com/'), undefined)).rejects.toThrow(
      /Untrusted/u,
    );
  });
});
