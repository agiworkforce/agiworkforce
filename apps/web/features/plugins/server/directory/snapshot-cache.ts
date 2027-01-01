import 'server-only';

import { PLUGIN_SCAN_RULES_VERSION } from '@agiworkforce/client-runtime/plugins';

import { NeonMcpResponseCacheStore } from '@/lib/connectors/mcp-runtime-cache';
import { RENDER_CACHE_TAGS } from '@/lib/server/render-cache';
import { expireRenderCache } from '@/lib/server/render-cache-expiry';
import {
  CACHE_PARAMS_VERSION,
  INGEST_LEASE_CACHE_METHOD,
  INSPECTIONS_CACHE_METHOD,
  INSPECTIONS_TTL_MS,
  INSTALLED_SKILLS_CACHE_METHOD,
  INSTALLED_SKILLS_TTL_MS,
  SKILL_COMPANIONS_CACHE_METHOD,
  SNAPSHOT_CACHE_METHOD,
  SNAPSHOT_TTL_MS,
  SYNC_STATE_CACHE_METHOD,
  SYNC_STATE_TTL_MS,
} from './constants';
import type {
  InstalledDirectorySkill,
  PluginDirectoryEntry,
  PluginInspectionRecord,
  SkillCompanionFile,
} from './types';

const cacheStore = new NeonMcpResponseCacheStore();

function key(method: string, params: string = CACHE_PARAMS_VERSION) {
  return { method, params, partition: '' };
}

