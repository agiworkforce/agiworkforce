/**
 * What one device keeps about its artifacts between visits: its own copies and their versions, the
 * edits the account does not have yet, and the account's copies together with the sync cursor that
 * says how far they reach. The cursor is meaningless without those copies, so both live in this one
 * record and are written, trimmed and dropped together.
 *
 * Pure: the host owns the storage and when it is read or written.
 *
 * @module artifact-record
 */

import type { SharedArtifact } from '@agiworkforce/types';
import { computeDerivedArtifactId } from './artifact-derivation';
import type { CloudArtifact } from './artifact-sync';

export const INITIAL_ARTIFACT_CURSOR = '0';

export interface PendingArtifactEdit {
  /** The account's version this edit was made on; the server refuses it once that has moved. */
  baseVersion: string;
  /** Fingerprint of the text the edit started from. */
  basis: string;
  /** Fingerprints of what was already sent and not answered, so a lost answer is not a stranger's change. */
  sent: string[];
  /** Name and text the edit started from, so a change of the one is not taken for a change of the other. */
  startTitle?: string;
  startContent?: string;
  /** Not known to be a change of a saved text: just made, or read from a record that did not say. */
  unconfirmed?: boolean;
}

export interface ArtifactRecordState {
  ownerId: string | null;
  cursor: string;
  cloudArtifacts: CloudArtifact[];
  artifacts: SharedArtifact[];
  versionsById: Record<string, SharedArtifact[]>;
  pendingById: Record<string, PendingArtifactEdit>;
}

type ArtifactText = Pick<SharedArtifact, 'title' | 'content' | 'language' | 'type'>;

export function emptyArtifactRecord(ownerId: string | null = null): ArtifactRecordState {
  return {
    ownerId,
    cursor: INITIAL_ARTIFACT_CURSOR,
    cloudArtifacts: [],
    artifacts: [],
    versionsById: {},
    pendingById: {},
  };
}

function shownTitle(title: string | undefined): string {
  return title || 'Untitled';
}

export function sameArtifactText(a: ArtifactText, b: ArtifactText): boolean {
  return (
    a.content === b.content &&
    shownTitle(a.title) === shownTitle(b.title) &&
    (a.language || a.type) === (b.language || b.type)
  );
}

export function artifactFingerprint(artifact: ArtifactText): string {
  return computeDerivedArtifactId(
    shownTitle(artifact.title),
    `${artifact.language || artifact.type}\n${artifact.content}`,
    0,
  );
}

export function cloudServerVersion(cloud: CloudArtifact | undefined): string {
  const version = cloud?.metadata?.['serverVersion'];
  return typeof version === 'string' && /^\d+$/.test(version) ? version : INITIAL_ARTIFACT_CURSOR;
}

export function compareServerVersions(a: string, b: string): number {
  const left = BigInt(a);
  const right = BigInt(b);
  return left < right ? -1 : left > right ? 1 : 0;
}

export function revisedAt(
  artifact: { updatedAt?: string; createdAt?: string },
  fallback: number,
): number {
  const parsed = Date.parse(artifact.updatedAt ?? artifact.createdAt ?? '');
  return Number.isNaN(parsed) ? fallback : parsed;
}

/**
 * Whether the account's copy is one this edit already knew about: the text it started from, or an
 * earlier send of the same edit whose answer never arrived. Anything else is somebody else's change.
 */
export function pendingEditKnows(pending: PendingArtifactEdit, cloud: CloudArtifact): boolean {
  const fingerprint = artifactFingerprint(cloud);
  return pending.basis === fingerprint || pending.sent.includes(fingerprint);
}

/**
 * The id under which an edit goes on when its artifact was deleted elsewhere meanwhile. Derived, so
 * every device and tab that keeps the same edit makes the same artifact of it.
 */
export function keptEditArtifactId(
  conversationId: string | undefined,
  deletedId: string,
  deletedServerVersion: string,
): string {
  return computeDerivedArtifactId(
    conversationId,
    `${deletedId}:kept-edit:${deletedServerVersion}`,
    0,
  );
}

/** Fingerprint of a text on its own, whatever it is called. */
export function contentFingerprint(content: string): string {
  return computeDerivedArtifactId('content', content, 0);
}

export function editStart(
  start: ArtifactText,
): Required<Pick<PendingArtifactEdit, 'startTitle' | 'startContent'>> {
  return { startTitle: shownTitle(start.title), startContent: contentFingerprint(start.content) };
}

