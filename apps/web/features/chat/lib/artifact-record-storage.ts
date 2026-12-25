import {
  INITIAL_ARTIFACT_CURSOR,
  cloudCopiesWithinBudget,
  emptyArtifactRecord,
  type ArtifactRecordState,
  type CloudArtifact,
  type PendingArtifactEdit,
} from '@agiworkforce/artifacts';
import type { SharedArtifact } from '@agiworkforce/types';
import { logger } from '@shared/lib/logger';
import { ARTIFACT_RECORD_VERSION } from './unsent-artifact-record';

export { ARTIFACT_RECORD_KEY, ARTIFACT_RECORD_KEY_BESIDE_NEWER } from './unsent-artifact-record';

/** Where the sync cursor lived on its own, without the copies it stood for. */
const SEPARATE_CURSOR_PREFIX = 'agi-chat-artifact-sync-cursor:';

export interface ArtifactConflict {
  id: string;
  localTitle: string;
  localContent: string;
  serverContent: string;
  /** The account's copy was deleted: the edit can only go on as an artifact of its own. */
  deleted?: boolean;
  detectedAt: string;
}

export interface ArtifactRecord extends ArtifactRecordState {
  conflictsById: Record<string, ArtifactConflict>;
  selectedArtifactId: string | null;
}

export function emptyRecord(ownerId: string | null = null): ArtifactRecord {
  return { ...emptyArtifactRecord(ownerId), conflictsById: {}, selectedArtifactId: null };
}

function objectOf<T>(value: unknown): Record<string, T> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, T>)
    : {};
}

function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** A stored copy with its text in place, or null: a damaged one is left out, never the whole record. */
function readCopy(value: unknown): SharedArtifact | null {
  const copy = objectOf<unknown>(value);
  if (typeof copy['id'] !== 'string' || typeof copy['content'] !== 'string') return null;
  const version = copy['version'];
  return {
    ...copy,
    type: typeof copy['type'] === 'string' ? copy['type'] : 'document',
    title: typeof copy['title'] === 'string' ? copy['title'] : '',
    version: typeof version === 'number' && version > 0 ? version : 1,
    createdAt:
      typeof copy['createdAt'] === 'string' ? copy['createdAt'] : new Date(0).toISOString(),
  } as SharedArtifact;
}

function readCopies(value: unknown): SharedArtifact[] {
  return listOf(value).flatMap((entry) => readCopy(entry) ?? []);
}

function localCopies(
  state: Record<string, unknown>,
  version: number,
): Pick<ArtifactRecord, 'artifacts' | 'versionsById' | 'selectedArtifactId'> {
  if (version < 2) return { artifacts: [], versionsById: {}, selectedArtifactId: null };
  const stored = objectOf<unknown>(state['versionsById']);
  const artifacts = readCopies(state['artifacts']);
  const versionsById: Record<string, SharedArtifact[]> = {};
  for (const artifact of artifacts) {
    const versions = version < 3 ? [] : readCopies(stored[artifact.id]);
    versionsById[artifact.id] = versions.length > 0 ? versions : [artifact];
  }
  const selected = state['selectedArtifactId'];
  return {
    artifacts,
    versionsById,
    selectedArtifactId:
      typeof selected === 'string' && artifacts.some((artifact) => artifact.id === selected)
        ? selected
        : null,
  };
}

/**
 * Records before version 4 did not say which edits had reached the account. Each edited artifact is
 * taken as unconfirmed, and the person is asked where the account holds another text.
 */
function unconfirmedEdits(
  artifacts: ReadonlyArray<SharedArtifact>,
  versionsById: Record<string, SharedArtifact[]>,
): Record<string, PendingArtifactEdit> {
  return Object.fromEntries(
    artifacts
      .filter((artifact) => (versionsById[artifact.id]?.length ?? 0) > 1 || artifact.updatedAt)
      .map((artifact) => [artifact.id, UNCONFIRMED_EDIT]),
  );
}

const UNCONFIRMED_EDIT: PendingArtifactEdit = {
  baseVersion: INITIAL_ARTIFACT_CURSOR,
  basis: '',
  sent: [],
  unconfirmed: true,
};

