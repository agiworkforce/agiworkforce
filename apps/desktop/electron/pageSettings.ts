import type { BrowserWindow } from 'electron';
import {
  HOST_OPEN_SETTINGS_EVENT,
  HOST_SETTINGS_HASH,
  HOST_SETTINGS_PANE_ID,
} from '@agiworkforce/local-runtime-contract';
import { isSignedInProductPage } from './windowPolicy';

const SETTINGS_WAIT_MS = 3_000;
const SETTINGS_POLL_MS = 50;

/**
 * Asks the page, which knows whether it is on its way to another one. A page that
 * is older than this shell, or has only just loaded, does not answer: its address
 * is changed the way its own menu does, so neither the page nor its history moves.
 * A window of the page shows that it was followed; it can take a moment after a
 * page has loaded, and longer on a slow connection. A page that takes the address
 * away again has followed it too: it could not fetch its Settings and says so
 * itself. Settings that is open already stays on the section it shows.
 */
const OPEN_SETTINGS_SCRIPT = `(async () => {
  if (document.getElementById(${JSON.stringify(HOST_SETTINGS_PANE_ID)})) return true;
  if (!dispatchEvent(new Event(${JSON.stringify(HOST_OPEN_SETTINGS_EVENT)}, { cancelable: true }))) return true;
  const address = location.pathname + location.search;
  const before = location.hash;
  history.replaceState(null, '', address + ${JSON.stringify(HOST_SETTINGS_HASH)});
  dispatchEvent(new HashChangeEvent('hashchange'));
  for (const end = Date.now() + ${SETTINGS_WAIT_MS}; Date.now() < end; ) {
    if (document.querySelector('[role="dialog"]')) return true;
    if (location.hash !== ${JSON.stringify(HOST_SETTINGS_HASH)}) return true;
    await new Promise((resolve) => setTimeout(resolve, ${SETTINGS_POLL_MS}));
  }
  history.replaceState(null, '', address + before);
  return false;
})()`;

const SETTINGS_OPEN_SCRIPT = `document.getElementById(${JSON.stringify(HOST_SETTINGS_PANE_ID)}) !== null`;

/** Whether Settings lies over the page, whose message box takes no words until it closes. */
export async function settingsAreOverPage(win: BrowserWindow): Promise<boolean> {
  const open: unknown = await win.webContents
    .executeJavaScript(SETTINGS_OPEN_SCRIPT, true)
    .catch(() => false);
  return open === true;
}

/** False when the page in the window has no Settings to open over itself. */
export async function openSettingsOverPage(win: BrowserWindow): Promise<boolean> {
  if (win.isDestroyed()) return true;
  try {
    return (await win.webContents.executeJavaScript(OPEN_SETTINGS_SCRIPT, true)) === true;
  } catch (error) {
    console.warn('[settings] the page could not open them:', error);
    return false;
  }
}

/**
 * Where Settings opens in a window that shows no page to open it over. A screen
 * that tries an address again keeps that address: Settings opens over its page
 * once that is there.
 */
export function settingsAddress(retryUrl: string | null, appOrigin: string): string {
  if (retryUrl === null || !isSignedInProductPage(retryUrl, appOrigin)) {
    return `${appOrigin}/settings`;
  }
  const url = new URL(retryUrl);
  if (!url.hash.startsWith('#settings/')) url.hash = HOST_SETTINGS_HASH;
  return url.toString();
}
