'use client';

import { useStore } from 'zustand';
import {
  INITIAL_ARTIFACT_CURSOR,
  applyArtifactDeltas as applySharedArtifactDeltas,
  artifactFingerprint,
  artifactInclusionForPolicy,
  cloudServerVersion,
  combineWithAccountCopy,
  compareServerVersions,
  createArtifactStore,
  deriveArtifacts,
  editStart,
  holdsUnsentEditsBeyond,
  keptEditArtifactId,
  legacyArtifactIdAdoptions,
  mergeArtifactRecords,
  mergeCloudArtifacts,
  ownChanges,
  pendingEditKnows,
  sameArtifactText,
  wireToCloudArtifact,
  type CloudArtifact,
  type LegacyArtifactIdAdoption,
  type PendingArtifactEdit,
} from '@agiworkforce/artifacts';
import {
  ArtifactSyncPushItemSchema,
  type ArtifactSyncPushItem,
  type ArtifactWireDelta,
  type ChatSyncPushResponse,
} from '@agiworkforce/cloud-contracts';
import type { SharedArtifact } from '@agiworkforce/types';
import { normalizeArtifactTitle } from '@agiworkforce/unified-chat/answer-document';
import type { ArtifactData } from '../components/artifacts/ArtifactPreview';
import { useChatStore } from '@shared/stores/web-chat-store';
import { conversationHoldsLocalTurns } from '../lib/local-origin';
import { readArtifactDraft } from '../lib/artifact-drafts';
import { isTabularArtifact } from '../lib/tabular-artifact';
import {
  ARTIFACT_RECORD_KEY,
  ARTIFACT_RECORD_KEY_BESIDE_NEWER,
  artifactRecordRelease,
  emptyRecord,
  parseArtifactRecord,
  readRawArtifactRecord,
  removeArtifactRecord,
  removeSeparateArtifactCursors,
  writeArtifactRecord,
  type ArtifactConflict,
  type ArtifactRecord,
} from '../lib/artifact-record-storage';

export type { ArtifactConflict } from '../lib/artifact-record-storage';

const MAX_RETAINED_ARTIFACTS = 200;
const MAX_ARTIFACTS_PER_PUSH = 500;

/**
 * Below this width the panel is a full-screen overlay, so opening it for the
 * reader buries the transcript they were reading under a document they never
 * asked to see. The transcript's artifact card is the way in on a phone.
 */
export const ARTIFACT_PANEL_OVERLAY_QUERY = '(max-width: 639px)';

function isArtifactPanelOverlayViewport(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(ARTIFACT_PANEL_OVERLAY_QUERY).matches;
}

/** @internal The shared vanilla store: the live engine for collection + UI state. */
export const _sharedArtifactStore = createArtifactStore({
  maxArtifacts: MAX_RETAINED_ARTIFACTS,
  keepsLongest: (id) => id in _pendingById || id in _conflictsById,
});

/**
 * Id prefix for an artifact that is really a tool-generated FILE already stored
 * in `media_assets`. Such a row exists twice by nature, under `<assetId>` in
 * Library and `genfile-<assetId>` here, so anything listing artifacts
 * account-wide must skip it or the same file appears in two places under two
 * ids that can never dedupe.
 */
export const GENERATED_FILE_ARTIFACT_PREFIX = 'genfile-';

export function generatedFileArtifactId(assetId: string): string {
  return `${GENERATED_FILE_ARTIFACT_PREFIX}${assetId}`;
}

export function isGeneratedFileArtifactId(id: string): boolean {
  return id.startsWith(GENERATED_FILE_ARTIFACT_PREFIX);
}

interface WebSideEntry {
  computeSession?: ArtifactData['computeSession'];
  generatedFile?: ArtifactData['generatedFile'];
  artifactManifest?: ArtifactData['artifactManifest'];
  interrupted?: boolean;
}

export interface Artifact extends ArtifactData {
  id: string;
  title: string;
  language: string;
  content: string;
  messageId: string;
  conversationId?: string;
  createdAt: Date;
  /**
   * Saved from an unclosed response fence. This marker does not establish
   * ownership of the content or whether later output has been retained.
   * Web-only because the shared artifact wire has no field for it.
   */
  interrupted?: boolean;
  /** Code opened from an answer that nobody has changed: it is no file of the chat yet. */
  onlyOpened?: boolean;
}

type ArtifactInput = Omit<Artifact, 'createdAt'> & { createdAt?: Date };
type PartialArtifactRetention = 'created' | 'unchanged' | 'preserved' | 'blocked';

let _sideMap: Record<string, WebSideEntry> = {};
let _ownerId: string | null = null;
let _cloudArtifacts: CloudArtifact[] = [];
let _cloudCursor = INITIAL_ARTIFACT_CURSOR;
let _pendingById: Record<string, PendingArtifactEdit> = {};
let _conflictsById: Record<string, ArtifactConflict> = {};
let _epoch = 0;
let _cloudSyncStatus: 'idle' | 'syncing' | 'synced' | 'error' = 'idle';
let _cloudSyncError: string | null = null;
let _inFlightPushById = new Map<string, CloudArtifact>();
let _rejectedPushContentById: Record<string, string> = {};
let _removedEditIds = new Set<string>();
let _onlyOpenedIds: ReadonlySet<string> = new Set();
let _legacyAdopterById = new Map<string, string>();
let _legacyAdoptionsByMessage = new Map<
  string,
  { content: string; adoptions: LegacyArtifactIdAdoption[] }
>();

function getSideEntry(id: string): WebSideEntry {
  return _sideMap[id] ?? {};
}

function setSideEntry(id: string, patch: Partial<WebSideEntry>): void {
  _sideMap[id] = { ...getSideEntry(id), ...patch };
}

function deleteSideEntry(id: string): void {
  delete _sideMap[id];
}

function clearSideMap(): void {
  _sideMap = {};
}

function supersededByAdopter(cloud: CloudArtifact, localIds: ReadonlySet<string>): boolean {
  const adopter = _legacyAdopterById.get(cloud.id);
  if (!adopter || localIds.has(cloud.id)) return false;
  const adopterCloud = cloudCopyOf(adopter);
  if (adopterCloud && !adopterCloud.deletedAt && adopterCloud.content === cloud.content) {
    return true;
  }
  const versions = _sharedArtifactStore.getState().versionsById[adopter] ?? [];
  return versions.some((version) => version.content === cloud.content);
}

function mergedArtifacts(): SharedArtifact[] {
  const shared = _sharedArtifactStore.getState();
  let cloudArtifacts = _cloudArtifacts;
  if (_legacyAdopterById.size > 0) {
    const localIds = new Set(shared.artifacts.map((artifact) => artifact.id));
    cloudArtifacts = _cloudArtifacts.filter((artifact) => !supersededByAdopter(artifact, localIds));
  }
  const merged = mergeCloudArtifacts(shared.artifacts, cloudArtifacts);
  const localById = new Map(shared.artifacts.map((artifact) => [artifact.id, artifact]));
  const visible = merged.map((artifact) =>
    artifact.id in _pendingById ? (localById.get(artifact.id) ?? artifact) : artifact,
  );
  // Deleted elsewhere with an edit of it waiting here: it stays until the person has answered.
  const asked = shared.artifacts.filter(
    ({ id }) => _conflictsById[id]?.deleted && cloudCopyOf(id)?.deletedAt,
  );
  return asked.length > 0 ? [...visible, ...asked] : visible;
}

function notifyArtifactSubscribers(): void {
  _sharedArtifactStore.setState((state) => ({ ...state }));
}

function toArtifact(shared: SharedArtifact): Artifact {
  const side = getSideEntry(shared.id);
  return {
    id: shared.id,
    type: shared.type as ArtifactData['type'],
    title: shared.title || 'Untitled',
    language: shared.language ?? (shared.type as string),
    content: shared.content,
    messageId: shared.messageId ?? '',
    conversationId: shared.conversationId,
    createdAt: typeof shared.createdAt === 'string' ? new Date(shared.createdAt) : new Date(),
    computeSession: side.computeSession,
    generatedFile: side.generatedFile,
    artifactManifest: side.artifactManifest,
    interrupted: side.interrupted,
    ...(isOnlyOpened(shared.id) ? { onlyOpened: true } : {}),
  };
}