/** What the person changed: the name, the text or both. Both when the start is not known. */
export function ownChanges(
  pending: PendingArtifactEdit,
  local: ArtifactText,
): { title: boolean; content: boolean } {
  return {
    title: pending.startTitle === undefined || shownTitle(local.title) !== pending.startTitle,
    content:
      pending.startContent === undefined ||
      contentFingerprint(local.content) !== pending.startContent,
  };
}

/**
 * The edit and somebody else's change together, when one is of the name and the other of the text.
 * Null when both changed the same thing, which only the person can decide.
 */
export function combineWithAccountCopy(
  pending: PendingArtifactEdit,
  local: ArtifactText,
  cloud: ArtifactText,
): Pick<SharedArtifact, 'title' | 'content' | 'language'> | null {
  if (pending.startTitle === undefined || pending.startContent === undefined) return null;
  const mine = ownChanges(pending, local);
  const theirs = ownChanges(pending, cloud);
  if (mine.title && theirs.title && shownTitle(local.title) !== shownTitle(cloud.title))
    return null;
  if (mine.content && theirs.content && local.content !== cloud.content) return null;
  const text = mine.content ? local : cloud;
  return {
    title: mine.title ? local.title : cloud.title,
    content: text.content,
    language: text.language,
  };
}

/**
 * The account copies that fit in `maxChars`, with the cursor they still stand for. The oldest
 * versions stay: the cursor then falls back only to just before the first copy that was left out,
 * and the next pull brings those back instead of losing sight of them.
 */
export function cloudCopiesWithinBudget(
  cloudArtifacts: ReadonlyArray<CloudArtifact>,
  cursor: string,
  maxChars: number,
): Pick<ArtifactRecordState, 'cloudArtifacts' | 'cursor'> {
  const oldestFirst = [...cloudArtifacts].sort((a, b) =>
    compareServerVersions(cloudServerVersion(a), cloudServerVersion(b)),
  );
  const kept: CloudArtifact[] = [];
  let size = 0;
  for (const artifact of oldestFirst) {
    size += artifact.content.length + artifact.title.length + 400;
    if (size > maxChars) {
      const before = BigInt(cloudServerVersion(artifact)) - BigInt(1);
      const reach = before > BigInt(0) ? before.toString() : INITIAL_ARTIFACT_CURSOR;
      return {
        cloudArtifacts: kept,
        cursor: compareServerVersions(reach, cursor) < 0 ? reach : cursor,
      };
    }
    kept.push(artifact);
  }
  return { cloudArtifacts: kept, cursor };
}

function newestCloudCopies(
  a: ReadonlyArray<CloudArtifact>,
  b: ReadonlyArray<CloudArtifact>,
): CloudArtifact[] {
  const byId = new Map(a.map((artifact) => [artifact.id, artifact]));
  for (const artifact of b) {
    const held = byId.get(artifact.id);
    if (
      !held ||
      compareServerVersions(cloudServerVersion(artifact), cloudServerVersion(held)) > 0
    ) {
      byId.set(artifact.id, artifact);
    }
  }
  return [...byId.values()];
}

interface Entry {
  artifact: SharedArtifact;
  versions: SharedArtifact[];
  pending: PendingArtifactEdit | undefined;
}

function entriesOf(record: ArtifactRecordState): Map<string, Entry> {
  return new Map(
    record.artifacts.map((artifact) => [
      artifact.id,
      {
        artifact,
        versions: record.versionsById[artifact.id] ?? [artifact],
        pending: record.pendingById[artifact.id],
      },
    ]),
  );
}

function sameEntry(a: Entry | undefined, b: Entry | undefined): boolean {
  if (!a || !b) return a === b;
  return (
    sameArtifactText(a.artifact, b.artifact) &&
    a.artifact.conversationId === b.artifact.conversationId &&
    a.artifact.messageId === b.artifact.messageId &&
    a.versions.length === b.versions.length &&
    JSON.stringify(a.pending) === JSON.stringify(b.pending)
  );
}

function newerEntry(a: Entry, b: Entry): [newer: Entry, older: Entry] {
  if (Boolean(a.pending) !== Boolean(b.pending)) return a.pending ? [a, b] : [b, a];
  const byTime = revisedAt(a.artifact, 0) - revisedAt(b.artifact, 0);
  if (byTime !== 0) return byTime > 0 ? [a, b] : [b, a];
  return a.artifact.content >= b.artifact.content ? [a, b] : [b, a];
}

function joinSent(...lists: ReadonlyArray<string>[]): string[] {
  return [...new Set(lists.flat())].sort();
}

