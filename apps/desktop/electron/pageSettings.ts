import type { BrowserWindow } from 'electron';
import { HOST_SETTINGS_HASH, HOST_SETTINGS_PANE_ID } from '@agiworkforce/local-runtime-contract';

const SETTINGS_WAIT_MS = 3_000;
const SETTINGS_POLL_MS = 50;

/**
 * Changes the address the way the page does when its own menu opens Settings, so
 * neither the page nor its history moves. A window of the page shows that it was
 * followed; it can take a moment after a page has loaded, and longer on a slow
 * connection. A page that takes the address away again has followed it too: it
 * could not fetch its Settings and says so itself. Settings that is open already
 * stays on the section it shows.
 */
const OPEN_SETTINGS_SCRIPT = `(async () => {
  if (document.getElementById(${JSON.stringify(HOST_SETTINGS_PANE_ID)})) return true;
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