function toSharedArtifact(
  artifact: ArtifactInput & { createdAt?: Date },
  existingVersion = 1,
): SharedArtifact {
  return {
    id: artifact.id,
    type: artifact.type,
    title: artifact.title || 'Untitled',
    content: artifact.content,
    language: artifact.language || undefined,
    version: existingVersion,
    createdAt: artifact.createdAt ? artifact.createdAt.toISOString() : new Date().toISOString(),
    conversationId: artifact.conversationId,
    messageId: artifact.messageId || undefined,
  };
}

function normalizeInput(
  artifact: Omit<Artifact, 'createdAt'> & { createdAt?: Date },
): ArtifactInput & { createdAt: Date } {
  return {
    ...artifact,
    title: artifact.title || 'Untitled',
    language: artifact.language || artifact.type,
    createdAt: artifact.createdAt ?? new Date(),
  };
}

const FORK_TITLE_SUFFIX = ' (copy)';
const FORK_TITLE_NUMBERED = /^(.*) \(copy(?: (\d+))?\)$/;

/**
 * Forking a copy again gives "copy 2", not "(copy) (copy)". The panel lists
 * artifacts by title, so a chain of nested suffixes is what a reader would have
 * to tell apart.
 */
function forkedArtifactTitle(title: string): string {
  const match = FORK_TITLE_NUMBERED.exec(title);
  if (!match) return `${title}${FORK_TITLE_SUFFIX}`;
  const next = Number(match[2] ?? '1') + 1;
  return `${match[1]} (copy ${next})`;
}

function artifactsContentEqual(a: ArtifactInput, b: ArtifactInput): boolean {
  return (
    a.title === b.title &&
    a.language === b.language &&
    a.type === b.type &&
    a.content === b.content &&
    a.messageId === b.messageId &&
    a.computeSession === b.computeSession &&
    a.generatedFile === b.generatedFile &&
    a.artifactManifest === b.artifactManifest &&
    a.interrupted === b.interrupted
  );
}

function cloudCopyOf(id: string): CloudArtifact | undefined {
  return _cloudArtifacts.find((artifact) => artifact.id === id);
}

function toArtifactPushItem(
  artifact: SharedArtifact,
  baseVersion: string,
): ArtifactSyncPushItem | null {
  const parsed = ArtifactSyncPushItemSchema.safeParse({
    id: artifact.id,
    conversationId: artifact.conversationId,
    messageId: artifact.messageId || null,
    title: artifact.title,
    artifactType: artifact.type,
    language: artifact.language ?? null,
    content: artifact.content,
    currentVersion: artifact.version && artifact.version > 0 ? artifact.version : 1,
    baseVersion,
  });
  return parsed.success ? parsed.data : null;
}

function recordCloudCopy(artifact: CloudArtifact): void {
  _cloudArtifacts = [..._cloudArtifacts.filter((a) => a.id !== artifact.id), artifact];
}

/**
 * A push the server refused because someone else had already changed the
 * artifact. The server copy takes the live slot; the edit it beat stays here
 * and one version back, so nothing is lost before the person has answered.
 */
function recordConflict(conflict: ArtifactConflict): void {
  _conflictsById = { ..._conflictsById, [conflict.id]: conflict };
}

function clearConflict(id: string): void {
  if (!(id in _conflictsById)) return;
  const { [id]: _dropped, ...rest } = _conflictsById;
  _conflictsById = rest;
}

/**
 * Code opened to edit stays in this tab until somebody changes it: neither the record of this
 * browser nor the account gets a copy of what the answer already holds.
 */
function isOnlyOpened(id: string): boolean {
  return _onlyOpenedIds.has(id) && !cloudCopyOf(id);
}

function noLongerOnlyOpened(ids: Iterable<string>): void {
  const left = new Set(_onlyOpenedIds);
  for (const id of ids) left.delete(id);
  if (left.size !== _onlyOpenedIds.size) _onlyOpenedIds = left;
}

function localCopyOf(id: string): SharedArtifact | undefined {
  return _sharedArtifactStore.getState().artifacts.find((artifact) => artifact.id === id);
}

/** Holds the account's copy here too, so an edit has something to be a version of. */
function ensureLocalCopy(id: string): SharedArtifact | undefined {
  const local = localCopyOf(id);
  if (local) return local;
  const cloud = liveCloudCopyOf(id);
  if (!cloud) return undefined;
  const { metadata: _cloudMetadata, deletedAt: _deletedAt, ...copy } = cloud;
  _sharedArtifactStore.getState().upsertArtifact({ ...copy, version: Math.max(1, cloud.version) });
  return localCopyOf(id);
}

/** Before the local copy changes: what the account holds now is what the edit is made on. */
function markEdited(id: string): void {
  noLongerOnlyOpened([id]);
  if (isGeneratedFileArtifactId(id)) return;
  const waiting = _pendingById[id];
  if (waiting) {
    if (!waiting.unconfirmed) return;
    const { unconfirmed: _unconfirmed, ...edited } = waiting;
    _pendingById = { ..._pendingById, [id]: edited };
    return;
  }
  const cloud = liveCloudCopyOf(id);
  const start = cloud ?? localCopyOf(id);
  _pendingById = {
    ..._pendingById,
    [id]: {
      baseVersion: cloudServerVersion(cloud),
      basis: start ? artifactFingerprint(start) : '',
      sent: [],
      ...(start ? editStart(start) : { unconfirmed: true }),
    },
  };
}

function forgetPending(id: string): void {
  if (!(id in _pendingById)) return;
  const { [id]: _settled, ...rest } = _pendingById;
  _pendingById = rest;
}

function rebasePending(id: string, onto: CloudArtifact): void {
  if (!(id in _pendingById)) return;
  _pendingById = {
    ..._pendingById,
    [id]: {
      baseVersion: cloudServerVersion(onto),
      basis: artifactFingerprint(onto),
      sent: [],
      ...editStart(onto),
    },
  };
}

/** The person is asked: the account's copy is shown, and what they changed waits beside it. */
function askAboutEdit(id: string, cloud: CloudArtifact, edited?: SharedArtifact): void {
  const pending = _pendingById[id];
  const losing = localCopyOf(id) ?? edited;
  if (!losing) return;
  const mine = pending ? ownChanges(pending, losing) : { title: true, content: true };
  forgetPending(id);
  const deleted = Boolean(cloud.deletedAt);
  recordConflict({
    id,
    localTitle: mine.title || deleted ? losing.title : cloud.title,
    localContent: mine.content || deleted ? losing.content : cloud.content,
    serverContent: cloud.content,
    detectedAt: new Date().toISOString(),
    ...(deleted ? { deleted: true } : {}),
  });
}

/** The name from one place and the text from the other, when each was changed in only one. */
function combineWithCloud(id: string, cloud: CloudArtifact): boolean {
  const pending = _pendingById[id];
  const local = localCopyOf(id);
  const combined = pending && local && combineWithAccountCopy(pending, local, cloud);
  if (!combined) return false;
  if (sameArtifactText({ ...local, ...combined }, cloud)) forgetPending(id);
  else rebasePending(id, cloud);
  showText(id, combined, new Date().toISOString());
  return true;
}

/**
 * What the account's copy says about an edit still waiting here: it arrived, it
 * can go on top, or somebody else changed or deleted the artifact and the
 * person is asked. An edit made on a copy that has moved on is asked about by
 * the server's refusal, unless nothing here says what it was made on.
 */
function settlePending(id: string): void {
  const pending = _pendingById[id];
  const cloud = cloudCopyOf(id);
  const local = localCopyOf(id);
  if (!pending || !cloud || !local) return;
  const everChanged =
    Boolean(local.updatedAt) || _sharedArtifactStore.getState().getArtifactVersions(id).length > 1;
  if (pending.unconfirmed && !everChanged && !pendingEditKnows(pending, cloud)) {
    forgetPending(id);
    return;
  }
  if (cloud.deletedAt) {
    askAboutEdit(id, cloud);
    return;
  }
  if (sameArtifactText(local, cloud)) {
    forgetPending(id);
    return;
  }
  if (pending.baseVersion === cloudServerVersion(cloud)) return;
  if (pendingEditKnows(pending, cloud)) rebasePending(id, cloud);
  else if (pending.unconfirmed) askAboutEdit(id, cloud);
  else combineWithCloud(id, cloud);
}

