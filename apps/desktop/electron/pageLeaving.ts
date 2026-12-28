import type { BrowserWindow } from 'electron';
import { HOST_PAGE_LEAVING_EVENT } from '@agiworkforce/local-runtime-contract';
import { showsTrustedPage } from './permissionPolicy';

const SAVE_WAIT_MS = 3_000;

const PAGE_LEAVING_SCRIPT = `(async () => {
  const work = [];
  const waitUntil = (promise) => work.push(promise);
  dispatchEvent(new CustomEvent(${JSON.stringify(HOST_PAGE_LEAVING_EVENT)}, { detail: { waitUntil } }));
  await Promise.allSettled(work);
})()`;

/** A page still on its way has no name to save, and one that does not answer in time holds nothing up. */
async function letPageSaveName(win: BrowserWindow): Promise<void> {
  if (!showsTrustedPage(win.webContents) || win.webContents.isLoadingMainFrame()) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLate = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, SAVE_WAIT_MS);
  });
  try {
    await Promise.race([win.webContents.executeJavaScript(PAGE_LEAVING_SCRIPT, true), tooLate]);
  } catch (error) {
    console.warn('[page] it could not save a chat name before leaving:', error);
  } finally {
    clearTimeout(timer);
  }
}

/** Loads a new chat over the page, once the page has saved the chat name that is being written. */
export async function loadNewChatOver(win: BrowserWindow, address: () => string): Promise<void> {
  await letPageSaveName(win);
  if (win.isDestroyed()) return;
  await win.loadURL(address()).catch(() => undefined);
}
