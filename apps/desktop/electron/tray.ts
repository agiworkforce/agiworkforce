import { Menu, Notification, Tray, app, nativeImage } from 'electron';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { NO_HOST_SHORTCUT } from '@agiworkforce/local-runtime-contract';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { agiCodeWorkLine, hostedWorkLine } from './quitGuard';
import { createNativeNotification } from './runtime/nativeSurface';
import {
  changeGarnishShortcuts,
  shortcutRegistrations,
  shortcutsInForce,
  shortcutStatusDetail,
} from './shortcuts';
import {
  SHORTCUT_KEYS,
  SHORTCUT_LABELS,
  describeAccelerator,
  isShortcutOff,
  shortcutChoices,
  shortcutMayBeOff,
  type ShortcutKey,
} from './garnishCore';

export interface TraySession {
  rootId: string;
  threadId: string;
  label: string;
}

export interface TrayActivity {
  runningTurns: TraySession[];
  /** Null when AGI Code did not say, which counts as work in progress. */
  agiCodeTurns: number | null;
  hostedTurns: number;
  pendingApprovals: TraySession[];
  screenTakenOver: boolean;
  computerUseGranted: boolean;
}

export interface TrayHandlers {
  onOpen: () => void;
  onNewChat: () => void;
  onNewChatWindow: () => void;
  onQuickAsk: () => void;
  onScreenshot: () => void;
  onWindowShot: () => void;
  onVoice: () => void;
  onVoiceNewChat: () => void;
  onPasteLast: () => void;
  /** Quick Write is on, so there can be something to paste. */
  quickWriteOn: () => boolean;
  onStopAgents: () => void;
  onStopAll: () => void;
  onHandBackScreen: () => void;
  onRevokeComputerUse: () => void;
  onOpenSession: (rootId: string, threadId: string) => void;
  onOpenAgiCode: () => void;
  onCheckForUpdates: () => void;
  activity: () => TrayActivity;
}

const MENU_LABEL_LIMIT = 60;
const SHORTCUT_REFUSED_TITLE = 'Shortcut not changed';
const NO_SHORTCUT_LABEL = 'No Shortcut';

let tray: Tray | null = null;

function trayImage(): Electron.NativeImage {
  const assetsDir = path.join(__dirname, 'assets');
  try {
    const image = nativeImage.createFromBuffer(
      readFileSync(path.join(assetsDir, 'trayTemplate.png')),
    );
    try {
      image.addRepresentation({
        scaleFactor: 2,
        buffer: readFileSync(path.join(assetsDir, 'trayTemplate@2x.png')),
      });
    } catch {
      // 1x only: still a valid, if slightly soft, menu-bar icon on retina.
    }
    image.setTemplateImage(true);
    return image;
  } catch (error) {
    console.warn('[tray] tray icon assets missing; falling back to a text-only tray:', error);
    return nativeImage.createEmpty();
  }
}