/** Puts a text on top of what is shown: a new version, or a new name on the same one. */
function showText(
  id: string,
  text: Pick<SharedArtifact, 'title' | 'content' | 'language'>,
  updatedAt: string | undefined,
  atLeastVersion = 1,
): void {
  const local = localCopyOf(id);
  if (!local || sameArtifactText(local, { ...local, ...text })) return;
  const sameContent = local.content === text.content;
  const next: SharedArtifact = {
    ...local,
    title: text.title || local.title,
    content: text.content,
    language: text.language ?? local.language,
    updatedAt,
    version: sameContent ? local.version : Math.max(local.version + 1, atLeastVersion),
  };
  _sharedArtifactStore.setState((state) => {
    const versions = state.versionsById[id] ?? [local];
    return {
      artifacts: state.artifacts.map((artifact) => (artifact.id === id ? next : artifact)),
      versionsById: {
        ...state.versionsById,
        [id]: sameContent
          ? versions.map((version) => (version.version === local.version ? next : version))
          : [...versions, next],
      },
    };
  });
}

/** The account's newer text becomes the newest version here, unless an edit made here is waiting. */
function adoptCloudCopy(id: string): void {
  const cloud = liveCloudCopyOf(id);
  if (!cloud || id in _pendingById) return;
  const conflict = _conflictsById[id];
  // Deleted and then brought back elsewhere: the question is between two texts again.
  if (conflict?.deleted) {
    const { deleted: _deleted, ...restored } = conflict;
    recordConflict({ ...restored, serverContent: cloud.content });
  }
  showText(id, cloud, cloud.updatedAt, cloud.version);
}

function reconcileWithCloud(ids: Iterable<string>): void {
  for (const id of ids) {
    settlePending(id);
    adoptCloudCopy(id);
  }
}

/** Keeps a refused edit of an artifact no longer held here where the version control can reach it. */
function keepLosingVersion(id: string, losing: SharedArtifact): void {
  _sharedArtifactStore.setState((state) => {
    const versions = state.versionsById[id] ?? [];
    if (versions.some((version) => version.content === losing.content)) return state;
    return {
      versionsById: {
        ...state.versionsById,
        [id]: [...versions, { ...losing, version: versions.length + 1 }],
      },
    };
  });
}

/**
 * Copies are dropped with the reach of the cursor that stood for them, so a
 * chat that comes back brings its saved artifacts back too.
 */
function dropCloudCopies(dropped: (artifact: CloudArtifact) => boolean): void {
  const lost = _cloudArtifacts.filter(dropped);
  if (lost.length === 0) return;
  _cloudArtifacts = _cloudArtifacts.filter((artifact) => !lost.includes(artifact));
  for (const artifact of lost) {
    const before = BigInt(cloudServerVersion(artifact)) - BigInt(1);
    const reach = before > BigInt(0) ? before.toString() : INITIAL_ARTIFACT_CURSOR;
    if (compareServerVersions(reach, _cloudCursor) < 0) _cloudCursor = reach;
  }
}

function loadedMessage(conversationId: string, messageId: string) {
  const message = useChatStore
    .getState()
    .messagesByConversation[conversationId]?.find((candidate) => candidate.id === messageId);
  return typeof message?.content === 'string' ? { ...message, content: message.content } : null;
}

function loadedMessageContent(conversationId: string, messageId: string): string | null {
  return loadedMessage(conversationId, messageId)?.content ?? null;
}

function legacyAdoptionsFor(
  conversationId: string,
  messageId: string,
  content: string,
): LegacyArtifactIdAdoption[] {
  const key = `${conversationId}:${messageId}`;
  const cached = _legacyAdoptionsByMessage.get(key);
  if (cached?.content === content) return cached.adoptions;
  const adoptions = legacyArtifactIdAdoptions(content, { conversationId, messageId });
  _legacyAdoptionsByMessage.set(key, { content, adoptions });
  return adoptions;
}

function liveCloudCopyOf(id: string): CloudArtifact | undefined {
  const cloud = cloudCopyOf(id);
  return cloud && !cloud.deletedAt ? cloud : undefined;
}

function holdsArtifactState(id: string): boolean {
  const engine = _sharedArtifactStore.getState();
  return (
    engine.artifacts.some((artifact) => artifact.id === id) ||
    (engine.versionsById[id]?.length ?? 0) > 0
  );
}

function moveLocalArtifact(from: string, to: string): void {
  _sharedArtifactStore.setState((state) => {
    const { [from]: versions = [], ...versionsById } = state.versionsById;
    return {
      artifacts: state.artifacts.map((artifact) =>
        artifact.id === from ? { ...artifact, id: to } : artifact,
      ),
      versionsById: { ...versionsById, [to]: versions.map((version) => ({ ...version, id: to })) },
      selectedArtifactId: state.selectedArtifactId === from ? to : state.selectedArtifactId,
      editRequestedArtifactId:
        state.editRequestedArtifactId === from ? to : state.editRequestedArtifactId,
    };
  });
  if (from in _sideMap) {
    setSideEntry(to, getSideEntry(from));
    deleteSideEntry(from);
  }
  if (from in _pendingById) {
    forgetPending(from);
    _pendingById = {
      ..._pendingById,
      [to]: { baseVersion: INITIAL_ARTIFACT_CURSOR, basis: '', sent: [] },
    };
  }
  const conflict = _conflictsById[from];
  if (conflict) {
    clearConflict(from);
    recordConflict({ ...conflict, id: to });
  }
  delete _rejectedPushContentById[from];
}

/**
 * The fence parser now splits some stored messages into other blocks, so a
 * block's derived id can differ from the one its saved edits, versions and
 * selection sit under. Before a derived artifact is added fresh, what was saved
 * under the id the previous parser gave the same block moves to the new id.
 */
function adoptLegacyArtifact(conversationId: string, messageId: string, id: string): void {
  if (holdsArtifactState(id)) return;
  const content = loadedMessageContent(conversationId, messageId);
  if (content === null) return;
  const adoption = legacyAdoptionsFor(conversationId, messageId, content).find(
    (candidate) => candidate.id === id,
  );
  if (!adoption) return;
  const { legacyId } = adoption;
  const visible = mergedArtifacts().find((artifact) => artifact.id === legacyId);
  if (!visible) return;
  const { metadata: _cloudMetadata, ...seen } = visible;
  const local = _sharedArtifactStore.getState().artifacts.find((a) => a.id === legacyId);
  if (local) {
    moveLocalArtifact(legacyId, id);
    _sharedArtifactStore.getState().upsertArtifact({ ...seen, id, version: local.version });
  } else {
    _sharedArtifactStore.getState().upsertArtifact({ ...seen, id });
  }
  _legacyAdopterById.set(legacyId, id);
}

function staysDerivedOnMessage(
  message: { content: string; metadata?: { artifactDerivation?: unknown } },
  conversationId: string,
  messageId: string,
  id: string,
): boolean {
  return deriveArtifacts(message.content, {
    conversationId,
    messageId,
    include: artifactInclusionForPolicy(message.metadata?.artifactDerivation),
  }).some((artifact) => artifact.id === id);
}

/**
 * Another device already pushed the block under its new id, so the add path
 * never runs here: what this device saved under the previous id moves onto the
 * synced copy. An edit that would have been pushed and is older than the synced
 * copy is named as a conflict instead of being hidden behind it.
 */
function moveLegacyRecordOntoSyncedCopy(legacyId: string, id: string): void {
  const local = _sharedArtifactStore.getState().artifacts.find((a) => a.id === legacyId);
  if (!local) return;
  const unpushed = legacyId in _pendingById;
  moveLocalArtifact(legacyId, id);
  const adopterCloud = liveCloudCopyOf(id);
  if (!unpushed) adoptCloudCopy(id);
  if (!unpushed || !adopterCloud) return;
  const startedHere = _sharedArtifactStore
    .getState()
    .getArtifactVersions(id)
    .some((version) => version.content === adopterCloud.content);
  if (startedHere) {
    rebasePending(id, adopterCloud);
    settlePending(id);
    return;
  }
  askAboutEdit(id, adopterCloud);
  adoptCloudCopy(id);
  adoptCloudCopy(id);
}