function parseJson<T>(value: string | undefined): T | null {
  if (value === undefined) return null;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

export async function readPluginSnapshotStamp(): Promise<number | null> {
  return cacheStore.getStamp(key(SNAPSHOT_CACHE_METHOD));
}

export async function readPluginSnapshotRecords(): Promise<readonly PluginDirectoryEntry[] | null> {
  const entry = await cacheStore.get(key(SNAPSHOT_CACHE_METHOD));
  const parsed = parseJson<PluginDirectoryEntry[]>(entry?.value);
  return Array.isArray(parsed) ? parsed : null;
}

export async function writePluginSnapshotRecords(
  records: readonly PluginDirectoryEntry[],
): Promise<number> {
  const stamp = await cacheStore.set(key(SNAPSHOT_CACHE_METHOD), {
    value: JSON.stringify(records),
    expiresAt: Date.now() + SNAPSHOT_TTL_MS,
    scope: 'public',
  });
  expireRenderCache(RENDER_CACHE_TAGS.pluginDirectory);
  return stamp;
}

export interface PluginDirectorySyncState {
  readonly lastSyncAt: string | null;
  readonly lastManifestHash: string | null;
  readonly lastError: string | null;
  readonly firstSeenAt: Readonly<Record<string, string>>;
}

export const DEFAULT_PLUGIN_SYNC_STATE: PluginDirectorySyncState = {
  lastSyncAt: null,
  lastManifestHash: null,
  lastError: null,
  firstSeenAt: {},
};

export async function readPluginSyncState(): Promise<PluginDirectorySyncState> {
  const entry = await cacheStore.get(key(SYNC_STATE_CACHE_METHOD));
  const parsed = parseJson<Partial<PluginDirectorySyncState>>(entry?.value);
  return parsed ? { ...DEFAULT_PLUGIN_SYNC_STATE, ...parsed } : DEFAULT_PLUGIN_SYNC_STATE;
}

export async function writePluginSyncState(state: PluginDirectorySyncState): Promise<void> {
  await cacheStore.set(key(SYNC_STATE_CACHE_METHOD), {
    value: JSON.stringify(state),
    expiresAt: Date.now() + SYNC_STATE_TTL_MS,
    scope: 'public',
  });
}

export type PluginInspectionMap = Record<string, PluginInspectionRecord>;

export async function readPluginInspections(): Promise<PluginInspectionMap> {
  const entry = await cacheStore.get(key(INSPECTIONS_CACHE_METHOD));
  const parsed = parseJson<PluginInspectionMap>(entry?.value);
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
}

export async function writePluginInspections(map: PluginInspectionMap): Promise<void> {
  await cacheStore.set(key(INSPECTIONS_CACHE_METHOD), {
    value: JSON.stringify(map),
    expiresAt: Date.now() + INSPECTIONS_TTL_MS,
    scope: 'public',
  });
}

export interface PluginIngestLease {
  readonly startedAt: string;
  readonly expiresAt: string;
}

export async function readPluginIngestLease(nowMs: number): Promise<PluginIngestLease | null> {
  const entry = await cacheStore.get(key(INGEST_LEASE_CACHE_METHOD));
  if (!entry || entry.expiresAt === undefined || entry.expiresAt <= nowMs) return null;
  return parseJson<PluginIngestLease>(entry.value);
}

export async function writePluginIngestLease(lease: PluginIngestLease): Promise<void> {
  await cacheStore.set(key(INGEST_LEASE_CACHE_METHOD), {
    value: JSON.stringify(lease),
    expiresAt: Date.parse(lease.expiresAt),
    scope: 'public',
  });
}

export async function clearPluginIngestLease(): Promise<void> {
  await cacheStore.delete(key(INGEST_LEASE_CACHE_METHOD));
}

/**
 * Every input the fetch actually follows is in the key, and so is the version
 * of the scan rules that admitted the bytes, so a rules change re-admits them.
 *
 * The entry is shared across tenants, which is correct only while the key fully
 * determines the bytes. It did not: an own-source install fetches from a branch
 * ref while the key carried the content hash alone, so two installs of one
 * plugin key at different refs shared an entry and one tenant's fetched skill
 * body could be served for another's ref.
 */
export function installedSkillsCacheParams(
  marketplaceRepositoryUrl: string,
  pluginKey: string,
  sha: string,
  ref: string | null,
): string {
  return [
    CACHE_PARAMS_VERSION,
    `scan${PLUGIN_SCAN_RULES_VERSION}`,
    marketplaceRepositoryUrl.toLowerCase(),
    pluginKey,
    sha,
    ref ?? '',
  ].join('|');
}

export async function readInstalledSkills(
  params: string,
): Promise<readonly InstalledDirectorySkill[] | null> {
  const entry = await cacheStore.get(key(INSTALLED_SKILLS_CACHE_METHOD, params));
  const parsed = parseJson<unknown>(entry?.value);
  return Array.isArray(parsed) && parsed.every(isInstalledSkillSnapshot) ? parsed : null;
}

function isInstalledSkillSnapshot(value: unknown): value is InstalledDirectorySkill {
  if (value === null || typeof value !== 'object') return false;
  const skill = value as Record<string, unknown>;
  return (
    typeof skill['name'] === 'string' &&
    typeof skill['description'] === 'string' &&
    typeof skill['body'] === 'string' &&
    typeof skill['path'] === 'string' &&
    typeof skill['contentHash'] === 'string' &&
    skill['frontmatter'] !== null &&
    typeof skill['frontmatter'] === 'object' &&
    !Array.isArray(skill['frontmatter'])
  );
}

export async function writeInstalledSkills(
  params: string,
  skills: readonly InstalledDirectorySkill[],
): Promise<void> {
  await cacheStore.set(key(INSTALLED_SKILLS_CACHE_METHOD, params), {
    value: JSON.stringify(skills),
    expiresAt: Date.now() + INSTALLED_SKILLS_TTL_MS,
    scope: 'public',
  });
}

export function skillCompanionsCacheParams(
  repositoryUrl: string,
  revision: string,
  skillDirectory: string,
): string {
  return [CACHE_PARAMS_VERSION, repositoryUrl.toLowerCase(), revision, skillDirectory].join('|');
}

export async function readSkillCompanions(
  params: string,
): Promise<readonly SkillCompanionFile[] | null> {
  const entry = await cacheStore.get(key(SKILL_COMPANIONS_CACHE_METHOD, params));
  const parsed = parseJson<SkillCompanionFile[]>(entry?.value);
  return Array.isArray(parsed) ? parsed : null;
}

export async function writeSkillCompanions(
  params: string,
  files: readonly SkillCompanionFile[],
): Promise<void> {
  await cacheStore.set(key(SKILL_COMPANIONS_CACHE_METHOD, params), {
    value: JSON.stringify(files),
    expiresAt: Date.now() + INSTALLED_SKILLS_TTL_MS,
    scope: 'public',
  });
}