function applyShortcut(key: ShortcutKey, value: string, handlers: TrayHandlers): void {
  const refusal = changeGarnishShortcuts(
    { [key]: value },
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
  refreshTrayMenu(handlers);
  if (refusal && Notification.isSupported()) {
    createNativeNotification({ title: SHORTCUT_REFUSED_TITLE, body: refusal }).show();
  }
}

function shortcutChoiceItems(
  key: ShortcutKey,
  current: string,
  handlers: TrayHandlers,
): Electron.MenuItemConstructorOptions[] {
  const choices = shortcutChoices(key, current);
  if (shortcutMayBeOff(key)) choices.push(NO_HOST_SHORTCUT);
  return choices.map((value) => ({
    label: isShortcutOff(value) ? NO_SHORTCUT_LABEL : describeAccelerator(value, process.platform),
    type: 'radio',
    checked: value === current,
    click: () => applyShortcut(key, value, handlers),
  }));
}

export function shortcutHeadingLabel(key: ShortcutKey): string {
  const status = shortcutRegistrations().find((entry) => entry.key === key)?.status;
  const detail = status ? shortcutStatusDetail(status) : null;
  return detail ? `${SHORTCUT_LABELS[key]} (${detail})` : SHORTCUT_LABELS[key];
}

function shortcutSubmenu(
  shortcuts: Record<ShortcutKey, string>,
  handlers: TrayHandlers,
): Electron.MenuItemConstructorOptions[] {
  const offered = SHORTCUT_KEYS.filter(
    (key) => key !== 'pasteLastShortcut' || process.platform === 'darwin',
  );
  return offered.flatMap((key, index) => [
    ...(index === 0 ? [] : ([{ type: 'separator' }] as Electron.MenuItemConstructorOptions[])),
    { label: shortcutHeadingLabel(key), enabled: false },
    ...shortcutChoiceItems(key, shortcuts[key], handlers),
  ]);
}

function menuLabel(text: string): string {
  const line = text.replace(/\s+/gu, ' ').trim();
  return line.length > MENU_LABEL_LIMIT ? `${line.slice(0, MENU_LABEL_LIMIT - 1)}…` : line;
}

function sessionItems(
  sessions: readonly TraySession[],
  handlers: TrayHandlers,
): Electron.MenuItemConstructorOptions[] {
  return sessions.map((session) => ({
    label: menuLabel(session.label),
    click: () => handlers.onOpenSession(session.rootId, session.threadId),
  }));
}

function underHeading(
  heading: string,
  items: Electron.MenuItemConstructorOptions[],
): Electron.MenuItemConstructorOptions[] {
  return items.length === 0 ? [] : [{ label: heading, enabled: false }, ...items];
}

function activityItems(handlers: TrayHandlers): Electron.MenuItemConstructorOptions[] {
  const activity = handlers.activity();
  const agiCode = agiCodeWorkLine(activity.agiCodeTurns);
  const hosted = hostedWorkLine(activity.hostedTurns);
  const running = [
    ...sessionItems(activity.runningTurns, handlers),
    ...(agiCode === null ? [] : [{ label: agiCode, click: handlers.onOpenAgiCode }]),
    ...(hosted === null ? [] : [{ label: hosted, click: handlers.onOpen }]),
  ];
  return [
    ...underHeading('Waiting for Approval', sessionItems(activity.pendingApprovals, handlers)),
    ...underHeading('Running', running),
    {
      label: 'Stop All Agents…',
      enabled: running.length > 0,
      click: handlers.onStopAll,
    },
    ...(activity.screenTakenOver
      ? [{ label: 'Hand Back Screen Control', click: handlers.onHandBackScreen }]
      : []),
    ...(activity.computerUseGranted
      ? [
          {
            label: 'Stop Computer Use and Revoke Access…',
            click: handlers.onRevokeComputerUse,
          },
        ]
      : []),
    { type: 'separator' },
  ];
}

function buildMenu(handlers: TrayHandlers): Electron.Menu {
  const shortcuts = shortcutsInForce();
  return Menu.buildFromTemplate([
    { label: `Open ${PRODUCT_NAMES.desktop}`, click: handlers.onOpen },
    { label: 'New Chat', click: handlers.onNewChat },
    { type: 'separator' },
    ...activityItems(handlers),
    {
      label: SHORTCUT_LABELS.quickAskShortcut,
      accelerator: shortcuts.quickAskShortcut,
      registerAccelerator: false,
      click: handlers.onQuickAsk,
    },
    {
      label: SHORTCUT_LABELS.screenshotShortcut,
      accelerator: shortcuts.screenshotShortcut,
      registerAccelerator: false,
      click: handlers.onScreenshot,
    },
    {
      label: SHORTCUT_LABELS.windowShotShortcut,
      accelerator: shortcuts.windowShotShortcut,
      registerAccelerator: false,
      click: handlers.onWindowShot,
    },
    {
      label: SHORTCUT_LABELS.voiceShortcut,
      accelerator: shortcuts.voiceShortcut,
      registerAccelerator: false,
      click: handlers.onVoice,
    },
    {
      label: SHORTCUT_LABELS.voiceNewChatShortcut,
      accelerator: shortcuts.voiceNewChatShortcut,
      registerAccelerator: false,
      click: handlers.onVoiceNewChat,
    },
    ...(handlers.quickWriteOn()
      ? [
          {
            label: SHORTCUT_LABELS.pasteLastShortcut,
            accelerator: shortcuts.pasteLastShortcut,
            registerAccelerator: false,
            click: handlers.onPasteLast,
          },
        ]
      : []),
    { type: 'separator' },
    {
      label: 'Shortcuts',
      submenu: shortcutSubmenu(shortcuts, handlers),
    },
    { type: 'separator' },
    { label: 'Check for Updates…', click: handlers.onCheckForUpdates },
    { type: 'separator' },
    { label: `Quit ${PRODUCT_NAMES.desktop}`, click: () => app.quit() },
  ]);
}

export function createTray(handlers: TrayHandlers): Tray {
  if (tray && !tray.isDestroyed()) return tray;

  tray = new Tray(trayImage());
  tray.setToolTip(`${PRODUCT_NAMES.desktop}`);
  tray.setContextMenu(buildMenu(handlers));

  if (process.platform !== 'darwin') {
    tray.on('click', handlers.onOpen);
  }

  return tray;
}

export function refreshTrayMenu(handlers: TrayHandlers): void {
  if (tray && !tray.isDestroyed()) tray.setContextMenu(buildMenu(handlers));
}

export function hasTray(): boolean {
  return tray !== null && !tray.isDestroyed();
}

export function destroyTray(): void {
  if (tray && !tray.isDestroyed()) tray.destroy();
  tray = null;
}
