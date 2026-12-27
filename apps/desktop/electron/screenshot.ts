import {
  BrowserWindow,
  clipboard,
  ClipboardItem,
  desktopCapturer,
  Notification,
  screen,
  systemPreferences,
} from 'electron';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { pickScreenArea, type PickedArea } from './areaPicker';
import { focusPageComposer } from './composerFocus';
import { pastePicture } from './composerPicture';
import { showsTrustedPage } from './permissionPolicy';
import { createNativeNotification, showNativeMessage } from './runtime/nativeSurface';
import { pickSourceForDisplay } from './garnishCore';
import { physicalCaptureSize } from './runtime/computerUseProtocol';
import { hideQuickAsk, isQuickAskVisible, quickAskPanel, surfaceQuickAsk } from './quickAsk';

const HIDE_SETTLE_MS = 300;
const PASTE_DELAY_MS = 250;

let explainedScreenPermission = false;
let capturing = false;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function notify(title: string, body: string): void {
  if (!Notification.isSupported()) {
    console.warn(`[screenshot] ${title}: ${body}`);
    return;
  }
  createNativeNotification({ title, body }).show();
}

function warnIfScreenCaptureBlocked(): boolean {
  if (process.platform !== 'darwin') return false;
  const status = systemPreferences.getMediaAccessStatus('screen');
  if (status !== 'denied' && status !== 'restricted') return false;
  if (explainedScreenPermission) return true;
  explainedScreenPermission = true;
  void showNativeMessage(null, {
    type: 'info',
    title: 'Screen recording permission needed',
    message: `${PRODUCT_NAMES.desktop} needs permission to capture your screen.`,
    detail: `Open System Settings > Privacy & Security > Screen & System Audio Recording and enable ${PRODUCT_NAMES.desktop}, then relaunch the app. macOS only applies the change after a relaunch.`,
    buttons: ['OK'],
  });
  return true;
}

interface PasteDestination {
  webContentsId: number;
  url: string;
}

function pasteDestinationOf(win: BrowserWindow | null): PasteDestination | null {
  if (!win || win.isDestroyed() || !showsTrustedPage(win.webContents)) return null;
  return { webContentsId: win.webContents.id, url: win.webContents.getURL() };
}

function isPasteDestination(win: BrowserWindow, destination: PasteDestination): boolean {
  return (
    !win.isDestroyed() &&
    !win.webContents.isLoading() &&
    showsTrustedPage(win.webContents) &&
    win.webContents.id === destination.webContentsId &&
    win.webContents.getURL() === destination.url
  );
}

async function leaveOnClipboard(png: Buffer): Promise<void> {
  await clipboard.write([
    new ClipboardItem({
      'image/png': new Blob([new Uint8Array(png)], { type: 'image/png' }),
    }),
  ]);
}

/** Attaches the picture, or leaves it on the clipboard and says that it is there. */
async function attachToChat(
  win: BrowserWindow | null,
  destination: PasteDestination | null,
  png: Buffer,
): Promise<void> {
  if (!win || win.isDestroyed()) {
    await leaveOnClipboard(png);
    notify('Screenshot copied', 'The chat window is closed, so the image is on your clipboard.');
    return;
  }

  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  win.webContents.focus();
  await delay(PASTE_DELAY_MS);

  if (
    destination !== null &&
    isPasteDestination(win, destination) &&
    (await focusPageComposer(win)) &&
    isPasteDestination(win, destination) &&
    (await pastePicture(win, png))
  ) {
    return;
  }
  await leaveOnClipboard(png);
  notify(
    'Screenshot copied to clipboard',
    'The chat composer was not ready or the chat changed, so the image was not attached. Press paste in the composer to add it.',
  );
}

