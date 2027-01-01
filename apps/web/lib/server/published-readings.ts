import 'server-only';

import { loadPluginCatalog } from '@/features/plugins/server/registry-source';
import { findPublicPluginDirectoryRecord } from '@/features/plugins/server/directory/memory-cache';
import {
  getDirectoryIconUrl,
  getPublicSnapshotView,
} from '@/lib/connectors/directory/memory-cache';
import { renewShownLevers } from '@/lib/feature-flags/platform-levers';
import { logger } from '@/lib/logger';

const NO_SUCH_ENTRY = 'no-such-entry';
const RENEWAL_TIMEOUT_MS = 15_000;

/**
 * Takes this hour's reading of everything the public pages answer from, while the
 * database is up for the hourly jobs, so that no visit in the rest of the hour has
 * to wake it. A reading that fails is left to the first visit.
 */
export async function renewPublicReadings(): Promise<void> {
  const readings: Record<string, () => Promise<unknown>> = {
    connectors: getPublicSnapshotView,
    connectorIcons: () => getDirectoryIconUrl(NO_SUCH_ENTRY),
    pluginRegistry: loadPluginCatalog,
    pluginDirectory: () => findPublicPluginDirectoryRecord(NO_SUCH_ENTRY),
    levers: renewShownLevers,
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, RENEWAL_TIMEOUT_MS);
  });
  const all = Promise.all(
    Object.entries(readings).map(async ([reading, take]) => {
      try {
        await take();
      } catch (error) {
        logger.warn({ error, reading }, 'A public reading could not be renewed for this hour');
      }
    }),
  );
  await Promise.race([all, timeout]);
  clearTimeout(timer);
}
