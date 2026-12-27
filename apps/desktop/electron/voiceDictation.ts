import { Notification, type BrowserWindow, type WebContents } from 'electron';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { recordDesktopEvent } from './runtime/desktopTelemetryService';
import { createNativeNotification } from './runtime/nativeSurface';
import { focusPageComposer } from './composerFocus';
import { DICTATION_ACTIVE_ATTRIBUTE } from '@agiworkforce/local-runtime-contract';
import { ELECTRON_IPC_CHANNELS } from '../src/lib/tauri-electron/bridgeContract';
import { isQuickAskVisible, quickAskPanel, surfaceQuickAsk } from './quickAsk';

const COMPOSER_SETTLE_MS = 120;
const HEARD_WAIT_MS = 1_000;
const PAGE_POLL_MS = 150;
const PAGE_WAIT_MS = 5_000;
const PRESS_LIMIT_MS = 20_000;
const DICTATING_SCRIPT = `document.querySelector('[${DICTATION_ACTIVE_ATTRIBUTE}]') !== null`;
const OPENING_TITLE = `Opening ${PRODUCT_NAMES.desktop}`;
const OPENING_BODY = 'Press the dictation shortcut again once the window is open.';
const NOT_STARTED_TITLE = 'Dictation did not start';
const NOT_STARTED_BODY = `Open a chat in ${PRODUCT_NAMES.desktop}, then press the shortcut again.`;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function notify(title: string, body: string): void {
  if (!Notification.isSupported()) {
    console.warn(`[dictation] ${title}: ${body}`);
    return;
  }
  createNativeNotification({ title, body }).show();
}

function isLive(win: BrowserWindow | null): win is BrowserWindow {
  return Boolean(win && !win.isDestroyed());
}

/**
 * Where a global dictation press lands. Quick Ask wins while it is up because
 * it is the surface the user is looking at; otherwise a visible main window
 * takes it, and a hidden one falls back to whatever Quick Ask raises today.
 */
export function dictationTarget(mainWindow: BrowserWindow | null): BrowserWindow | null {
  if (isQuickAskVisible()) {
    const panel = quickAskPanel();
    if (isLive(panel)) return panel;
  }
  if (isLive(mainWindow) && mainWindow.isVisible() && !mainWindow.isMinimized()) {
    mainWindow.focus();
    mainWindow.webContents.focus();
    return mainWindow;
  }
  return surfaceQuickAsk();
}

/**
 * Whether the page is taking a dictation now. Its message box is hidden then,
 * so a press that ends one cannot go by whether the box takes the focus.
 */
async function pageIsDictating(win: BrowserWindow): Promise<boolean> {
  try {
    return (await win.webContents.executeJavaScript(DICTATING_SCRIPT, true)) === true;
  } catch {
    return false;
  }
}

/** Sends the press, and answers whether a page listening for it was there. */
function sendToggle(contents: WebContents): Promise<boolean> {
  return new Promise((resolve) => {
    const settle = (heard: boolean): void => {
      clearTimeout(timer);
      contents.ipc.removeListener(ELECTRON_IPC_CHANNELS.voiceHeard, onHeard);
      resolve(heard);
    };
    const onHeard = (): void => settle(true);
    const timer = setTimeout(() => settle(false), HEARD_WAIT_MS);
    contents.ipc.once(ELECTRON_IPC_CHANNELS.voiceHeard, onHeard);
    contents.send(ELECTRON_IPC_CHANNELS.voiceHotkey);
  });
}

/**
 * Starts or ends dictation in one window. The composer is focused first and
 * the page starts its own capture, which keeps one dictation implementation
 * rather than a second one here. A page that is still loading is asked again
 * until `waitMs` runs out.
 */
async function pressIn(win: BrowserWindow, waitMs: number): Promise<boolean> {
  const end = Date.now() + waitMs;
  let sent = false;
  while (isLive(win)) {
    const dictating = await pageIsDictating(win);
    if (dictating && sent) return true;
    if (dictating && isLive(win)) return sendToggle(win.webContents);
    if (await focusPageComposer(win)) {
      await delay(COMPOSER_SETTLE_MS);
      if (!isLive(win)) return false;
      sent = true;
      if (await sendToggle(win.webContents)) return true;
    }
    if (Date.now() >= end) return false;
    await delay(PAGE_POLL_MS);
  }
  return false;
}

let busyUntil = 0;

/** One press at a time: a second one while a page loads would end what the first starts. */
async function onePress(run: () => Promise<boolean>): Promise<boolean> {
  if (Date.now() < busyUntil) return false;
  busyUntil = Date.now() + PRESS_LIMIT_MS;
  try {
    if (await run()) {
      recordDesktopEvent({ domain: 'voice_shortcut', outcome: 'ok' });
      return true;
    }
    recordDesktopEvent({ domain: 'voice_shortcut', outcome: 'failed', cause: 'not_configured' });
    notify(NOT_STARTED_TITLE, NOT_STARTED_BODY);
    return false;
  } finally {
    busyUntil = 0;
  }
}

/**
 * The main window and Quick Ask both attach the preload, so the press reaches
 * a receiver in either. A page of the main window without a message box hands
 * the press on to Quick Ask. When nothing could be raised, the press opens the
 * main window and says to press again rather than sending into a document
 * still loading. Answers whether a page took the press.
 */
export async function toggleGlobalDictation(
  mainWindow: BrowserWindow | null,
  openMainWindow: () => void,
): Promise<boolean> {
  const target = dictationTarget(mainWindow);
  if (!isLive(target)) {
    openMainWindow();
    recordDesktopEvent({ domain: 'voice_shortcut', outcome: 'refused', cause: 'not_configured' });
    notify(OPENING_TITLE, OPENING_BODY);
    return false;
  }

  return onePress(async () => {
    if (target !== mainWindow) return pressIn(target, PAGE_WAIT_MS);
    if (await pressIn(target, 0)) return true;
    const panel = surfaceQuickAsk();
    return isLive(panel) && pressIn(panel, PAGE_WAIT_MS);
  });
}

/** Starts dictating in a new chat, or ends the dictation the main window is taking. */
export async function dictateNewChat(
  mainWindow: BrowserWindow | null,
  openNewChat: () => Promise<BrowserWindow | null>,
): Promise<void> {
  await onePress(async () => {
    if (isLive(mainWindow) && (await pageIsDictating(mainWindow))) return pressIn(mainWindow, 0);
    const win = await openNewChat();
    return isLive(win) && pressIn(win, PAGE_WAIT_MS);
  });
}
