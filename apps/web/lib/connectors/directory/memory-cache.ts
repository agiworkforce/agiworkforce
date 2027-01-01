import 'server-only';

import {
  readIconIndex,
  readIconIndexStamp,
  readSnapshotRecords,
  readSnapshotStamp,
  readSyncState,
  encodeStoredJson,
  decodeStoredJson,
  type DirectorySyncState,
} from '@/lib/connectors/directory/snapshot-cache';
import {
  computeDirectoryCounts,
  orderDirectoryRecords,
  withDefaultBadge,
  type DirectoryCounts,
} from '@/lib/connectors/directory/snapshot-view';
import type { DirectoryRecord } from '@/lib/connectors/directory/types';
import { deploymentId } from '@/lib/server/hosting';
import { cachedPublicText } from '@/lib/server/public-text-cache';
import {
  cachedRenderInput,
  RENDER_CACHE_SECONDS,
  RENDER_CACHE_TAGS,
} from '@/lib/server/render-cache';

const readStoredSnapshot = cachedPublicText(async (_stamp) => {
  const records = await readSnapshotRecords();
  return records ? encodeStoredJson(records) : null;
}, 'connector-directory-records');
const readStoredIconIndex = cachedPublicText(async (_stamp) => {
  const index = await readIconIndex();
  return index ? encodeStoredJson(index) : null;
}, 'connector-directory-icon-index');

/** Where the directory stands: which snapshot is current and how far the last refresh came. */
interface DirectoryState {
  readonly stamp: number | null;
  readonly sync: DirectorySyncState;
}

/**
 * The state for pages anyone can open, kept outside Postgres because a crawler
 * that names one connector would otherwise wake it. The refresh job drops it as
 * it writes. Whatever connects, dials or installs reads the store itself.
 */
const readPublicState = cachedRenderInput(
  async (): Promise<DirectoryState> => {
    const [stamp, sync] = await Promise.all([readSnapshotStamp(), readSyncState()]);
    return { stamp, sync };
  },
  {
    keyParts: ['connector-directory', 'state', deploymentId() ?? 'local'],
    tags: [RENDER_CACHE_TAGS.connectorDirectory],
    revalidate: RENDER_CACHE_SECONDS.publishedList,
  },
);

const readPublicIconStamp = cachedRenderInput(readIconIndexStamp, {
  keyParts: ['connector-directory', 'icon-stamp', deploymentId() ?? 'local'],
  tags: [RENDER_CACHE_TAGS.connectorDirectory],
  revalidate: RENDER_CACHE_SECONDS.publishedList,
});

interface CachedSnapshot {
  readonly stamp: number;
  readonly records: readonly DirectoryRecord[];
  readonly counts: DirectoryCounts;
  readonly stored: boolean;
}

const EMPTY_SNAPSHOT: Omit<CachedSnapshot, 'stamp'> = {
  records: [],
  counts: computeDirectoryCounts([]),
  stored: false,
};

let cached: CachedSnapshot | null = null;

interface CachedIconIndex {
  readonly stamp: number;
  readonly index: Readonly<Record<string, string>>;
}

let cachedIconIndex: CachedIconIndex | null = null;

async function loadSnapshot(stamp: number | null): Promise<Omit<CachedSnapshot, 'stamp'>> {
  if (stamp === null) {
    cached = null;
    return EMPTY_SNAPSHOT;
  }
  if (cached && cached.stamp === stamp) return cached;

  const encoded = await readStoredSnapshot(stamp);
  const stored = encoded ? ((await decodeStoredJson(encoded)) as DirectoryRecord[]) : [];
  const records = orderDirectoryRecords(stored.map(withDefaultBadge));
  cached = { stamp, records, counts: computeDirectoryCounts(records), stored: encoded !== null };
  return cached;
}

export async function getSnapshotRecords(): Promise<readonly DirectoryRecord[]> {
  return (await loadSnapshot(await readSnapshotStamp())).records;
}

export interface DirectorySnapshotView {
  readonly records: readonly DirectoryRecord[];
  readonly counts: DirectoryCounts;
  readonly bootstrapComplete: boolean;
  readonly lastSyncAt: string | null;
}

function snapshotView(
  snapshot: Omit<CachedSnapshot, 'stamp'>,
  sync: DirectorySyncState,
): DirectorySnapshotView {
  return {
    records: snapshot.records,
    counts: snapshot.counts,
    bootstrapComplete: snapshot.stored && sync.bootstrapComplete,
    lastSyncAt: sync.lastSyncAt,
  };
}

export async function getSnapshotView(): Promise<DirectorySnapshotView> {
  const [stamp, sync] = await Promise.all([readSnapshotStamp(), readSyncState()]);
  return snapshotView(await loadSnapshot(stamp), sync);
}

/** The directory for a public page: no database read while the last one still stands. */
export async function getPublicSnapshotView(): Promise<DirectorySnapshotView> {
  const { stamp, sync } = await readPublicState();
  return snapshotView(await loadSnapshot(stamp), sync);
}

export async function getDirectoryIconUrl(connectorId: string): Promise<string | null> {
  const stamp = await readPublicIconStamp();
  if (stamp !== null) {
    if (cachedIconIndex?.stamp !== stamp) {
      const encoded = await readStoredIconIndex(stamp);
      const index = encoded ? ((await decodeStoredJson(encoded)) as Record<string, string>) : null;
      cachedIconIndex = index ? { stamp, index } : null;
    }
    if (cachedIconIndex) {
      return Object.hasOwn(cachedIconIndex.index, connectorId)
        ? (cachedIconIndex.index[connectorId] ?? null)
        : null;
    }
  }
  const { records } = await loadSnapshot((await readPublicState()).stamp);
  return records.find((entry) => entry.id === connectorId)?.iconUrl ?? null;
}

export function __resetSnapshotMemoryCacheForTests(): void {
  cached = null;
  cachedIconIndex = null;
}