export async function captureWindowToChat(
  chatWindow: BrowserWindow | null,
  frontWindowId: () => Promise<number | null>,
): Promise<void> {
  if (capturing) return;
  capturing = true;

  const chat = isQuickAskVisible() ? quickAskPanel() : chatWindow;
  const destination = pasteDestinationOf(chat);

  try {
    warnIfScreenCaptureBlocked();
    const windowId = await frontWindowId();
    if (windowId === null) {
      notify('Window capture failed', 'No other app window is in front to capture.');
      return;
    }
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const sources = await desktopCapturer.getSources({
      types: ['window'],
      thumbnailSize: physicalCaptureSize(display),
    });
    const source = sources.find((candidate) => candidate.id.startsWith(`window:${windowId}:`));
    if (!source || source.thumbnail.isEmpty()) {
      notify(
        'Window capture failed',
        `That window could not be captured. Check Screen & System Audio Recording permission for ${PRODUCT_NAMES.desktop}, then relaunch.`,
      );
      return;
    }
    await attachToChat(chat, destination, source.thumbnail.toPNG());
  } catch (error) {
    console.error('[screenshot] window capture failed:', error);
    notify('Window capture failed', 'The window in front could not be captured.');
  } finally {
    capturing = false;
  }
}

async function captureDisplay(): Promise<Buffer | null> {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: physicalCaptureSize(display),
  });
  const source = pickSourceForDisplay(sources, display.id);
  if (source && !source.thumbnail.isEmpty()) return source.thumbnail.toPNG();
  notify(
    'Screenshot failed',
    process.platform === 'darwin'
      ? `No screen content was available. Check Screen & System Audio Recording permission for ${PRODUCT_NAMES.desktop}, then relaunch.`
      : 'No screen content was available.',
  );
  return null;
}

/**
 * Shows the window again without taking the person out of the app they are in.
 * macOS shows an inactive window over that app, and `blur` is what puts it at
 * the back.
 */
function giveWindowBack(win: BrowserWindow, wasInFront: boolean): void {
  if (wasInFront) {
    win.show();
    return;
  }
  win.showInactive();
  if (process.platform === 'darwin') win.blur();
}

/**
 * Takes the area, window or display the person picks and attaches it where they
 * were: Quick Ask when it was open, the given window otherwise.
 */
export async function captureToChat(
  chatWindow: BrowserWindow | null,
  pick: () => Promise<PickedArea> = pickScreenArea,
): Promise<void> {
  if (capturing) return;
  capturing = true;

  const fromQuickAsk = isQuickAskVisible();
  const destination = pasteDestinationOf(fromQuickAsk ? quickAskPanel() : chatWindow);
  let quickAskIsBack = false;
  const backTo = (): BrowserWindow | null => {
    if (!fromQuickAsk) return chatWindow;
    quickAskIsBack = true;
    return surfaceQuickAsk();
  };
  const hidChat = Boolean(
    !fromQuickAsk && chatWindow && !chatWindow.isDestroyed() && chatWindow.isVisible(),
  );

  const wasInFront = BrowserWindow.getFocusedWindow() !== null;

  try {
    // Without the permission the picker would show the wallpaper alone; asking
    // for the display is what makes macOS ask the person.
    const blocked = warnIfScreenCaptureBlocked();
    if (fromQuickAsk) hideQuickAsk();
    if (hidChat) chatWindow?.hide();
    await delay(HIDE_SETTLE_MS);

    const picked: PickedArea = blocked ? { kind: 'whole-display' } : await pick();
    if (picked.kind === 'whole-display') await delay(HIDE_SETTLE_MS);
    const png =
      picked.kind === 'picture'
        ? picked.png
        : picked.kind === 'whole-display'
          ? await captureDisplay()
          : null;
    if (png !== null) {
      await attachToChat(backTo(), destination, png);
    }
    if (picked.kind === 'clipboard-changed') {
      notify(
        'Nothing was attached',
        'There is a new picture on your clipboard. With Control held, macOS puts a capture there and gives it to no app. To add it to the chat, paste it in the composer.',
      );
    }
  } catch (error) {
    console.error('[screenshot] capture failed:', error);
    notify('Screenshot failed', 'The screen could not be captured.');
  } finally {
    if (hidChat && chatWindow && !chatWindow.isDestroyed() && !chatWindow.isVisible()) {
      giveWindowBack(chatWindow, wasInFront);
    }
    if (fromQuickAsk && !quickAskIsBack) surfaceQuickAsk();
    capturing = false;
  }
}