function recordLegacyAdopters(): boolean {
  const localIds = new Set(_sharedArtifactStore.getState().artifacts.map((a) => a.id));
  const scanned = new Set<string>();
  let recorded = false;
  for (const cloud of _cloudArtifacts) {
    const { conversationId, messageId } = cloud;
    if (cloud.deletedAt || !conversationId || !messageId) continue;
    if (localIds.has(cloud.id) || _legacyAdopterById.has(cloud.id)) continue;
    const scope = `${conversationId}:${messageId}`;
    if (scanned.has(scope)) continue;
    scanned.add(scope);
    const message = loadedMessage(conversationId, messageId);
    if (message === null) continue;
    for (const { id, legacyId } of legacyAdoptionsFor(conversationId, messageId, message.content)) {
      const adopterSynced = !localIds.has(id) && liveCloudCopyOf(id) !== undefined;
      if (!localIds.has(id) && !adopterSynced) continue;
      if (
        adopterSynced &&
        localIds.has(legacyId) &&
        staysDerivedOnMessage(message, conversationId, messageId, id)
      ) {
        moveLegacyRecordOntoSyncedCopy(legacyId, id);
        localIds.delete(legacyId);
        localIds.add(id);
        recorded = true;
      }
      if (_legacyAdopterById.get(legacyId) === id) continue;
      _legacyAdopterById.set(legacyId, id);
      recorded = true;
    }
  }
  return recorded;
}

const _temporaryConversationIdsSeen = new Set<string>();

function noteTemporaryConversations(
  conversations: ReadonlyArray<{ id: string; isTemporary?: boolean }>,
): void {
  for (const conversation of conversations) {
    if (conversation.isTemporary) _temporaryConversationIdsSeen.add(conversation.id);
    else _temporaryConversationIdsSeen.delete(conversation.id);
  }
}

function temporaryConversationIds(): Set<string> {
  noteTemporaryConversations(useChatStore.getState().conversations);
  return new Set(_temporaryConversationIdsSeen);
}

let _persistDegraded = false;

export function isArtifactPersistenceDegraded(): boolean {
  return _persistDegraded;
}

let _lastRaw: string | null = null;
let _lastRecord: ArtifactRecord = emptyRecord();
let _writtenParts: readonly unknown[] = [];
let _recordBusy = false;

function heldParts(): readonly unknown[] {
  const { artifacts, versionsById, selectedArtifactId } = _sharedArtifactStore.getState();
  return [
    _ownerId,
    _cloudCursor,
    _cloudArtifacts,
    _pendingById,
    _conflictsById,
    artifacts,
    versionsById,
    selectedArtifactId,
    [...temporaryConversationIds()].sort().join(),
    _onlyOpenedIds,
  ];
}

function heldRecord(): ArtifactRecord {
  const { artifacts, versionsById, selectedArtifactId } = _sharedArtifactStore.getState();
  return {
    ownerId: _ownerId,
    cursor: _cloudCursor,
    cloudArtifacts: _cloudArtifacts,
    pendingById: _pendingById,
    conflictsById: _conflictsById,
    artifacts,
    versionsById,
    selectedArtifactId,
  };
}

/** The shared key, or the one beside it while a newer release has written the shared one. */
let _recordKey = ARTIFACT_RECORD_KEY;

function currentRecordKey(): string {
  const shared = readRawArtifactRecord(ARTIFACT_RECORD_KEY);
  if (shared !== null && shared === _lastRaw && _recordKey === ARTIFACT_RECORD_KEY) {
    return _recordKey;
  }
  const key =
    shared !== null && artifactRecordRelease(shared) === 'newer'
      ? ARTIFACT_RECORD_KEY_BESIDE_NEWER
      : ARTIFACT_RECORD_KEY;
  if (key !== _recordKey) {
    _recordKey = key;
    _lastRaw = null;
    _lastRecord = emptyRecord(_ownerId);
  }
  return key;
}

/** What the record of this browser holds: no temporary chat, and no code that was only opened. */
function recordToWrite(record: ArtifactRecord): ArtifactRecord {
  const temporaryIds = temporaryConversationIds();
  if (temporaryIds.size === 0 && _onlyOpenedIds.size === 0) return record;
  const artifacts = record.artifacts.filter(
    (artifact) =>
      !isOnlyOpened(artifact.id) &&
      (!artifact.conversationId || !temporaryIds.has(artifact.conversationId)),
  );
  const keptIds = new Set(artifacts.map((artifact) => artifact.id));
  const kept = <T>(byId: Record<string, T>): Record<string, T> =>
    Object.fromEntries(Object.entries(byId).filter(([id]) => keptIds.has(id)));
  return {
    ...record,
    artifacts,
    versionsById: kept(record.versionsById),
    pendingById: kept(record.pendingById),
    selectedArtifactId: keptIds.has(record.selectedArtifactId ?? '')
      ? record.selectedArtifactId
      : null,
  };
}

function takeRecord(record: ArtifactRecord): void {
  _ownerId = record.ownerId;
  _cloudCursor = record.cursor;
  _cloudArtifacts = record.cloudArtifacts;
  _pendingById = record.pendingById;
  _conflictsById = record.conflictsById;
  _sharedArtifactStore.setState({
    artifacts: record.artifacts,
    versionsById: record.versionsById,
    selectedArtifactId: record.selectedArtifactId,
  });
  reconcileWithCloud(record.artifacts.map((artifact) => artifact.id));
}

function mergedConflicts(theirs: ArtifactRecord): Record<string, ArtifactConflict> {
  const merged: Record<string, ArtifactConflict> = {};
  for (const id of new Set([
    ...Object.keys(_conflictsById),
    ...Object.keys(theirs.conflictsById),
  ])) {
    const unchangedThere =
      JSON.stringify(theirs.conflictsById[id]) === JSON.stringify(_lastRecord.conflictsById[id]);
    const conflict = unchangedThere ? _conflictsById[id] : theirs.conflictsById[id];
    if (conflict) merged[id] = conflict;
  }
  return merged;
}

/** Takes in what another tab of this account wrote since this one last read or wrote the record. */
function takeOtherTabRecord(theirs: ArtifactRecord): void {
  const selected = _sharedArtifactStore.getState().selectedArtifactId;
  noLongerOnlyOpened(theirs.artifacts.map((artifact) => artifact.id));
  const merged = mergeArtifactRecords(_lastRecord, heldRecord(), theirs);
  const conflictsById = mergedConflicts(theirs);
  const stillThere =
    selected === null ||
    merged.artifacts.some((artifact) => artifact.id === selected) ||
    merged.cloudArtifacts.some((artifact) => artifact.id === selected);
  takeRecord({
    ...merged,
    conflictsById,
    selectedArtifactId: stillThere ? selected : (merged.artifacts[0]?.id ?? null),
  });
}

/**
 * A tab still running the release before this one writes its own record over
 * the shared one. Its edits of artifacts held here are taken in, the rest of
 * it is old, and the caller writes this tab's record back.
 */
function takeOlderReleaseEdits(raw: string): void {
  const theirs = parseArtifactRecord(raw);
  if (!theirs) return;
  const edits = theirs.artifacts.filter(
    (artifact) =>
      theirs.pendingById[artifact.id] &&
      localCopyOf(artifact.id) &&
      !_sharedArtifactStore
        .getState()
        .getArtifactVersions(artifact.id)
        .some((version) => sameArtifactText(version, artifact)),
  );
  if (edits.length === 0) return;
  noLongerOnlyOpened(edits.map((artifact) => artifact.id));
  const merged = mergeArtifactRecords(emptyRecord(_ownerId), heldRecord(), {
    ...theirs,
    artifacts: edits,
  });
  takeRecord({
    ...merged,
    conflictsById: _conflictsById,
    selectedArtifactId: _sharedArtifactStore.getState().selectedArtifactId,
  });
}

function belongsElsewhere(record: ArtifactRecord | null): boolean {
  return Boolean(record?.ownerId) && record?.ownerId !== _ownerId;
}

/**
 * Everything this tab holds goes out as one record, after taking in what
 * another tab put there. The record of another account is never written over
 * except by `claim`, when that account's session has ended here.
 */
function flushArtifactRecord({ claim = false } = {}): void {
  if (_recordBusy || typeof window === 'undefined') return;
  const parts = heldParts();
  if (!claim && parts.every((part, index) => part === _writtenParts[index])) return;
  _recordBusy = true;
  try {
    const key = currentRecordKey();
    const raw = readRawArtifactRecord(key);
    if (raw !== null && raw !== _lastRaw) {
      if (artifactRecordRelease(raw) === 'older') takeOlderReleaseEdits(raw);
      const theirs = artifactRecordRelease(raw) === 'this' ? parseArtifactRecord(raw) : null;
      if (belongsElsewhere(theirs)) {
        if (!claim) return;
      } else if (theirs) {
        takeOtherTabRecord(theirs);
      }
    }
    const written = writeArtifactRecord(key, recordToWrite(heldRecord()));
    _writtenParts = heldParts();
    if (written) {
      _lastRaw = written.raw;
      _lastRecord = written.record;
    }
    if (_persistDegraded === (written === null)) return;
    _persistDegraded = written === null;
    notifyArtifactSubscribers();
  } finally {
    _recordBusy = false;
  }
}

