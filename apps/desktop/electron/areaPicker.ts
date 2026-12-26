import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { app, globalShortcut } from 'electron';
import { keepClipboard, readImagePng } from './runtime/clipboardService';

export type PickedArea =
  | {
      kind: 'picture';
      png: Buffer;
      /** The system put the picture where the person's copy was, and that copy is gone. */
      replacedCopy?: true;
    }
  | { kind: 'whole-display' }
  | { kind: 'cancelled' };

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

interface Copied {
  png: Buffer | null;
  putBack: (() => Promise<void>) | null;
}

async function copiedBefore(): Promise<Copied> {
  try {
    return { png: await readImagePng(), putBack: await keepClipboard() };
  } catch (error) {
    console.warn('[screenshot] the clipboard could not be kept:', error);
    return { png: null, putBack: null };
  }
}

/** With Control held, macOS sends the picture to the clipboard and writes no file. */
async function pictureOnClipboard(before: Copied): Promise<PickedArea> {
  const png = await readImagePng().catch(() => null);
  if (png === null || before.png?.equals(png)) return { kind: 'cancelled' };
  try {
    if (before.putBack === null) return { kind: 'picture', png, replacedCopy: true };
    await before.putBack();
    return { kind: 'picture', png };
  } catch (error) {
    console.warn('[screenshot] the clipboard could not be put back:', error);
    return { kind: 'picture', png, replacedCopy: true };
  }
}

/**
 * Lets the person drag an area or, after Space, click a window, with the picker
 * macOS has for it. That picker knows Escape but no key for the whole display,
 * so Return is held for as long as it is open. Elsewhere there is no picker to
 * borrow and the whole display is taken.
 */
export async function pickScreenArea(): Promise<PickedArea> {
  if (process.platform !== 'darwin') return { kind: 'whole-display' };

  const before = await copiedBefore();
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
    return png === null ? await pictureOnClipboard(before) : { kind: 'picture', png };
  } finally {
    app.off('will-quit', leaveNothing);
    rmSync(folder, { recursive: true, force: true });
  }
}
