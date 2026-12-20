import {
  cacheDirectory,
  deleteAsync,
  makeDirectoryAsync,
  readDirectoryAsync,
} from 'expo-file-system/legacy';

/**
 * expo-image-picker and expo-document-picker copy every pick into these
 * folders of the app cache on both iOS and Android, and nothing removes them,
 * so a signed-out person's photos and documents would stay on the device.
 * AttachmentCopies holds the app's own copies of picked and pasted images.
 */
const ATTACHMENT_COPY_FOLDER = 'AttachmentCopies/';
const PICKER_CACHE_FOLDERS = ['ImagePicker/', 'DocumentPicker/', ATTACHMENT_COPY_FOLDER] as const;

/** Copies earlier builds wrote straight into the cache root. */
const ROOT_COPY_NAME = /^(?:attachment|pasted)-\d+(?:-\d+)?\.[a-z0-9]+$/i;

/** Where a stripped or pasted image is written, so sign-out can find it. */
export async function attachmentCopyUri(fileName: string): Promise<string | null> {
  if (!cacheDirectory) return null;
  const folder = `${cacheDirectory}${ATTACHMENT_COPY_FOLDER}`;
  await makeDirectoryAsync(folder, { intermediates: true });
  return `${folder}${fileName}`;
}

function pickerFolders(): string[] {
  return cacheDirectory ? PICKER_CACHE_FOLDERS.map((folder) => `${cacheDirectory}${folder}`) : [];
}

function localPath(uri: string): string | null {
  if (!uri.startsWith('file://')) return null;
  try {
    return decodeURIComponent(uri.slice('file://'.length)).replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function pickerFolderOf(uri: string): string | null {
  const path = localPath(uri);
  if (!path) return null;
  for (const folder of pickerFolders()) {
    const root = localPath(folder);
    if (root && path.startsWith(`${root}/`) && !path.slice(root.length + 1).includes('..')) {
      return folder;
    }
  }
  return null;
}

function isRootCopy(uri: string): boolean {
  const path = localPath(uri);
  const root = cacheDirectory ? localPath(cacheDirectory) : null;
  if (!path || !root || !path.startsWith(`${root}/`)) return false;
  return ROOT_COPY_NAME.test(path.slice(root.length + 1));
}

/** Removes one picker copy once nothing needs it: it was uploaded, sent or discarded. */
export async function discardPickerCopy(uri: string | undefined): Promise<void> {
  if (!uri || (!pickerFolderOf(uri) && !isRootCopy(uri))) return;
  await deleteAsync(uri, { idempotent: true });
}

/**
 * Removes every picker copy except those a kept draft still points at, for
 * sign-out, an account switch and account deletion.
 */
export async function clearPickerCopies(keep: Iterable<string> = []): Promise<void> {
  const kept = new Set<string>();
  for (const uri of keep) {
    const path = localPath(uri);
    if (path && (pickerFolderOf(uri) || isRootCopy(uri))) kept.add(path);
  }
  if (cacheDirectory) {
    let rootEntries: string[] = [];
    try {
      rootEntries = await readDirectoryAsync(cacheDirectory);
    } catch {
      rootEntries = [];
    }
    const root = localPath(cacheDirectory) ?? '';
    for (const entry of rootEntries) {
      if (!ROOT_COPY_NAME.test(entry) || kept.has(`${root}/${entry}`)) continue;
      await deleteAsync(`${cacheDirectory}${entry}`, { idempotent: true });
    }
  }
  for (const folder of pickerFolders()) {
    let entries: string[];
    try {
      entries = await readDirectoryAsync(folder);
    } catch {
      continue;
    }
    const root = localPath(folder) ?? '';
    const keepsAny = entries.some((entry) =>
      [...kept].some((path) => path === `${root}/${entry}` || path.startsWith(`${root}/${entry}/`)),
    );
    if (!keepsAny) {
      await deleteAsync(folder, { idempotent: true });
      continue;
    }
    for (const entry of entries) {
      const entryPath = `${root}/${entry}`;
      const holdsKept = [...kept].some(
        (path) => path === entryPath || path.startsWith(`${entryPath}/`),
      );
      if (!holdsKept) await deleteAsync(`${folder}${entry}`, { idempotent: true });
    }
  }
}
