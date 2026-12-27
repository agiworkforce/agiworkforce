import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SHORTCUTS,
  describeAccelerator,
  shortcutChoices,
  type GarnishShortcuts,
} from '../garnishCore';

type NativeSurfaceModule = typeof import('../runtime/nativeSurface');
type ShortcutsModule = typeof import('../shortcuts');

type MenuTemplate = Electron.MenuItemConstructorOptions[];

const contextMenus: MenuTemplate[] = [];
const trayInstance = {
  setToolTip: vi.fn(),
  setContextMenu: vi.fn((menu: MenuTemplate) => {
    contextMenus.push(menu);
  }),
  on: vi.fn(),
  isDestroyed: () => false,
  destroy: vi.fn(),
};

vi.mock('electron', () => ({
  app: { quit: vi.fn() },
  Menu: { buildFromTemplate: (template: MenuTemplate) => template },
  Tray: function Tray() {
    return trayInstance;
  },
  Notification: { isSupported: () => true },
  nativeImage: {
    createFromBuffer: vi.fn(() => {
      throw new Error('no assets in test');
    }),
    createEmpty: vi.fn(() => ({})),
  },
}));

let stored: GarnishShortcuts = { ...DEFAULT_SHORTCUTS };
const saveSettings = vi.fn((patch: Partial<GarnishShortcuts>) => {
  stored = { ...stored, ...patch };
  return stored;
});

vi.mock('../settingsStore', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getShortcuts: () => stored,
  saveSettings: (patch: Partial<GarnishShortcuts>) => saveSettings(patch),
}));

const shownNotifications: { title: string; body: string }[] = [];

vi.mock('../runtime/nativeSurface', async (importOriginal) => ({
  ...(await importOriginal<NativeSurfaceModule>()),
  createNativeNotification: (options: { title: string; body: string }) => ({
    show: () => {
      shownNotifications.push(options);
    },
  }),
}));

let refusal: string | null = null;
const changeGarnishShortcuts = vi.fn((patch: Partial<GarnishShortcuts>, _handlers: unknown) => {
  if (refusal === null) saveSettings(patch);
  return refusal;
});
let statuses: { key: keyof GarnishShortcuts; accelerator: string; status: string }[] = [];
let inForce: Partial<GarnishShortcuts> = {};

vi.mock('../shortcuts', async (importOriginal) => ({
  ...(await importOriginal<ShortcutsModule>()),
  changeGarnishShortcuts: (patch: Partial<GarnishShortcuts>, handlers: unknown) =>
    changeGarnishShortcuts(patch, handlers),
  shortcutRegistrations: () => statuses,
  shortcutsInForce: () => ({ ...stored, ...inForce }),
  shortcutStatusDetail: (status: string) =>
    status === 'taken' ? 'is already in use by another app' : null,
}));

const { createTray, destroyTray, refreshTrayMenu } = await import('../tray');
type TrayActivity = import('../tray').TrayActivity;

let activity: TrayActivity = {
  runningTurns: [],
  agiCodeTurns: 0,
  hostedTurns: 0,
  pendingApprovals: [],
  screenTakenOver: false,
  computerUseGranted: false,
};

function makeHandlers() {
  return {
    onOpen: vi.fn(),
    onNewChat: vi.fn(),
    onNewChatWindow: vi.fn(),
    onQuickAsk: vi.fn(),
    onScreenshot: vi.fn(),
    onWindowShot: vi.fn(),
    onVoice: vi.fn(),
    onVoiceNewChat: vi.fn(),
    onPasteLast: vi.fn(),
    quickWriteOn: vi.fn(() => false),
    onStopAgents: vi.fn(),
    onStopAll: vi.fn(),
    onHandBackScreen: vi.fn(),
    onRevokeComputerUse: vi.fn(),
    onOpenSession: vi.fn(),
    onOpenAgiCode: vi.fn(),
    onCheckForUpdates: vi.fn(),
    activity: () => activity,
  };
}

