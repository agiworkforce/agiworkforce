import { UNSENT_WORK_KEPT_DAYS } from '@agiworkforce/cloud-contracts/account-security';
import { storage } from '@/lib/mmkv';
import { recordedCloudAccountOwnerId } from '@/src/features/auth/services/cloudAccountSession';
import { clearUnsentCloudWork } from '@/src/features/auth/services/cloudAccountTeardown';
import type { CloudMemoryEntry } from '@/stores/memory/cloudMemoryStore';
import type { CloudProject } from '@/stores/projects/cloudProjectStore';
import { holdRow } from '@/stores/workspaceRows';

const KEPT_UNSENT_WORK_KEY = 'unsent-work-kept:v1';
const DAY_MS = 24 * 60 * 60 * 1000;

export const KEPT_UNSENT_WORK_DAYS = UNSENT_WORK_KEPT_DAYS;

export interface UnsyncedAccountEdits {
  projects: CloudProject[];
  projectOnlyMemoryIds: string[];
  memories: CloudMemoryEntry[];
  /** The workspace each project and memory belongs to, by id. An id left out has none recorded. */
  workspaceScopes: Record<string, string>;
}

interface KeptUnsentWork extends UnsyncedAccountEdits {
  ownerId: string;
  endedAt: number;
}

const list = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

const scopeRecord = (value: unknown): Record<string, string> =>
  typeof value === 'object' && value !== null ? (value as Record<string, string>) : {};

/** Null when nothing is kept; `ownerId` is empty when the record cannot be read. */
function readKept(): KeptUnsentWork | null {
  const raw = storage.getString(KEPT_UNSENT_WORK_KEY);
  if (!raw) return null;
  let record: Partial<KeptUnsentWork> | null = null;
  try {
    record = JSON.parse(raw) as Partial<KeptUnsentWork> | null;
  } catch {
    record = null;
  }
  return {
    ownerId: typeof record?.ownerId === 'string' ? record.ownerId : '',
    endedAt: typeof record?.endedAt === 'number' ? record.endedAt : Number.NaN,
    projects: list(record?.projects),
    projectOnlyMemoryIds: list(record?.projectOnlyMemoryIds),
    memories: list(record?.memories),
    workspaceScopes: scopeRecord(record?.workspaceScopes),
  };
}

// A start in the future means the clock was set back, which must not buy more time.
function isExpired(kept: KeptUnsentWork, now: number): boolean {
  const age = now - kept.endedAt;
  return !(age >= 0 && age < KEPT_UNSENT_WORK_DAYS * DAY_MS);
}

function eraseKept(kept: KeptUnsentWork): void {
  clearUnsentCloudWork(kept.ownerId || null);
  storage.delete(KEPT_UNSENT_WORK_KEY);
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { listDraftAttachmentUris } =
    require('@/src/features/chat/draftStore') as typeof import('@/src/features/chat/draftStore');
  const { listFeedbackPictureUris } =
    require('@/services/feedbackQueue') as typeof import('@/services/feedbackQueue');
  const { clearPickerCopies } =
    require('@/src/features/media/pickerCache') as typeof import('@/src/features/media/pickerCache');
  /* eslint-enable @typescript-eslint/no-require-imports */
  const waiting = [...listDraftAttachmentUris(), ...listFeedbackPictureUris()];
  void clearPickerCopies(waiting).catch((error: unknown) => {
    console.warn('[auth] Files of expired drafts could not be removed:', error);
  });
}

function withEarlier<T extends { id: string }>(earlier: T[], latest: T[]): T[] {
  return [...new Map([...earlier, ...latest].map((entry) => [entry.id, entry])).values()];
}

/**
 * Starts the time an account's unsent work may wait on the phone. Returns false when that could
 * not be written down, and then nothing may be kept, because nothing would ever remove it.
 */
