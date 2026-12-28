import { Notification, app, shell, type DownloadItem, type Session } from 'electron';
import { accessSync, constants, lstatSync, statSync } from 'node:fs';
import path from 'node:path';
import { shownValue } from './runtime/dialogText';
import { createNativeNotification } from './runtime/nativeSurface';

export interface DownloadChoice {
  /** Whether the system's save panel asks for a place for each file. */
  ask: boolean;
  /** The folder to save in without asking; empty is the system's Downloads folder. */
  folder: string;
}

const NAME_SHOWN = { head: 60, tail: 24 };
const UNNAMED = 'download';
const MAX_SAME_NAME = 1_000;

/** Lower case, because the usual disk of a Mac takes two spellings for one file. */
const beingWritten = new Set<string>();

/** Addresses of pictures somebody is saving with Save Image As, until each download starts. */
const chosenToSave = new Set<string>();
const MOST_CHOSEN = 20;

/**
 * Save Image As asks for a place whatever the setting says. A picture a page
 * made itself is downloaded by that page, so only its address tells it apart.
 */
export function askWhereToSave(url: string): void {
  if (chosenToSave.size >= MOST_CHOSEN) chosenToSave.clear();
  chosenToSave.add(url);
}

function isTaken(file: string): boolean {
  if (beingWritten.has(file.toLowerCase())) return true;
  try {
    lstatSync(file);
    return true;
  } catch {
    return false;
  }
}

function canSaveIn(folder: string): boolean {
  try {
    accessSync(folder, constants.W_OK);
    return statSync(folder).isDirectory();
  } catch {
    return false;
  }
}

function freePath(folder: string, filename: string): string | null {
  const base = path.basename(filename);
  const { name, ext } = path.parse(base === '' || base === '..' || base === '.' ? UNNAMED : base);
  for (let count = 0; count < MAX_SAME_NAME; count += 1) {
    const file = path.join(folder, count === 0 ? `${name}${ext}` : `${name} (${count})${ext}`);
    if (!isTaken(file)) return file;
  }
  return null;
}

function notify(title: string, body: string, onClick?: () => void): void {
  if (!Notification.isSupported()) return;
  const notification = createNativeNotification({ title, body });
  if (onClick) notification.on('click', onClick);
  notification.show();
}

function reportEnd(item: DownloadItem, file: string): void {
  const name = shownValue(path.basename(file), NAME_SHOWN);
  let cutOff = false;
  item.on('updated', (_event, state) => {
    if (state !== 'interrupted' || cutOff) return;
    cutOff = true;
    item.cancel();
  });
  item.once('done', (_event, state) => {
    beingWritten.delete(file.toLowerCase());
    if (state === 'completed') {
      const folder = shownValue(path.basename(path.dirname(file)), NAME_SHOWN);
      notify('Download saved', `${name} is in ${folder}.`, () => shell.showItemInFolder(file));
    } else if (cutOff || state === 'interrupted') {
      notify('Download failed', `${name} was cut off, so it was not saved.`);
    }
  });
}

/**
 * Where a file goes that a window of this app downloads. The system asks,
 * which is what Electron does by itself, unless the person turned that off.
 * It also asks when the chosen folder is gone, and for a download no page
 * started: that one is a person choosing Save As from a menu.
 */
export function followDownloadChoice(session: Session, choice: () => DownloadChoice): void {
  session.on('will-download', (_event, item) => {
    const wasChosen = chosenToSave.delete(item.getURL());
    const { ask, folder } = choice();
    if (ask || wasChosen || item.getInitiatorOrigin() === '') return;
    const target = folder === '' ? app.getPath('downloads') : folder;
    const file = canSaveIn(target) ? freePath(target, item.getFilename()) : null;
    if (file === null) return;
    beingWritten.add(file.toLowerCase());
    item.setSavePath(file);
    reportEnd(item, file);
  });
}