function latestMenu(): MenuTemplate {
  const menu = contextMenus.at(-1);
  if (!menu) throw new Error('tray menu was never set');
  return menu;
}

function submenuOf(menu: MenuTemplate, label: string): MenuTemplate {
  const item = menu.find((entry) => entry.label === label);
  if (!item?.submenu) throw new Error(`no "${label}" submenu in the tray menu`);
  return item.submenu as MenuTemplate;
}

function itemLabelled(menu: MenuTemplate, label: string): Electron.MenuItemConstructorOptions {
  const item = menu.find((entry) => entry.label === label);
  if (!item) throw new Error(`no "${label}" item in the menu`);
  return item;
}

describe('tray shortcut customization', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stored = { ...DEFAULT_SHORTCUTS };
    statuses = [];
    contextMenus.length = 0;
    saveSettings.mockClear();
    changeGarnishShortcuts.mockClear();
    shownNotifications.length = 0;
    refusal = null;
    destroyTray();
  });

  it('persists the chosen accelerator, re-registers it, and rebuilds the tray menu', () => {
    const handlers = makeHandlers();
    createTray(handlers);

    const choices = submenuOf(latestMenu(), 'Shortcuts');
    const target = 'CommandOrControl+Alt+A';
    const choice = itemLabelled(choices, describeAccelerator(target, process.platform));
    expect(choice.type).toBe('radio');
    expect(choice.checked).toBe(false);

    choice.click?.(
      {} as Electron.MenuItem,
      undefined as unknown as Electron.BrowserWindow,
      {} as Electron.KeyboardEvent,
    );

    expect(saveSettings).toHaveBeenCalledWith({ quickAskShortcut: target });
    expect(stored.quickAskShortcut).toBe(target);
    expect(changeGarnishShortcuts).toHaveBeenCalledTimes(1);
    expect(changeGarnishShortcuts).toHaveBeenCalledWith(
      { quickAskShortcut: target },
      {
        onQuickAsk: handlers.onQuickAsk,
        onNewChat: handlers.onNewChatWindow,
        onScreenshot: handlers.onScreenshot,
        onWindowShot: handlers.onWindowShot,
        onVoice: handlers.onVoice,
        onVoiceNewChat: handlers.onVoiceNewChat,
        onPasteLast: handlers.onPasteLast,
        onStop: handlers.onStopAgents,
      },
    );
    expect(shownNotifications).toEqual([]);

    expect(contextMenus).toHaveLength(2);
    const rebuilt = latestMenu();
    expect(itemLabelled(rebuilt, 'Quick Ask').accelerator).toBe(target);
    expect(
      itemLabelled(submenuOf(rebuilt, 'Shortcuts'), describeAccelerator(target, process.platform))
        .checked,
    ).toBe(true);
  });

  it('keeps the Stop Agents choice that was working, and says why, when the new one is refused', () => {
    createTray(makeHandlers());
    const working = stored.stopShortcut;
    const held = shortcutChoices('stopShortcut', working).find((value) => value !== working);
    if (!held) throw new Error('no alternative Stop Agents shortcut is offered');
    refusal = 'Stop Agents could not take that shortcut. The shortcut it had is kept.';

    itemLabelled(
      submenuOf(latestMenu(), 'Shortcuts'),
      describeAccelerator(held, process.platform),
    ).click?.(
      {} as Electron.MenuItem,
      undefined as unknown as Electron.BrowserWindow,
      {} as Electron.KeyboardEvent,
    );

    expect(stored.stopShortcut).toBe(working);
    expect(shownNotifications).toEqual([{ title: 'Shortcut not changed', body: refusal }]);
    expect(
      itemLabelled(
        submenuOf(latestMenu(), 'Shortcuts'),
        describeAccelerator(working, process.platform),
      ).checked,
    ).toBe(true);
  });

  it('marks the chord Stop Agents answers to while another app holds the chosen one', () => {
    const second = shortcutChoices('stopShortcut', stored.stopShortcut)[1] as string;
    inForce = { stopShortcut: second };
    createTray(makeHandlers());
    inForce = {};

    const choices = submenuOf(latestMenu(), 'Shortcuts');
    expect(itemLabelled(choices, describeAccelerator(second, process.platform)).checked).toBe(true);
    expect(
      itemLabelled(choices, describeAccelerator(stored.stopShortcut, process.platform)).checked,
    ).toBe(false);
  });

  it('leaves the other shortcut untouched when one is changed', () => {
    createTray(makeHandlers());

    const target = 'CommandOrControl+Alt+S';
    itemLabelled(
      submenuOf(latestMenu(), 'Shortcuts'),
      describeAccelerator(target, process.platform),
    ).click?.(
      {} as Electron.MenuItem,
      undefined as unknown as Electron.BrowserWindow,
      {} as Electron.KeyboardEvent,
    );

    expect(saveSettings).toHaveBeenCalledWith({ screenshotShortcut: target });
    expect(stored.quickAskShortcut).toBe(DEFAULT_SHORTCUTS.quickAskShortcut);
  });

  it('offers a hand-edited accelerator alongside the presets so the menu shows the truth', () => {
    stored = { ...DEFAULT_SHORTCUTS, quickAskShortcut: 'CommandOrControl+Shift+9' };
    createTray(makeHandlers());

    const choices = submenuOf(latestMenu(), 'Shortcuts');
    const custom = itemLabelled(
      choices,
      describeAccelerator('CommandOrControl+Shift+9', process.platform),
    );
    expect(custom.checked).toBe(true);
  });
});

