import { cacheDirectory, deleteAsync, readDirectoryAsync } from 'expo-file-system/legacy';

/**
 * expo-image-picker and expo-document-picker copy every pick into these
 * folders of the app cache on both iOS and Android, and nothing removes them,
 * so a signed-out person's photos and documents would stay on the device.
 */
const PICKER_CACHE_FOLDERS = ['ImagePicker/', 'DocumentPicker/'] as const;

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

/** Removes one picker copy once nothing needs it: it was uploaded, sent or discarded. */
export async function discardPickerCopy(uri: string | undefined): Promise<void> {
  if (!uri || !pickerFolderOf(uri)) return;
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
    if (path && pickerFolderOf(uri)) kept.add(path);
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