function readOtherTabRecord(event: StorageEvent): void {
  const shared = event.key === null || event.key === ARTIFACT_RECORD_KEY;
  if (!shared && event.key !== ARTIFACT_RECORD_KEY_BESIDE_NEWER) return;
  const before = _lastRaw;
  const key = currentRecordKey();
  const raw = readRawArtifactRecord(key);
  if (shared && event.newValue === null) {
    // Another tab signed out or left the workspace: nothing of it is written back from here.
    if (raw !== null && raw === before) removeArtifactRecord(key);
    _lastRaw = null;
    _lastRecord = emptyRecord(_ownerId);
    forgetEverythingHeld();
    if (raw === before) return;
  }
  if (raw === null || raw === _lastRaw) return;
  const theirs = artifactRecordRelease(raw) === 'this' ? parseArtifactRecord(raw) : null;
  if (!theirs) {
    _writtenParts = [];
    flushArtifactRecord();
    return;
  }
  if (belongsElsewhere(theirs)) return;
  _recordBusy = true;
  try {
    takeOtherTabRecord(theirs);
    _lastRaw = raw;
    _lastRecord = theirs;
    _writtenParts = heldParts();
  } finally {
    _recordBusy = false;
  }
  if (holdsUnsentEditsBeyond(recordToWrite(heldRecord()), theirs)) {
    _writtenParts = [];
    flushArtifactRecord();
  }
}

function loadArtifactRecord(): void {
  const key = currentRecordKey();
  const raw = readRawArtifactRecord(key);
  const record = raw === null ? null : parseArtifactRecord(raw);
  _lastRaw = raw;
  _lastRecord = record ?? emptyRecord();
  const besideRaw =
    key === ARTIFACT_RECORD_KEY ? readRawArtifactRecord(ARTIFACT_RECORD_KEY_BESIDE_NEWER) : null;
  const beside = besideRaw === null ? null : parseArtifactRecord(besideRaw);
  _recordBusy = true;
  try {
    if (record) takeRecord(record);
    if (beside && (!record || beside.ownerId === record.ownerId)) {
      _lastRecord = emptyRecord();
      _ownerId ??= beside.ownerId;
      takeOtherTabRecord(beside);
      _lastRecord = record ?? emptyRecord();
    } else {
      _writtenParts = heldParts();
    }
  } finally {
    _recordBusy = false;
  }
  if (besideRaw === null) return;
  if (beside) flushArtifactRecord();
  removeArtifactRecord(ARTIFACT_RECORD_KEY_BESIDE_NEWER);
}

function forgetEverythingHeld(): void {
  _epoch += 1;
  _recordBusy = true;
  try {
    clearSideMap();
    _cloudArtifacts = [];
    _cloudCursor = INITIAL_ARTIFACT_CURSOR;
    _pendingById = {};
    _conflictsById = {};
    _cloudSyncStatus = 'idle';
    _cloudSyncError = null;
    _inFlightPushById = new Map();
    _rejectedPushContentById = {};
    _removedEditIds = new Set();
    _onlyOpenedIds = new Set();
    _legacyAdopterById = new Map();
    _legacyAdoptionsByMessage = new Map();
    _sharedArtifactStore.getState().clearAll();
    _writtenParts = heldParts();
  } finally {
    _recordBusy = false;
  }
}

function forgetArtifactRecord(): void {
  const key = currentRecordKey();
  const raw = readRawArtifactRecord(key);
  if (raw !== null && !belongsElsewhere(parseArtifactRecord(raw))) removeArtifactRecord(key);
  _lastRaw = null;
  _lastRecord = emptyRecord(_ownerId);
  forgetEverythingHeld();
}

/**
 * Binds what this tab holds to the signed-in account. A record saved before
 * accounts were named in it belongs to whoever is signed in, because signing
 * out removes it; a record of another account is dropped, never shown.
 */
export function bindArtifactAccount(userId: string): void {
  if (_ownerId !== null && _ownerId !== userId) {
    forgetEverythingHeld();
    _lastRecord = emptyRecord();
  }
  _ownerId = userId;
  removeSeparateArtifactCursors();
  flushArtifactRecord({ claim: true });
}

/**
 * Puts back what an account had not sent when its session ended here, on top of what is held now.
 * False when it is not this account's, or when the browser has no room to store it.
 */
export function takeKeptArtifactRecord(raw: string, accountId: string): boolean {
  const kept = parseArtifactRecord(raw);
  if (!kept || kept.ownerId !== accountId) return false;
  if (_ownerId !== null && _ownerId !== accountId) return false;
  _ownerId = accountId;
  _recordBusy = true;
  try {
    const conflictsById = { ...kept.conflictsById, ..._conflictsById };
    takeRecord({
      ...mergeArtifactRecords(emptyRecord(accountId), heldRecord(), kept),
      conflictsById,
      selectedArtifactId: _sharedArtifactStore.getState().selectedArtifactId,
    });
  } finally {
    _recordBusy = false;
  }
  _writtenParts = [];
  flushArtifactRecord();
  return !_persistDegraded;
}

export function readArtifactCloudCursor(): string {
  return _cloudCursor;
}

export function commitArtifactCloudCursor(cursor: string): void {
  if (cursor === _cloudCursor) return;
  _cloudCursor = cursor;
  notifyArtifactSubscribers();
}

/** Changes when everything held here was dropped, so an answer asked for before then is not used. */
export function artifactStateEpoch(): number {
  return _epoch;
}

export interface UnsentArtifactEdit {
  id: string;
  title: string;
}

/** Edits that exist only in this browser: on their way to the account, or waiting for an answer. */
export function unsentArtifactEdits(): UnsentArtifactEdit[] {
  const { artifacts, versionsById } = _sharedArtifactStore.getState();
  return artifacts
    .filter(
      (artifact) =>
        artifact.id in _conflictsById ||
        (artifact.id in _pendingById &&
          ((versionsById[artifact.id]?.length ?? 0) > 1 ||
            toArtifactPushItem(artifact, INITIAL_ARTIFACT_CURSOR) !== null)),
    )
    .map((artifact) => ({ id: artifact.id, title: artifact.title || 'Untitled' }));
}

export function artifactTitleOf(id: string): string | null {
  return mergedArtifacts().find((artifact) => artifact.id === id)?.title || null;
}

if (typeof window !== 'undefined') {
  loadArtifactRecord();
  window.addEventListener('storage', readOtherTabRecord);
}

_sharedArtifactStore.subscribe(() => {
  flushArtifactRecord();
});

type ArtifactsStoreReturn = {
  artifacts: Artifact[];
  selectedArtifactId: string | null;
  panelOpen: boolean;
  editRequestedArtifactId: string | null;
  cloudSyncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  cloudSyncError: string | null;
  persistenceDegraded: boolean;
  /** Pushes the server refused, keyed by artifact id, awaiting the user's answer. */
  artifactConflicts: Record<string, ArtifactConflict>;

  addArtifact: (artifact: Omit<Artifact, 'createdAt'> & { createdAt?: Date }) => string;
  addArtifactForMessage: (
    messageId: string,
    artifact: ArtifactData,
    conversationId?: string,
  ) => void;
  upsertArtifact: (artifact: ArtifactInput) => void;
  /** The person's own change: a new version on top of what is shown, waiting for the account. */
  saveArtifactEdit: (id: string, content: string) => boolean;
  retainPartialArtifact: (artifact: ArtifactInput) => PartialArtifactRetention;
  markArtifactInterrupted: (id: string) => boolean;
  removeArtifact: (id: string) => void;
  selectArtifact: (id: string | null) => void;
  openArtifactForEditing: (id: string) => void;
  /** Opens code of an answer in the editor. It becomes a file of the chat with the first change. */
  openCodeForEditing: (messageId: string, code: ArtifactData, conversationId?: string) => void;
  /** Makes opened code a file of the chat, for whatever needs it to be one. */
  keepOpenedCode: (id: string) => void;
  clearEditRequest: () => void;
  togglePanel: () => void;
  setPanelOpen: (open: boolean) => void;
  autoOpenPanel: () => void;
  clearArtifacts: () => void;
  clearArtifactsForMessage: (messageId: string) => void;
  clearArtifactsForConversation: (conversationId: string) => void;
  getMessageArtifacts: (messageId: string) => Artifact[];
  getConversationArtifacts: (conversationId: string) => Artifact[];
  getArtifactVersions: (id: string) => SharedArtifact[];
  /** True once somebody changed the text, here or on another device, so nothing may re-derive it. */
  holdsSavedChange: (id: string) => boolean;
  resolveArtifactConflict: (id: string, keep: 'mine' | 'theirs') => boolean;
  restoreArtifactVersion: (id: string, versionIndex: number) => boolean;
  renameArtifact: (id: string, title: string) => boolean;
  forkArtifact: (id: string, content?: string) => string | null;
  applyCloudArtifactDeltas: (deltas: ReadonlyArray<ArtifactWireDelta>) => void;
  collectArtifactPushBatch: () => ArtifactSyncPushItem[];
  markArtifactPushSent: () => void;
  applyArtifactPushResult: (result: ChatSyncPushResponse) => void;
  clearCloudArtifacts: () => void;
  setCloudSyncStatus: (
    status: 'idle' | 'syncing' | 'synced' | 'error',
    error?: string | null,
  ) => void;
  reset: () => void;
  reloadFromStorage: () => void;
};