describe('tray dictation shortcut', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stored = { ...DEFAULT_SHORTCUTS };
    statuses = [];
    contextMenus.length = 0;
    destroyTray();
  });

  it('offers the dictation chord and re-registers when it changes', () => {
    const handlers = makeHandlers();
    createTray(handlers);

    const target = 'CommandOrControl+Alt+D';
    itemLabelled(
      submenuOf(latestMenu(), 'Shortcuts'),
      describeAccelerator(target, process.platform),
    ).click?.(
      {} as Electron.MenuItem,
      undefined as unknown as Electron.BrowserWindow,
      {} as Electron.KeyboardEvent,
    );

    expect(saveSettings).toHaveBeenCalledWith({ voiceShortcut: target });
    expect(itemLabelled(latestMenu(), 'Dictation').accelerator).toBe(target);
  });

  // Electron marks the first choice of a radio group in which none is marked.
  it('marks No Shortcut for one that is off, and offers it for all but Stop Agents', () => {
    createTray(makeHandlers());

    const choices = submenuOf(latestMenu(), 'Shortcuts');
    const heading = choices.findIndex((entry) => entry.label === 'Dictate New Chat');
    const group = choices.slice(heading + 1, heading + 5);
    expect(group.map((entry) => entry.checked)).toEqual([false, false, false, true]);
    expect(group.at(-1)?.label).toBe('No Shortcut');
    const headings = choices.filter((entry) => entry.enabled === false);
    expect(choices.filter((entry) => entry.label === 'No Shortcut')).toHaveLength(
      headings.length - 1,
    );
    expect(choices.at(-1)?.label).not.toBe('No Shortcut');
  });

  it('offers Paste Last Quick Write only while Quick Write is on, and its chord only on a Mac', () => {
    const platform = process.platform;
    const headings = () =>
      submenuOf(latestMenu(), 'Shortcuts').map((entry) => entry.label as string | undefined);
    try {
      Object.defineProperty(process, 'platform', { value: 'darwin' });
      const handlers = makeHandlers();
      createTray(handlers);
      expect(latestMenu().map((entry) => entry.label)).not.toContain('Paste Last Quick Write');
      expect(headings()).toContain('Paste Last Quick Write');

      handlers.quickWriteOn.mockReturnValue(true);
      refreshTrayMenu(handlers);
      itemLabelled(latestMenu(), 'Paste Last Quick Write').click?.(
        {} as Electron.MenuItem,
        undefined as unknown as Electron.BrowserWindow,
        {} as Electron.KeyboardEvent,
      );
      expect(handlers.onPasteLast).toHaveBeenCalledTimes(1);

      Object.defineProperty(process, 'platform', { value: 'win32' });
      refreshTrayMenu(handlers);
      expect(headings()).not.toContain('Paste Last Quick Write');
    } finally {
      Object.defineProperty(process, 'platform', { value: platform });
    }
  });

  it('dictates a new chat from the menu', () => {
    const handlers = makeHandlers();
    createTray(handlers);

    itemLabelled(latestMenu(), 'Dictate New Chat').click?.(
      {} as Electron.MenuItem,
      undefined as unknown as Electron.BrowserWindow,
      {} as Electron.KeyboardEvent,
    );

    expect(handlers.onVoiceNewChat).toHaveBeenCalledTimes(1);
  });

  it('names the reason a chord could not be claimed in its heading', () => {
    statuses = [
      {
        key: 'voiceShortcut',
        accelerator: DEFAULT_SHORTCUTS.voiceShortcut,
        status: 'taken',
      },
    ];
    createTray(makeHandlers());

    const headings = submenuOf(latestMenu(), 'Shortcuts')
      .map((entry) => entry.label)
      .filter((label): label is string => typeof label === 'string');
    expect(headings).toContain('Dictation (is already in use by another app)');
  });
});

