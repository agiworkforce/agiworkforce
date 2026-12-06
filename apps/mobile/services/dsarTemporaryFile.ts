import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import {
  cacheDirectory,
  deleteAsync,
  getInfoAsync,
  makeDirectoryAsync,
  readDirectoryAsync,
} from 'expo-file-system/legacy';

/**
 * How long a shared export stays on the device on Android, where `shareAsync` resolves when the
 * chooser returns, before the app the person picked has read the file; deleting at that moment
 * leaves that app an empty or missing export. iOS finishes the hand-off before it resolves.
 */
export const DSAR_EXPORT_RETENTION_MS = 15 * 60 * 1000;

// Directories this process is writing, and directories it has handed to the share sheet.
const reservedDirectories = new Set<string>();
const retainedDirectories = new Set<string>();

async function removeDirectory(directory: string): Promise<void> {
  await deleteAsync(directory, { idempotent: true }).catch(() => {});
}

async function removeExports(root: string, keepRetained: boolean): Promise<void> {
  let names: string[];
  try {
    names = await readDirectoryAsync(root);
  } catch {
    return;
  }
  await Promise.all(
    names.map((name) => {
      const directory = `${root}${name}/`;
      if (reservedDirectories.has(directory)) return undefined;
      if (keepRetained && retainedDirectories.has(directory)) return undefined;
      retainedDirectories.delete(directory);
      return removeDirectory(directory);
    }),
  );
}

/**
 * Removes every export that is not being written, retained ones included. Callers that end a
 * person's access to the device's data, such as sign-out or a wipe, run it so a retained export
 * does not outlive the account that asked for it.
 */
export async function purgeDsarTemporaryFiles(): Promise<void> {
  if (!cacheDirectory) return;
  await removeExports(`${cacheDirectory}dsar_exports/`, false);
}

function retainThenRemove(directory: string): void {
  retainedDirectories.add(directory);
  setTimeout(() => {
    void removeDirectory(directory).finally(() => retainedDirectories.delete(directory));
  }, DSAR_EXPORT_RETENTION_MS);
}

export async function withDsarTemporaryFile(
  fileName:
    'agi_data_export.json' | 'agi_cloud_data_export.json' | 'agi_cloud_data_export_partial.json',
  assertActive: () => void,
  handleFile: (uri: string) => Promise<void>,
): Promise<void> {
  assertActive();
  if (!cacheDirectory) throw new Error('Temporary export storage is unavailable.');
  const root = `${cacheDirectory}dsar_exports/`;
  const directory = `${root}${Crypto.randomUUID()}/`;
  if (reservedDirectories.has(directory))
    throw new Error('Could not allocate an export directory.');
  reservedDirectories.add(directory);
  let allocated = false;
  let handedToShareSheet = false;
  try {
    await removeExports(root, true);
    assertActive();
    const rootInfo = await getInfoAsync(root);
    assertActive();
    if (!rootInfo.exists) {
      await makeDirectoryAsync(root, { intermediates: true });
      assertActive();
    }
    const info = await getInfoAsync(directory);
    assertActive();
    if (info.exists) throw new Error('Could not allocate an export directory.');
    await makeDirectoryAsync(directory, { intermediates: false });
    allocated = true;
    assertActive();
    await handleFile(`${directory}${fileName}`);
    handedToShareSheet = true;
  } finally {
    if (allocated && handedToShareSheet && Platform.OS === 'android') {
      retainThenRemove(directory);
    } else if (allocated) {
      // A rejected allocation does not establish ownership of the candidate directory.
      await removeDirectory(directory);
    }
    reservedDirectories.delete(directory);
  }
}