const actions = {
  retainPartialArtifact(artifact: ArtifactInput): PartialArtifactRetention {
    const { id } = artifact;
    const engine = _sharedArtifactStore.getState();
    const known =
      engine.artifacts.some((existing) => existing.id === id) ||
      _cloudArtifacts.some((existing) => existing.id === id) ||
      (engine.versionsById[id]?.length ?? 0) > 0 ||
      Object.prototype.hasOwnProperty.call(_conflictsById, id) ||
      _inFlightPushById.has(id) ||
      Object.prototype.hasOwnProperty.call(_rejectedPushContentById, id) ||
      id in _pendingById ||
      _removedEditIds.has(id) ||
      Object.prototype.hasOwnProperty.call(_sideMap, id);

    if (known) {
      const visible = mergedArtifacts().find((existing) => existing.id === id);
      if (!visible) return 'blocked';
      return visible.content === artifact.content ? 'unchanged' : 'preserved';
    }

    actions.upsertArtifact(artifact);
    return 'created';
  },

  markArtifactInterrupted(id: string): boolean {
    if (!mergedArtifacts().some((visible) => visible.id === id)) return false;
    if (getSideEntry(id).interrupted === true) return true;
    setSideEntry(id, { interrupted: true });
    notifyArtifactSubscribers();
    return true;
  },

  addArtifact(artifact: Omit<Artifact, 'createdAt'> & { createdAt?: Date }): string {
    const id = artifact.id || crypto.randomUUID();
    actions.upsertArtifact({ ...artifact, id, createdAt: artifact.createdAt ?? new Date() });
    return id;
  },

  upsertArtifact(artifact: ArtifactInput): void {
    const normalized = normalizeInput(artifact);
    const id = normalized.id;
    const heldBefore = localCopyOf(id) !== undefined;
    const existing = ensureLocalCopy(id);
    const side = {
      computeSession: normalized.computeSession,
      generatedFile: normalized.generatedFile,
      artifactManifest: normalized.artifactManifest,
      interrupted: normalized.interrupted,
    };

    if (!heldBefore) {
      setSideEntry(id, side);
      if (!existing) {
        markEdited(id);
        _sharedArtifactStore.getState().upsertArtifact(toSharedArtifact(normalized));
      }
      if (!_sharedArtifactStore.getState().selectedArtifactId) {
        _sharedArtifactStore.getState().selectArtifact(id);
      }
      // Without a date this is a text read out of the reply again, which is
      // older than whatever the account has saved for it since.
      if (!existing || !artifact.createdAt) return;
    }
    if (!existing) return;

    const nextConversationId = normalized.conversationId ?? existing.conversationId;
    const existingAsInput: ArtifactInput = {
      id: existing.id,
      type: existing.type as ArtifactData['type'],
      title: existing.title,
      language: existing.language ?? existing.type,
      content: existing.content,
      messageId: existing.messageId ?? '',
      conversationId: existing.conversationId,
      ...getSideEntry(id),
    };
    const contentChanged = !artifactsContentEqual(normalized, existingAsInput);
    const bringsBackAnEarlierText =
      normalized.content !== existing.content &&
      _sharedArtifactStore
        .getState()
        .getArtifactVersions(id)
        .some((version) => version.content === normalized.content);

    if (contentChanged && !bringsBackAnEarlierText) {
      setSideEntry(id, side);
      const next = toSharedArtifact({ ...normalized, conversationId: nextConversationId });
      if (!sameArtifactText(next, existing)) markEdited(id);
      _sharedArtifactStore.getState().upsertArtifact(next);
    } else if (nextConversationId !== existing.conversationId) {
      _sharedArtifactStore.setState((s) => ({
        artifacts: s.artifacts.map((a) =>
          a.id === id ? { ...a, conversationId: nextConversationId } : a,
        ),
      }));
    }
  },

  saveArtifactEdit(id: string, content: string): boolean {
    const current = ensureLocalCopy(id);
    if (!current || current.content === content) return false;
    markEdited(id);
    _sharedArtifactStore
      .getState()
      .upsertArtifact({ ...current, content, updatedAt: new Date().toISOString() });
    return true;
  },

  removeArtifact(id: string): void {
    if (id in _pendingById && !_pendingById[id]?.unconfirmed) _removedEditIds.add(id);
    forgetPending(id);
    _sharedArtifactStore.getState().removeArtifact(id);
    deleteSideEntry(id);
    const remaining = _sharedArtifactStore.getState().artifacts;
    if (!remaining.some((a) => a.id === _sharedArtifactStore.getState().selectedArtifactId)) {
      _sharedArtifactStore.getState().selectArtifact(remaining[0]?.id ?? null);
    }
    if (remaining.length === 0) {
      _sharedArtifactStore.getState().setPanelOpen(false);
    }
  },

  selectArtifact(id: string | null): void {
    _sharedArtifactStore.getState().selectArtifact(id);
  },

  openArtifactForEditing(id: string): void {
    _sharedArtifactStore.getState().openArtifactForEditing(id);
  },

  openCodeForEditing(messageId: string, code: ArtifactData, conversationId?: string): void {
    const { id } = code;
    // Words typed before and not saved yet belong to a file, so that they are kept as in any other.
    if (!holdsArtifactState(id) && !cloudCopyOf(id) && readArtifactDraft(id) === null) {
      _onlyOpenedIds = new Set(_onlyOpenedIds).add(id);
    }
    actions.addArtifactForMessage(messageId, code, conversationId);
    if (isTabularArtifact(code)) _sharedArtifactStore.getState().openArtifact(id);
    else actions.openArtifactForEditing(id);
  },

  keepOpenedCode(id: string): void {
    if (!_onlyOpenedIds.has(id)) return;
    noLongerOnlyOpened([id]);
    notifyArtifactSubscribers();
  },

  clearEditRequest(): void {
    _sharedArtifactStore.getState().clearEditRequest();
  },

  togglePanel(): void {
    _sharedArtifactStore.getState().togglePanel();
  },

  setPanelOpen(open: boolean): void {
    _sharedArtifactStore.getState().setPanelOpen(open);
  },

  autoOpenPanel(): void {
    if (isArtifactPanelOverlayViewport()) return;
    _sharedArtifactStore.getState().setPanelOpen(true);
  },

  clearArtifacts(): void {
    forgetArtifactRecord();
  },

  addArtifactForMessage(messageId: string, artifact: ArtifactData, conversationId?: string): void {
    if (conversationId) adoptLegacyArtifact(conversationId, messageId, artifact.id);
    const existing = _sharedArtifactStore.getState().artifacts;
    if (existing.some((a) => a.id === artifact.id)) return;

    const normalized = normalizeInput({
      ...artifact,
      messageId,
      conversationId,
      title: artifact.title || 'Untitled',
      language: artifact.language || artifact.type,
    });
    setSideEntry(normalized.id, {
      computeSession: normalized.computeSession,
      generatedFile: normalized.generatedFile,
      artifactManifest: normalized.artifactManifest,
      interrupted: normalized.interrupted,
    });
    _sharedArtifactStore.getState().upsertArtifact(toSharedArtifact(normalized));
    adoptCloudCopy(normalized.id);
    if (!_sharedArtifactStore.getState().selectedArtifactId) {
      _sharedArtifactStore.getState().selectArtifact(normalized.id);
    }
  },

  getMessageArtifacts(messageId: string): Artifact[] {
    return mergedArtifacts()
      .filter((artifact) => artifact.messageId === messageId && !isOnlyOpened(artifact.id))
      .map(toArtifact);
  },

  getConversationArtifacts(conversationId: string): Artifact[] {
    return mergedArtifacts()
      .filter((artifact) => artifact.conversationId === conversationId)
      .map(toArtifact);
  },

  getArtifactVersions(id: string): SharedArtifact[] {
    return _sharedArtifactStore.getState().getArtifactVersions(id);
  },

  holdsSavedChange(id: string): boolean {
    const held = _sharedArtifactStore.getState().getArtifactVersions(id).length;
    return held > 1 || (liveCloudCopyOf(id)?.version ?? 0) > 1;
  },

  /**
   * The user's answer to a refused push. Keeping theirs accepts the server copy
   * that is already live. Keeping mine puts the refused text on top of it as a
   * new version, made on the server version the refusal reported.
   */
  resolveArtifactConflict(id: string, keep: 'mine' | 'theirs'): boolean {
    const conflict = _conflictsById[id];
    if (!conflict) return false;
    clearConflict(id);
    if (conflict.deleted) return answerDeletedConflict(conflict, keep);
    adoptCloudCopy(id);

    const current = keep === 'mine' ? ensureLocalCopy(id) : undefined;
    if (current) {
      delete _rejectedPushContentById[id];
      markEdited(id);
      _sharedArtifactStore.getState().upsertArtifact({
        ...current,
        title: conflict.localTitle || current.title,
        content: conflict.localContent,
        updatedAt: new Date().toISOString(),
      });
    }
    notifyArtifactSubscribers();
    return true;
  },

  /**
   * A separate artifact that starts from what this one says now (§23 Fork).
   *
   * The copy takes a new id and an empty version history, so editing it never
   * writes a version onto the original and restoring the original never
   * reaches the copy. `content` lets the caller fork the version on screen
   * rather than the latest, which is the case a reader forking an older
   * version is actually in.
   */
  forkArtifact(id: string, content?: string): string | null {
    const source = ensureLocalCopy(id);
    if (!source) return null;
    const side = getSideEntry(id);
    const forkId = crypto.randomUUID();
    markEdited(forkId);
    const forked: ArtifactInput = {
      id: forkId,
      type: source.type as ArtifactData['type'],
      title: forkedArtifactTitle(source.title || 'Untitled'),
      language: source.language ?? (source.type as string),
      content: content ?? source.content,
      messageId: source.messageId ?? '',
      ...(source.conversationId ? { conversationId: source.conversationId } : {}),
      ...(side.computeSession ? { computeSession: side.computeSession } : {}),
      ...(side.artifactManifest ? { artifactManifest: side.artifactManifest } : {}),
    };
    const normalized = normalizeInput(forked);
    setSideEntry(forkId, {
      ...(normalized.computeSession ? { computeSession: normalized.computeSession } : {}),
      ...(normalized.artifactManifest ? { artifactManifest: normalized.artifactManifest } : {}),
    });
    _sharedArtifactStore.getState().upsertArtifact(toSharedArtifact(normalized));
    _sharedArtifactStore.getState().selectArtifact(forkId);
    return forkId;
  },

  renameArtifact(id: string, title: string): boolean {
    const nextTitle = normalizeArtifactTitle(title);
    if (!nextTitle) return false;
    const current = ensureLocalCopy(id);
    if (!current || current.title === nextTitle) return false;
    const updatedAt = new Date().toISOString();
    markEdited(id);
    _sharedArtifactStore.setState((s) => ({
      artifacts: s.artifacts.map((a) => (a.id === id ? { ...a, title: nextTitle, updatedAt } : a)),
      versionsById: {
        ...s.versionsById,
        [id]: (s.versionsById[id] ?? [current]).map((version) =>
          version.version === current.version
            ? { ...version, title: nextTitle, updatedAt }
            : version,
        ),
      },
    }));
    return true;
  },

  restoreArtifactVersion(id: string, versionIndex: number): boolean {
    const versions = _sharedArtifactStore.getState().getArtifactVersions(id);
    const target = versions[versionIndex];
    if (!target) return false;

    const current = _sharedArtifactStore.getState().artifacts.find((a) => a.id === id);
    if (!current || current.content === target.content) return false;

    markEdited(id);
    _sharedArtifactStore.getState().upsertArtifact({
      ...current,
      content: target.content,
      updatedAt: new Date().toISOString(),
    });
    return true;
  },

  clearArtifactsForMessage(messageId: string): void {
    const toRemove = _sharedArtifactStore
      .getState()
      .artifacts.filter((a) => a.messageId === messageId)
      .map((a) => a.id);
    for (const id of toRemove) forgetPending(id);

    _sharedArtifactStore.setState((s) => {
      const versionsById = { ...s.versionsById };
      for (const id of toRemove) delete versionsById[id];
      return {
        artifacts: s.artifacts.filter((a) => a.messageId !== messageId),
        versionsById,
      };
    });
    for (const id of toRemove) deleteSideEntry(id);
    const remaining = _sharedArtifactStore.getState().artifacts;
    if (!remaining.some((a) => a.id === _sharedArtifactStore.getState().selectedArtifactId)) {
      _sharedArtifactStore.getState().selectArtifact(remaining[0]?.id ?? null);
    }
    if (remaining.length === 0) {
      _sharedArtifactStore.getState().setPanelOpen(false);
    }
  },

  clearArtifactsForConversation(conversationId: string): void {
    _temporaryConversationIdsSeen.delete(conversationId);
    const doomed = _sharedArtifactStore
      .getState()
      .artifacts.filter((a) => a.conversationId === conversationId)
      .map((a) => a.id);
    if (doomed.length === 0) return;

    for (const id of doomed) {
      deleteSideEntry(id);
      forgetPending(id);
      clearConflict(id);
    }
    dropCloudCopies((a) => a.conversationId === conversationId);
    _sharedArtifactStore.getState().clearConversation(conversationId);

    const remaining = _sharedArtifactStore.getState().artifacts;
    if (!remaining.some((a) => a.id === _sharedArtifactStore.getState().selectedArtifactId)) {
      _sharedArtifactStore.getState().selectArtifact(remaining[0]?.id ?? null);
    }
    if (remaining.length === 0) {
      _sharedArtifactStore.getState().setPanelOpen(false);
    }
  },

  applyCloudArtifactDeltas(deltas: ReadonlyArray<ArtifactWireDelta>): void {
    const news = deltas.filter((delta) => {
      const held = cloudCopyOf(delta.id);
      return !held || compareServerVersions(delta.server_version, cloudServerVersion(held)) > 0;
    });
    _cloudArtifacts = applySharedArtifactDeltas(_cloudArtifacts, news);
    recordLegacyAdopters();
    reconcileWithCloud(news.map((delta) => delta.id));

    const visibleArtifacts = mergedArtifacts();
    const selectedArtifactId = _sharedArtifactStore.getState().selectedArtifactId;
    if (
      selectedArtifactId &&
      !visibleArtifacts.some((artifact) => artifact.id === selectedArtifactId)
    ) {
      _sharedArtifactStore.getState().selectArtifact(visibleArtifacts[0]?.id ?? null);
    } else {
      notifyArtifactSubscribers();
    }
  },

  collectArtifactPushBatch(): ArtifactSyncPushItem[] {
    const batch: ArtifactSyncPushItem[] = [];
    const snapshots = new Map<string, CloudArtifact>();
    const temporaryIds = temporaryConversationIds();
    const { messagesByConversation } = useChatStore.getState();
    const answeredOnDevice = new Map<string, boolean>();
    const staysOffTheAccount = (conversationId: string): boolean => {
      if (temporaryIds.has(conversationId)) return true;
      const known = answeredOnDevice.get(conversationId);
      if (known !== undefined) return known;
      const holdsLocalTurns = conversationHoldsLocalTurns(
        messagesByConversation[conversationId] ?? [],
      );
      answeredOnDevice.set(conversationId, holdsLocalTurns);
      return holdsLocalTurns;
    };

    for (const artifact of _sharedArtifactStore.getState().artifacts) {
      if (batch.length >= MAX_ARTIFACTS_PER_PUSH) break;
      if (isOnlyOpened(artifact.id)) continue;
      if (artifact.conversationId !== undefined && staysOffTheAccount(artifact.conversationId)) {
        continue;
      }
      if (_rejectedPushContentById[artifact.id] === artifact.content) continue;
      const cloud = cloudCopyOf(artifact.id);
      if (cloud?.deletedAt) continue;
      const pending = _pendingById[artifact.id];
      if (cloud && !pending) continue;
      const item = toArtifactPushItem(artifact, pending?.baseVersion ?? INITIAL_ARTIFACT_CURSOR);
      if (!item) continue;
      batch.push(item);
      snapshots.set(artifact.id, { ...artifact });
    }

    _inFlightPushById = snapshots;
    return batch;
  },

  /** Written before the request leaves, so a reload that loses the answer still knows the edit was its own. */
  markArtifactPushSent(): void {
    let marked = false;
    for (const [id, sent] of _inFlightPushById) {
      const pending = _pendingById[id];
      const fingerprint = artifactFingerprint(sent);
      if (!pending || pending.sent.includes(fingerprint)) continue;
      _pendingById = {
        ..._pendingById,
        [id]: { ...pending, sent: [...pending.sent, fingerprint].sort() },
      };
      marked = true;
    }
    if (marked) notifyArtifactSubscribers();
  },

  applyArtifactPushResult(result: ChatSyncPushResponse): void {
    const landed = (id: string, copy: CloudArtifact): void => {
      recordCloudCopy(copy);
      const local = localCopyOf(id);
      if (local && !sameArtifactText(local, copy)) rebasePending(id, copy);
      else forgetPending(id);
      delete _rejectedPushContentById[id];
    };

    for (const row of result.applied.artifacts) {
      const pushed = _inFlightPushById.get(row.id);
      if (!pushed) continue;
      landed(row.id, {
        ...pushed,
        metadata: { ...pushed.metadata, serverVersion: row.server_version },
      });
    }

    for (const refused of result.conflicts.artifacts) {
      const { id } = refused;
      const pushed = _inFlightPushById.get(id);
      if (!refused.current) {
        if (pushed) _rejectedPushContentById[id] = pushed.content;
        continue;
      }
      const server = wireToCloudArtifact(refused.current);
      const pending = _pendingById[id];
      if (
        (pushed && sameArtifactText(pushed, server)) ||
        (pending && pendingEditKnows(pending, server))
      ) {
        landed(id, server);
        continue;
      }
      recordCloudCopy(server);
      // The panel now shows the server's content, so a marker describing the
      // local copy no longer applies.
      setSideEntry(id, { interrupted: false });
      const local = localCopyOf(id);
      if (!server.deletedAt && combineWithCloud(id, server)) continue;
      // A text read out of the reply again was nobody's edit: the saved copy replaces it unasked.
      if (pending) askAboutEdit(id, server);
      else if (!local && pushed && !server.deletedAt) {
        keepLosingVersion(id, pushed);
        askAboutEdit(id, server, pushed);
      }
      adoptCloudCopy(id);
    }

    _inFlightPushById = new Map();
    notifyArtifactSubscribers();
  },

  clearCloudArtifacts(): void {
    _inFlightPushById = new Map();
    _rejectedPushContentById = {};
    if (
      _cloudArtifacts.length === 0 &&
      _cloudCursor === INITIAL_ARTIFACT_CURSOR &&
      _cloudSyncStatus === 'idle' &&
      !_cloudSyncError
    ) {
      return;
    }
    _cloudArtifacts = [];
    _cloudCursor = INITIAL_ARTIFACT_CURSOR;
    _cloudSyncStatus = 'idle';
    _cloudSyncError = null;
    notifyArtifactSubscribers();
  },

  setCloudSyncStatus(
    status: 'idle' | 'syncing' | 'synced' | 'error',
    error: string | null = null,
  ): void {
    _cloudSyncStatus = status;
    _cloudSyncError = error;
    notifyArtifactSubscribers();
  },

  reset(): void {
    forgetArtifactRecord();
  },

  reloadFromStorage(): void {
    forgetEverythingHeld();
    loadArtifactRecord();
  },
};

