import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { app, globalShortcut } from 'electron';
import { readImagePng } from './runtime/clipboardService';

export type PickedArea =
  | { kind: 'picture'; png: Buffer }
  | { kind: 'whole-display' }
  | { kind: 'cancelled' }
  /** The picker saved nothing, and a picture that was not there before is on the clipboard. */
  | { kind: 'clipboard-changed' };

const SCREENCAPTURE = '/usr/sbin/screencapture';
const WHOLE_DISPLAY_KEY = 'Return';

async function pictureIn(file: string): Promise<Buffer | null> {
  try {
    const png = await readFile(file);
    return png.length > 0 ? png : null;
  } catch {
    return null;
  }
}

/** The copied picture, null for none, or undefined when the clipboard could not be read. */
async function copiedPicture(): Promise<Buffer | null | undefined> {
  try {
    return await readImagePng();
  } catch (error) {
    console.warn('[screenshot] the clipboard could not be read:', error);
    return undefined;
  }
}

/**
 * With Control held, the picker sends the picture to the clipboard and writes no
 * file. Nothing it leaves behind tells that from Escape and a copy another program
 * made meanwhile, so the picture is never taken from there, and the clipboard is
 * left as it is.
 */
async function withoutFile(before: Buffer | null | undefined): Promise<PickedArea> {
  const now = await copiedPicture();
  if (before === undefined || !now || before?.equals(now)) return { kind: 'cancelled' };
  return { kind: 'clipboard-changed' };
}

/**
 * Lets the person drag an area or, after Space, click a window, with the picker
 * macOS has for it. That picker knows Escape but no key for the whole display,
 * so Return is held for as long as it is open. Elsewhere there is no picker to
 * borrow and the whole display is taken.
 */
export async function pickScreenArea(): Promise<PickedArea> {
  if (process.platform !== 'darwin') return { kind: 'whole-display' };

  const before = await copiedPicture();
  const folder = await mkdtemp(path.join(os.tmpdir(), 'agi-capture-'));
  const file = path.join(folder, 'capture.png');
  const picker = spawn(SCREENCAPTURE, ['-i', '-x', file], { stdio: 'ignore' });
  let wholeDisplay = false;
  const leaveNothing = (): void => {
    picker.kill();
    rmSync(folder, { recursive: true, force: true });
  };
  app.once('will-quit', leaveNothing);

  try {
    const closed = new Promise<boolean>((resolve) => {
      picker.once('error', (error) => {
        console.warn('[screenshot] the area picker did not start:', error);
        resolve(false);
      });
      picker.once('close', () => resolve(true));
    });
    const held = globalShortcut.register(WHOLE_DISPLAY_KEY, () => {
      wholeDisplay = true;
      picker.kill();
    });
    if (!held) console.warn('[screenshot] Return is taken, so only an area can be picked.');
    const started = await closed;
    if (held) globalShortcut.unregister(WHOLE_DISPLAY_KEY);
    if (wholeDisplay || !started) return { kind: 'whole-display' };
    const png = await pictureIn(file);
    return png === null ? await withoutFile(before) : { kind: 'picture', png };
  } finally {
    app.off('will-quit', leaveNothing);
    rmSync(folder, { recursive: true, force: true });
  }
}