describe('tray agent activity', () => {
  const click = (item: Electron.MenuItemConstructorOptions) =>
    item.click?.(
      {} as Electron.MenuItem,
      undefined as unknown as Electron.BrowserWindow,
      {} as Electron.KeyboardEvent,
    );

  beforeEach(() => {
    stored = { ...DEFAULT_SHORTCUTS };
    statuses = [];
    contextMenus.length = 0;
    activity = {
      runningTurns: [],
      agiCodeTurns: 0,
      hostedTurns: 0,
      pendingApprovals: [],
      screenTakenOver: false,
      computerUseGranted: false,
    };
    destroyTray();
  });

  it('offers no session list and a disabled Stop All while nothing runs', () => {
    createTray(makeHandlers());
    const menu = latestMenu();

    expect(menu.map((entry) => entry.label)).not.toContain('Running');
    expect(itemLabelled(menu, 'Stop All Agents…').enabled).toBe(false);
    expect(menu.map((entry) => entry.label)).not.toContain('Hand Back Screen Control');
    expect(menu.map((entry) => entry.label)).not.toContain('Stop Computer Use and Revoke Access…');
  });

  it('names AGI Code under Running, opens it, and offers Stop All while only it works', () => {
    const handlers = makeHandlers();
    activity = { ...activity, agiCodeTurns: 2 };
    createTray(handlers);
    const menu = latestMenu();
    const labels = menu.map((entry) => entry.label);

    expect(labels.indexOf('Running')).toBe(labels.indexOf('2 AGI Code turns still running') - 1);
    click(itemLabelled(menu, '2 AGI Code turns still running'));
    expect(handlers.onOpenAgiCode).toHaveBeenCalledOnce();
    expect(itemLabelled(menu, 'Stop All Agents…').enabled).toBe(true);

    activity = { ...activity, agiCodeTurns: null };
    refreshTrayMenu(handlers);
    expect(itemLabelled(latestMenu(), 'AGI Code may still be working')).toBeTruthy();
    expect(itemLabelled(latestMenu(), 'Stop All Agents…').enabled).toBe(true);
  });

  it('lists approvals and running sessions, each opening its session', () => {
    activity = {
      runningTurns: [{ rootId: 'r1', threadId: 't1', label: 'Coding in agiworkforce' }],
      agiCodeTurns: 0,
      hostedTurns: 0,
      pendingApprovals: [{ rootId: 'r1', threadId: 't1', label: 'Run pnpm test (agiworkforce)' }],
      screenTakenOver: true,
      computerUseGranted: true,
    };
    const handlers = makeHandlers();
    createTray(handlers);
    const menu = latestMenu();
    const labels = menu.map((entry) => entry.label);

    expect(labels.indexOf('Waiting for Approval')).toBeLessThan(labels.indexOf('Running'));
    click(itemLabelled(menu, 'Run pnpm test (agiworkforce)'));
    expect(handlers.onOpenSession).toHaveBeenCalledWith('r1', 't1');

    const stopAll = itemLabelled(menu, 'Stop All Agents…');
    expect(stopAll.enabled).toBe(true);
    expect(stopAll.accelerator).toBeUndefined();
    click(stopAll);
    expect(handlers.onStopAll).toHaveBeenCalledTimes(1);
    expect(handlers.onStopAgents).not.toHaveBeenCalled();

    click(itemLabelled(menu, 'Hand Back Screen Control'));
    expect(handlers.onHandBackScreen).toHaveBeenCalledTimes(1);

    click(itemLabelled(menu, 'Stop Computer Use and Revoke Access…'));
    expect(handlers.onRevokeComputerUse).toHaveBeenCalledTimes(1);
  });

  it('reflects new activity when the menu is refreshed', () => {
    const handlers = makeHandlers();
    createTray(handlers);
    activity = {
      runningTurns: [{ rootId: 'r1', threadId: 't1', label: 'Coding in agiworkforce' }],
      agiCodeTurns: 0,
      hostedTurns: 0,
      pendingApprovals: [],
      screenTakenOver: false,
      computerUseGranted: false,
    };
    refreshTrayMenu(handlers);

    expect(latestMenu().map((entry) => entry.label)).toContain('Coding in agiworkforce');
  });
});