/** The account's copy is gone for good, so the edit goes on under an id of its own or not at all. */
function answerDeletedConflict(conflict: ArtifactConflict, keep: 'mine' | 'theirs'): boolean {
  const source = localCopyOf(conflict.id);
  if (keep === 'mine' && source) {
    // The same on every device and in every tab, so that one edit does not become two artifacts.
    const id = keptEditArtifactId(
      source.conversationId,
      conflict.id,
      cloudServerVersion(cloudCopyOf(conflict.id)),
    );
    ensureLocalCopy(id);
    markEdited(id);
    _sharedArtifactStore.getState().upsertArtifact({
      ...source,
      id,
      title: conflict.localTitle || source.title,
      content: conflict.localContent,
      version: 1,
      createdAt: new Date().toISOString(),
    });
    _sharedArtifactStore.getState().selectArtifact(id);
  }
  actions.removeArtifact(conflict.id);
  return true;
}

type Selector<T> = (state: ArtifactsStoreReturn) => T;

function buildStoreSlice(): ArtifactsStoreReturn {
  const { selectedArtifactId, panelOpen, editRequestedArtifactId } =
    _sharedArtifactStore.getState();
  return {
    artifacts: mergedArtifacts().map(toArtifact),
    selectedArtifactId,
    panelOpen,
    editRequestedArtifactId,
    cloudSyncStatus: _cloudSyncStatus,
    cloudSyncError: _cloudSyncError,
    persistenceDegraded: _persistDegraded,
    artifactConflicts: _conflictsById,
    ...actions,
  };
}

