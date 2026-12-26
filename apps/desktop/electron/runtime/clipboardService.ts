import { clipboard, ClipboardItem, nativeImage } from 'electron';
import {
  MAX_CLIPBOARD_TEXT_LENGTH,
  type ClipboardSnapshot,
} from '@agiworkforce/local-runtime-contract';

const IMAGE_TYPE = 'image/png';

export async function readImagePng(): Promise<Buffer | null> {
  const items = await clipboard.read();
  const item = items.find((entry) => entry.types.includes(IMAGE_TYPE));
  if (!item) return null;
  const blob = (await item.getType(IMAGE_TYPE)) as Blob;
  return Buffer.from(await blob.arrayBuffer());
}

type ClipboardParts = ConstructorParameters<typeof ClipboardItem>[0];

/**
 * Copies everything the clipboard holds and gives the way to put it back. The
 * contents are read here, because an item only fetches them when it is asked.
 */
export async function keepClipboard(): Promise<() => Promise<void>> {
  const kept: ClipboardItem[] = [];
  for (const item of await clipboard.read()) {
    const parts: ClipboardParts = {};
    for (const type of item.types) parts[type] = await item.getType(type);
    if (item.types.length > 0) kept.push(new ClipboardItem(parts));
  }
  return async () => {
    if (kept.length === 0) clipboard.clear();
    else await clipboard.write(kept);
  };
}

/**
 * What the clipboard holds right now, read once. The text is bounded because a
 * clipboard can hold a whole file and the composer has to render whatever
 * comes back.
 */
export async function readClipboard(): Promise<ClipboardSnapshot> {
  const [png, text] = await Promise.all([readImagePng(), clipboard.readText()]);
  const textTruncated = text.length > MAX_CLIPBOARD_TEXT_LENGTH;

  const snapshot: ClipboardSnapshot = { textTruncated };
  if (text !== '') {
    snapshot.text = textTruncated ? text.slice(0, MAX_CLIPBOARD_TEXT_LENGTH) : text;
  }
  if (png && png.length > 0) {
    const size = nativeImage.createFromBuffer(png).getSize();
    snapshot.image = { base64: png.toString('base64'), width: size.width, height: size.height };
  }
  return snapshot;
}
