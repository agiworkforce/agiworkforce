import type { BrowserWindow } from 'electron';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import type { BrowserChatHandoff } from './browser/bridgeServer';
import { focusPageComposer } from './composerFocus';
import { pastePicture } from './composerPicture';
import { showsTrustedPage } from './permissionPolicy';

const COMPOSER_SETTLE_MS = 250;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function selectionDraft(text: string, url: string): string {
  const quoted = text
    .split(/\r?\n/)
    .map((line) => `> ${line}`)
    .join('\n');
  return `${quoted}\n\nSource: ${url}\n\n`;
}

export async function deliverBrowserHandoff(
  win: BrowserWindow | null,
  handoff: BrowserChatHandoff,
): Promise<void> {
  if (!win || win.isDestroyed()) {
    throw new Error(`${PRODUCT_NAMES.desktop} has no window open. Open it, then try again.`);
  }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  win.webContents.focus();
  await delay(COMPOSER_SETTLE_MS);
  const showsChat = (): boolean => !win.isDestroyed() && showsTrustedPage(win.webContents);
  if (!showsChat() || !(await focusPageComposer(win)) || !showsChat()) {
    throw new Error(
      `No chat is open in ${PRODUCT_NAMES.desktop}. Open a chat there, then try again.`,
    );
  }
  if (handoff.kind === 'selection') {
    await win.webContents.insertText(selectionDraft(handoff.text, handoff.url));
    return;
  }
  if (!(await pastePicture(win, handoff.png))) {
    throw new Error(
      `The chat open in ${PRODUCT_NAMES.desktop} did not take the picture. Check that it accepts files, then try again.`,
    );
  }
}