describe('shortcutChoices', () => {
  it('keeps the preset list when the current value is already a preset', () => {
    expect(shortcutChoices('quickAskShortcut', DEFAULT_SHORTCUTS.quickAskShortcut)).toEqual([
      DEFAULT_SHORTCUTS.quickAskShortcut,
      'CommandOrControl+Shift+Space',
      'CommandOrControl+Alt+A',
    ]);
  });

  it('never surfaces an unusable accelerator as a choice', () => {
    expect(shortcutChoices('quickAskShortcut', 'Alt + Space')).not.toContain('Alt + Space');
  });
});

describe('describeAccelerator', () => {
  it('renders mac modifier symbols', () => {
    expect(describeAccelerator('CommandOrControl+Shift+2', 'darwin')).toBe('⌘⇧2');
    expect(describeAccelerator('Alt+Shift+Space', 'darwin')).toBe('⌥⇧Space');
  });

  it('renders Ctrl on other platforms', () => {
    expect(describeAccelerator('CommandOrControl+Shift+2', 'win32')).toBe('Ctrl+Shift+2');
  });
});

describe('chats and tasks working in the windows', () => {
  it('are listed as running and can be stopped from the tray', () => {
    const before = activity;
    const idle: TrayActivity = {
      runningTurns: [],
      agiCodeTurns: 0,
      hostedTurns: 0,
      pendingApprovals: [],
      screenTakenOver: false,
      computerUseGranted: false,
    };
    activity = idle;
    destroyTray();
    try {
      const handlers = makeHandlers();
      createTray(handlers);
      expect(itemLabelled(latestMenu(), 'Stop All Agents…').enabled).toBe(false);

      activity = { ...idle, hostedTurns: 2 };
      refreshTrayMenu(handlers);
      expect(itemLabelled(latestMenu(), '2 chats and tasks still working').click).toBe(
        handlers.onOpen,
      );
      expect(itemLabelled(latestMenu(), 'Stop All Agents…').enabled).toBe(true);
    } finally {
      activity = before;
    }
  });
});
