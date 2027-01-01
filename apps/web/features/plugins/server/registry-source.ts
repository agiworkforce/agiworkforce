import 'server-only';

import { cache } from 'react';
import type { PluginRegistryEntry } from '@agiworkforce/types';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  getPluginRegistryEntry,
  readPublishedPluginRegistry,
  type PublishedPluginRegistry,
} from '@/lib/services/plugin-registry-service';
import { listVersionsOfPlugins, type PluginVersionRecord } from '@/lib/services/plugin-lifecycle';
import { findPublicDirectoryEntry } from './directory/catalog';
import type { PluginDirectoryEntry } from './directory/types';
import { publishedReading, PUBLISHED_LISTS } from '@/lib/server/published-list';

export type PluginCatalogResult =
  { status: 'ok'; entries: PluginRegistryEntry[] } | { status: 'unavailable' };

export type PluginDetailEntry = PluginRegistryEntry | PluginDirectoryEntry;

export type PluginEntryResult =
  | { status: 'ok'; entry: PluginDetailEntry; manifestPublished: boolean }
  | { status: 'missing' }
  | { status: 'unavailable' };

export function detailInstallCommand(entry: PluginDetailEntry): string | null {
  return 'installCommand' in entry ? entry.installCommand : null;
}

interface PublicRegistry extends PublishedPluginRegistry {
  releases: PluginVersionRecord[];
}

/**
 * The whole registry is read once and every page answers from it, a page for a
 * name nobody published included: one read per plugin would let a crawler wake
 * the database again with each name it tries.
 */
const readPublicRegistry = publishedReading(
  PUBLISHED_LISTS.pluginRegistry,
  'registry',
  async (): Promise<PublicRegistry> => {
    const db = getNeonDb();
    const registry = await readPublishedPluginRegistry(db);
    const { releases, unreadablePluginIds } = await listVersionsOfPlugins(
      db,
      registry.entries.map((entry) => entry.id),
    );
    // Without its release history a pack cannot be called safe to install.
    const unreadable = new Set(unreadablePluginIds);
    return {
      ...registry,
      entries: registry.entries.filter((entry) => !unreadable.has(entry.id)),
      withheldIds: [...registry.withheldIds, ...unreadablePluginIds],
      releases: releases.filter((release) => !unreadable.has(release.pluginId)),
    };
  },
);

/** A failed read is answered here and never kept, so the next visit asks again. */
const loadPublicRegistry = cache(async (): Promise<PublicRegistry | null> => {
  try {
    return await readPublicRegistry();
  } catch {
    return null;
  }
});

export const loadPluginCatalog = cache(async (): Promise<PluginCatalogResult> => {
  const registry = await loadPublicRegistry();
  return registry ? { status: 'ok', entries: registry.entries } : { status: 'unavailable' };
});

async function readPluginEntry(id: string): Promise<PluginEntryResult> {
  const registry = await loadPublicRegistry();
  if (!registry || registry.withheldIds.includes(id)) return { status: 'unavailable' };
  const entry = registry.entries.find((candidate) => candidate.id === id);
  if (entry) {
    return {
      status: 'ok',
      entry,
      manifestPublished: registry.manifestPublishedIds.includes(id),
    };
  }
  try {
    if (!registry.complete) {
      const found = await getPluginRegistryEntry(getNeonDb(), id);
      if (found) {
        return { status: 'ok', entry: found.entry, manifestPublished: found.manifest !== null };
      }
    }
    const directoryEntry = await findPublicDirectoryEntry(id);
    return directoryEntry
      ? { status: 'ok', entry: directoryEntry, manifestPublished: false }
      : { status: 'missing' };
  } catch {
    return { status: 'unavailable' };
  }
}

// The detail route resolves the same entry in `generateMetadata` and again in
// the page body, and the per-request memo collapses that into one lookup.
export const loadPluginEntry = cache(readPluginEntry);

/**
 * The pack's release history. An empty list is the honest answer for a directory
 * pack that is not in the hosted registry at all.
 */
export const loadPluginReleaseHistory = cache(
  async (id: string): Promise<PluginVersionRecord[]> => {
    const registry = await loadPublicRegistry();
    return registry?.releases.filter((release) => release.pluginId === id) ?? [];
  },
);