/** The side that changed this since `base`; the later one when both did, or when it is new to both. */
function changedSide(
  base: Entry | undefined,
  newer: Entry,
  older: Entry,
  read: (entry: Entry) => string,
): Entry {
  return base && read(newer) === read(base) && read(older) !== read(base) ? older : newer;
}

/**
 * Two tabs changed the same artifact. The name and the text are taken from whichever tab changed
 * each; where both changed one, the later is shown and the other text stays one version back.
 */
function joinEntries(base: Entry | undefined, a: Entry, b: Entry): Entry {
  if (sameArtifactText(a.artifact, b.artifact)) {
    const longer = a.versions.length >= b.versions.length ? a : b;
    if (!a.pending || !b.pending) return { ...longer, pending: undefined };
    const latest =
      compareServerVersions(a.pending.baseVersion, b.pending.baseVersion) >= 0
        ? a.pending
        : b.pending;
    return {
      ...longer,
      pending: { ...latest, sent: joinSent(a.pending.sent, b.pending.sent) },
    };
  }
  const [newer, older] = newerEntry(a, b);
  const text = changedSide(base, newer, older, (entry) => entry.artifact.content);
  const title = changedSide(base, newer, older, (entry) => shownTitle(entry.artifact.title))
    .artifact.title;
  const other = text === newer ? older : newer;
  const known = new Set(text.versions.map((version) => version.content));
  const missing = other.versions.filter((version) => !known.has(version.content));
  // An edit that does not say what it was made on goes on the base the other one names.
  const waiting =
    [text.pending, other.pending].find((edit) => edit && !edit.unconfirmed) ??
    text.pending ??
    other.pending;
  const pending = waiting && {
    ...waiting,
    sent: joinSent(
      ...[text, other].map((entry) =>
        entry.pending ? [...entry.pending.sent, artifactFingerprint(entry.artifact)] : [],
      ),
    ),
  };
  const artifact: SharedArtifact = {
    ...text.artifact,
    title,
    updatedAt: newer.artifact.updatedAt,
    version:
      missing.length === 0
        ? text.artifact.version
        : Math.max(...text.versions.map((v) => v.version), ...missing.map((v) => v.version)) + 1,
  };
  return { artifact, versions: [...text.versions.slice(0, -1), ...missing, artifact], pending };
}

function mergeEntry(
  base: Entry | undefined,
  mine: Entry | undefined,
  theirs: Entry | undefined,
): Entry | undefined {
  if (sameEntry(theirs, base)) return mine;
  if (sameEntry(mine, base)) return theirs;
  if (mine && theirs) return joinEntries(base, mine, theirs);
  const survivor = mine ?? theirs;
  return survivor?.pending ? survivor : undefined;
}

/**
 * One record from what this tab holds and what another tab of the same account wrote since `base`,
 * the record this tab last read or wrote. Neither tab's change is dropped for the other's.
 */
export function mergeArtifactRecords(
  base: ArtifactRecordState,
  mine: ArtifactRecordState,
  theirs: ArtifactRecordState,
): ArtifactRecordState {
  const [baseEntries, myEntries, theirEntries] = [base, mine, theirs].map(entriesOf) as [
    Map<string, Entry>,
    Map<string, Entry>,
    Map<string, Entry>,
  ];
  const merged: ArtifactRecordState = {
    ownerId: mine.ownerId ?? theirs.ownerId,
    cursor: compareServerVersions(theirs.cursor, mine.cursor) > 0 ? theirs.cursor : mine.cursor,
    cloudArtifacts: newestCloudCopies(mine.cloudArtifacts, theirs.cloudArtifacts),
    artifacts: [],
    versionsById: {},
    pendingById: {},
  };
  for (const id of new Set([...myEntries.keys(), ...theirEntries.keys()])) {
    const entry = mergeEntry(baseEntries.get(id), myEntries.get(id), theirEntries.get(id));
    if (!entry) continue;
    merged.artifacts.push(entry.artifact);
    merged.versionsById[id] = entry.versions;
    if (entry.pending) merged.pendingById[id] = entry.pending;
  }
  return merged;
}

/** Whether `record` holds an edit the account does not have yet that `written` would lose. */
export function holdsUnsentEditsBeyond(
  record: ArtifactRecordState,
  written: ArtifactRecordState,
): boolean {
  const writtenById = new Map(written.artifacts.map((artifact) => [artifact.id, artifact]));
  return record.artifacts.some((artifact) => {
    if (!record.pendingById[artifact.id]) return false;
    const theirs = writtenById.get(artifact.id);
    return !theirs || !written.pendingById[artifact.id] || !sameArtifactText(artifact, theirs);
  });
}