const isServerVersion = (value: unknown): value is string =>
  typeof value === 'string' && /^\d+$/.test(value);

/** An edit whose own notes are damaged is still an edit: it is kept, and asked about. */
function readPending(value: unknown): PendingArtifactEdit {
  const pending = objectOf<unknown>(value);
  const { baseVersion, basis, sent, startTitle, startContent } = pending;
  if (!isServerVersion(baseVersion) || typeof basis !== 'string' || !Array.isArray(sent)) {
    return UNCONFIRMED_EDIT;
  }
  return {
    baseVersion,
    basis,
    sent: sent.filter((entry): entry is string => typeof entry === 'string'),
    ...(typeof startTitle === 'string' && typeof startContent === 'string'
      ? { startTitle, startContent }
      : {}),
    ...(pending['unconfirmed'] === true ? { unconfirmed: true } : {}),
  };
}

function readConflict(id: string, value: unknown): ArtifactConflict | null {
  const conflict = objectOf<unknown>(value);
  if (typeof conflict['localContent'] !== 'string') return null;
  const text = (field: string): string =>
    typeof conflict[field] === 'string' ? conflict[field] : '';
  return {
    id,
    localTitle: text('localTitle'),
    localContent: conflict['localContent'],
    serverContent: text('serverContent'),
    detectedAt: text('detectedAt'),
    ...(conflict['deleted'] === true ? { deleted: true } : {}),
  };
}

/** All of the account's copies or none: with one missing the cursor would no longer be true. */
function readCloudCopies(
  state: Record<string, unknown>,
  artifacts: ReadonlyArray<SharedArtifact>,
): Pick<ArtifactRecord, 'cloudArtifacts' | 'cursor'> {
  const none = { cloudArtifacts: [], cursor: INITIAL_ARTIFACT_CURSOR };
  const cursor = state['cursor'];
  if (!isServerVersion(cursor)) return none;
  const localById = new Map(artifacts.map((artifact) => [artifact.id, artifact]));
  const cloudArtifacts: CloudArtifact[] = [];
  for (const value of listOf(state['cloudArtifacts'])) {
    const { heldHere, ...row } = objectOf<unknown>(value);
    const copy = readCopy(
      heldHere === true ? { ...row, content: localById.get(String(row['id']))?.content } : row,
    ) as CloudArtifact | null;
    if (!copy || !isServerVersion(copy.metadata?.['serverVersion'])) return none;
    cloudArtifacts.push(copy);
  }
  return { cloudArtifacts, cursor };
}

function mapEntries<T, R>(byId: Record<string, T>, read: (id: string, value: T) => R | null) {
  return Object.fromEntries(
    Object.entries(byId).flatMap(([id, value]) => {
      const entry = read(id, value);
      return entry === null ? [] : [[id, entry] as const];
    }),
  );
}

export type ArtifactRecordRelease = 'older' | 'this' | 'newer' | 'unreadable';

export function artifactRecordRelease(raw: string): ArtifactRecordRelease {
  try {
    const version = objectOf<unknown>(JSON.parse(raw))['version'];
    if (typeof version !== 'number') return 'unreadable';
    if (version === ARTIFACT_RECORD_VERSION) return 'this';
    return version > ARTIFACT_RECORD_VERSION ? 'newer' : 'older';
  } catch {
    return 'unreadable';
  }
}

/** Null for a record that is not JSON, or that a newer release wrote. */
export function parseArtifactRecord(raw: string): ArtifactRecord | null {
  const release = artifactRecordRelease(raw);
  if (release === 'newer' || release === 'unreadable') return null;
  const envelope = objectOf<unknown>(JSON.parse(raw));
  const state = objectOf<unknown>(envelope['state']);
  const local = localCopies(state, Number(envelope['version']));
  if (release === 'older') {
    return {
      ...emptyRecord(),
      ...local,
      pendingById: unconfirmedEdits(local.artifacts, local.versionsById),
    };
  }
  const held = new Set(local.artifacts.map((artifact) => artifact.id));
  return {
    ...local,
    ...readCloudCopies(state, local.artifacts),
    ownerId: typeof state['ownerId'] === 'string' ? state['ownerId'] : null,
    pendingById: mapEntries(objectOf<unknown>(state['pendingById']), (id, value) =>
      held.has(id) ? readPending(value) : null,
    ),
    conflictsById: mapEntries(objectOf<unknown>(state['conflictsById']), readConflict),
  };
}