export function useArtifactsStore<T = ArtifactsStoreReturn>(selector?: Selector<T>): T {
  const sharedState = useStore(_sharedArtifactStore);
  void sharedState;
  const slice = buildStoreSlice();
  if (selector) return selector(slice);
  return slice as T;
}

function findDeletedConversationIds(
  previous: { conversations: { id: string }[]; messagesByConversation: Record<string, unknown> },
  next: { conversations: { id: string }[]; messagesByConversation: Record<string, unknown> },
): string[] {
  const nextIds = new Set(next.conversations.map((c) => c.id));
  return previous.conversations
    .map((c) => c.id)
    .filter(
      (id) =>
        !nextIds.has(id) &&
        previous.messagesByConversation[id] !== undefined &&
        next.messagesByConversation[id] === undefined,
    );
}

function clearArtifactsForVanishedMessages(): void {
  const { messagesByConversation } = useChatStore.getState();
  const staleMessageIds = new Set<string>();
  for (const artifact of _sharedArtifactStore.getState().artifacts) {
    const { conversationId, messageId } = artifact;
    if (!conversationId || !messageId) continue;
    const loaded = messagesByConversation[conversationId];
    if (!loaded) continue;
    if (!loaded.some((message) => message.id === messageId)) staleMessageIds.add(messageId);
  }
  for (const messageId of staleMessageIds) actions.clearArtifactsForMessage(messageId);
}

function chatLifecycleSignature(): string {
  const { conversations, messagesByConversation } = useChatStore.getState();
  let signature = `${conversations.length}`;
  for (const conversation of conversations) {
    signature += `|${conversation.id}:${messagesByConversation[conversation.id]?.length ?? -1}`;
  }
  return signature;
}

if (typeof window !== 'undefined') {
  let lastSignature = chatLifecycleSignature();
  useChatStore.subscribe((state, previous) => {
    if (state.conversations !== previous.conversations) {
      noteTemporaryConversations(state.conversations);
    }
    for (const conversationId of findDeletedConversationIds(previous, state)) {
      actions.clearArtifactsForConversation(conversationId);
    }

    const signature = chatLifecycleSignature();
    if (signature === lastSignature) return;
    lastSignature = signature;
    clearArtifactsForVanishedMessages();
    if (recordLegacyAdopters()) notifyArtifactSubscribers();
  });
}

useArtifactsStore.getState = (): ArtifactsStoreReturn => buildStoreSlice();

useArtifactsStore.setState = (_partial: Partial<ArtifactsStoreReturn>): void => {
  // Intentionally a no-op; callers should use actions instead.
};
