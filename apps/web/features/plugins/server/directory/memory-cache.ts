import 'server-only';

import { deploymentId } from '@/lib/server/hosting';
import { cachedPublicText } from '@/lib/server/public-text-cache';
import {
  cachedRenderInput,
  RENDER_CACHE_SECONDS,
  RENDER_CACHE_TAGS,
} from '@/lib/server/render-cache';
import { readPluginSnapshotRecords, readPluginSnapshotStamp } from './snapshot-cache';
import type { PluginDirectoryEntry } from './types';

interface CachedDirectory {
  readonly stamp: number;
  readonly records: readonly PluginDirectoryEntry[];
  readonly byKey: ReadonlyMap<string, PluginDirectoryEntry>;
}

const EMPTY: Omit<CachedDirectory, 'stamp'> = { records: [], byKey: new Map() };

let cached: CachedDirectory | null = null;

function index(records: readonly PluginDirectoryEntry[]): Map<string, PluginDirectoryEntry> {
  const byKey = new Map<string, PluginDirectoryEntry>();
  for (const record of records) {
    byKey.set(record.id, record);
    if (!byKey.has(record.slug)) byKey.set(record.slug, record);
  }
  return byKey;
}

/** Which snapshot is current, for pages anyone can open. The refresh job drops it as it writes. */
const readPublicStamp = cachedRenderInput(readPluginSnapshotStamp, {
  keyParts: ['plugin-directory', 'stamp', deploymentId() ?? 'local'],
  tags: [RENDER_CACHE_TAGS.pluginDirectory],
  revalidate: RENDER_CACHE_SECONDS.publishedList,
});

const readStoredSnapshot = cachedPublicText(async (_stamp) => {
  const records = await readPluginSnapshotRecords();
  return records ? JSON.stringify(records) : null;
}, 'plugin-directory-records');

async function load(stamp: number | null): Promise<Omit<CachedDirectory, 'stamp'>> {
  if (stamp === null) {
    cached = null;
    return EMPTY;
  }
  if (cached && cached.stamp === stamp) return cached;
  const stored = await readStoredSnapshot(stamp);
  const records = stored ? (JSON.parse(stored) as PluginDirectoryEntry[]) : [];
  cached = { stamp, records, byKey: index(records) };
  return cached;
}

export async function getPluginDirectoryRecords(): Promise<readonly PluginDirectoryEntry[]> {
  return (await load(await readPluginSnapshotStamp())).records;
}

export async function findPluginDirectoryRecord(
  idOrSlug: string,
): Promise<PluginDirectoryEntry | null> {
  return (await load(await readPluginSnapshotStamp())).byKey.get(idOrSlug) ?? null;
}

/** For a public page: no database read while the last one still stands. */
export async function findPublicPluginDirectoryRecord(
  idOrSlug: string,
): Promise<PluginDirectoryEntry | null> {
  return (await load(await readPublicStamp())).byKey.get(idOrSlug) ?? null;
}