export function startKeepingUnsentWork(
  ownerId: string,
  edits: UnsyncedAccountEdits,
  now: number = Date.now(),
): boolean {
  const earlier = readKept();
  if (earlier && (earlier.ownerId !== ownerId || isExpired(earlier, now))) eraseKept(earlier);
  const same = earlier?.ownerId === ownerId && !isExpired(earlier, now) ? earlier : null;
  const record = JSON.stringify({
    ownerId,
    endedAt: same?.endedAt ?? now,
    projects: withEarlier(same?.projects ?? [], edits.projects),
    projectOnlyMemoryIds: [
      ...new Set([...(same?.projectOnlyMemoryIds ?? []), ...edits.projectOnlyMemoryIds]),
    ],
    memories: withEarlier(same?.memories ?? [], edits.memories),
    workspaceScopes: { ...same?.workspaceScopes, ...edits.workspaceScopes },
  } satisfies KeptUnsentWork);
  try {
    storage.set(KEPT_UNSENT_WORK_KEY, record);
    return storage.getString(KEPT_UNSENT_WORK_KEY) === record;
  } catch (error) {
    console.warn('[auth] Unsent work could not be kept:', error);
    return false;
  }
}

export function hasKeptUnsentWork(): boolean {
  return readKept() !== null;
}

export function forgetKeptUnsentWork(ownerId?: string | null): void {
  const kept = readKept();
  if (kept && (!ownerId || !kept.ownerId || kept.ownerId === ownerId)) {
    storage.delete(KEPT_UNSENT_WORK_KEY);
  }
}

/** Run when the app starts and each time it comes to the front. */
export function expireKeptUnsentWork(now: number = Date.now()): void {
  const kept = readKept();
  if (!kept || !isExpired(kept, now)) return;
  if (kept.ownerId && recordedCloudAccountOwnerId() === kept.ownerId) return;
  eraseKept(kept);
}

/** Another account signing in on this phone ends the wait at once. */
export function dropUnsentWorkKeptForOthers(signedInUserId: string): void {
  const kept = readKept();
  if (kept && kept.ownerId !== signedInUserId) eraseKept(kept);
}

/** The person is back: edits that had not synced wait for the next sync again. */
export function restoreKeptUnsentWork(ownerId: string): void {
  const kept = readKept();
  if (kept?.ownerId !== ownerId) return;
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { useCloudProjectStore } =
    require('@/stores/projects/cloudProjectStore') as typeof import('@/stores/projects/cloudProjectStore');
  const { useProjectSyncStateStore } =
    require('@/stores/projects/projectSyncStateStore') as typeof import('@/stores/projects/projectSyncStateStore');
  const { useCloudMemoryStore } =
    require('@/stores/memory/cloudMemoryStore') as typeof import('@/stores/memory/cloudMemoryStore');
  const { useMemorySyncStateStore } =
    require('@/stores/memory/memorySyncStateStore') as typeof import('@/stores/memory/memorySyncStateStore');
  /* eslint-enable @typescript-eslint/no-require-imports */
  // An edit with a known workspace waits as a held row, so the workspace selected at the return
  // cannot take it for its own.
  for (const project of kept.projects) {
    const scope = kept.workspaceScopes[project.id];
    if (scope === undefined) useCloudProjectStore.getState().upsertCloudProject(project);
    else {
      useCloudProjectStore.setState((state) => ({
        heldProjects: holdRow(state.heldProjects, scope, project),
      }));
    }
    useProjectSyncStateStore.getState().markProjectDirty(project.id);
  }
  for (const id of kept.projectOnlyMemoryIds) {
    useProjectSyncStateStore.getState().markProjectOnlyMemoryPending(id);
  }
  for (const memory of kept.memories) {
    const scope = kept.workspaceScopes[memory.id];
    if (scope === undefined) useCloudMemoryStore.getState().upsertCloudMemory(memory);
    else {
      useCloudMemoryStore.setState((state) => ({
        heldEntries: holdRow(state.heldEntries, scope, memory),
      }));
    }
    useMemorySyncStateStore.getState().markMemoryDirty(memory.id);
  }
  storage.delete(KEPT_UNSENT_WORK_KEY);
}
