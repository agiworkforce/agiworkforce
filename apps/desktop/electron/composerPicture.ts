import type { BrowserWindow } from 'electron';
import { showsTrustedPage } from './permissionPolicy';

/**
 * Hands the focused composer a picture as the paste it already takes, without
 * the clipboard: every app can read that, and whatever the person copied stays.
 * A composer that takes the picture cancels the event, which is the answer.
 */
function pastePictureScript(png: Buffer): string {
  return `(() => {
  const bytes = Uint8Array.from(atob('${png.toString('base64')}'), (char) => char.charCodeAt(0));
  const clipboardData = new DataTransfer();
  clipboardData.items.add(new File([bytes], 'image.png', { type: 'image/png' }));
  const paste = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true });
  return !(document.activeElement ?? document.body).dispatchEvent(paste);
})()`;
}

/** Whether the composer took the picture. Focus it first. A page of another site gets nothing. */
export async function pastePicture(win: BrowserWindow, png: Buffer): Promise<boolean> {
  if (win.isDestroyed() || !showsTrustedPage(win.webContents)) return false;
  try {
    return (await win.webContents.executeJavaScript(pastePictureScript(png), true)) === true;
  } catch (error) {
    console.warn('[composer] the picture could not be handed over:', error);
    return false;
  }
}