function keepOnly(record: ArtifactRecord, artifacts: SharedArtifact[]): ArtifactRecord {
  const kept = new Set(artifacts.map((artifact) => artifact.id));
  return {
    ...record,
    artifacts,
    versionsById: Object.fromEntries(
      Object.entries(record.versionsById).filter(([id]) => kept.has(id)),
    ),
    selectedArtifactId: kept.has(record.selectedArtifactId ?? '')
      ? record.selectedArtifactId
      : null,
  };
}

function withRecentVersions(record: ArtifactRecord, count: number): ArtifactRecord {
  return {
    ...record,
    versionsById: Object.fromEntries(
      Object.entries(record.versionsById).map(([id, versions]) => [id, versions.slice(-count)]),
    ),
  };
}

function withCloudBudget(record: ArtifactRecord, maxChars: number): ArtifactRecord {
  return {
    ...record,
    ...cloudCopiesWithinBudget(record.cloudArtifacts, record.cursor, maxChars),
  };
}

function withoutOlderSettledHalf(record: ArtifactRecord): ArtifactRecord {
  const settled = record.artifacts.filter(
    ({ id }) => !record.pendingById[id] && !record.conflictsById[id],
  );
  const dropped = new Set(settled.slice(0, Math.ceil(settled.length / 2)));
  return keepOnly(
    record,
    record.artifacts.filter((artifact) => !dropped.has(artifact)),
  );
}

/**
 * What to give up, in order, when the browser's quota is full: first what the account still holds,
 * and an edit the account does not have never.
 */
const STORAGE_FALLBACKS: ReadonlyArray<(record: ArtifactRecord) => ArtifactRecord> = [
  (record) => withCloudBudget(record, 2_000_000),
  (record) => withRecentVersions(withCloudBudget(record, 500_000), 5),
  (record) => withoutOlderSettledHalf(withRecentVersions(withCloudBudget(record, 0), 2)),
  (record) =>
    withRecentVersions(
      keepOnly(
        withCloudBudget(record, 0),
        record.artifacts.filter(({ id }) => record.pendingById[id] || record.conflictsById[id]),
      ),
      1,
    ),
];

/** A copy of the account whose text is also held here is written without it. */
function compacted(record: ArtifactRecord): object {
  const textById = new Map(record.artifacts.map(({ id, content }) => [id, content]));
  return {
    ...record,
    cloudArtifacts: record.cloudArtifacts.map((copy) => {
      if (!copy.content || textById.get(copy.id) !== copy.content) return copy;
      const { content: _heldHere, ...row } = copy;
      return { ...row, heldHere: true };
    }),
  };
}

export function serializeArtifactRecord(record: ArtifactRecord): string {
  return JSON.stringify({ state: compacted(record), version: ARTIFACT_RECORD_VERSION });
}

export function readRawArtifactRecord(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** What was written, which is less than `record` when the quota is short, or null when nothing fits. */
export function writeArtifactRecord(
  key: string,
  record: ArtifactRecord,
): { raw: string; record: ArtifactRecord } | null {
  let failure: unknown;
  for (const [attempt, fallback] of STORAGE_FALLBACKS.entries()) {
    const written = fallback(record);
    const raw = serializeArtifactRecord(written);
    try {
      window.localStorage.setItem(key, raw);
      return { raw, record: written };
    } catch (error) {
      failure = error;
      if (attempt === 0) logger.warn('Artifact persistence write failed; shrinking payload', error);
    }
  }
  logger.error('Artifact persistence disabled: browser storage refused the record', failure);
  return null;
}

export function removeArtifactRecord(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    return;
  }
}

export function removeSeparateArtifactCursors(): void {
  try {
    const keys = Array.from({ length: window.localStorage.length }, (_, index) =>
      window.localStorage.key(index),
    );
    for (const key of keys) {
      if (key?.startsWith(SEPARATE_CURSOR_PREFIX)) window.localStorage.removeItem(key);
    }
  } catch {
    return;
  }
}
