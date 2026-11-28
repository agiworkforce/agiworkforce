'use client';

import { useStore } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { create } from 'zustand';
import {
  applyArtifactDeltas as applySharedArtifactDeltas,
  artifactInclusionForPolicy,
  createArtifactStore,
  deriveArtifacts,
  legacyArtifactIdAdoptions,
  mergeCloudArtifacts,
  wireToCloudArtifact,
  type CloudArtifact,
  type LegacyArtifactIdAdoption,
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
import { logger } from '@shared/lib/logger';
import { useChatStore } from '@shared/stores/web-chat-store';
import { conversationHoldsLocalTurns } from '../lib/local-origin';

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
}

type ArtifactInput = Omit<Artifact, 'createdAt'> & { createdAt?: Date };
type PartialArtifactRetention = 'created' | 'unchanged' | 'preserved' | 'blocked';

let _sideMap: Record<string, WebSideEntry> = {};
let _cloudArtifacts: CloudArtifact[] = [];
let _cloudSyncStatus: 'idle' | 'syncing' | 'synced' | 'error' = 'idle';
let _cloudSyncError: string | null = null;
let _inFlightPushById = new Map<string, CloudArtifact>();
let _rejectedPushContentById: Record<string, string> = {};
let _renamedHereIds = new Set<string>();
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
  return merged.map((visible) => {
    const local = shared.artifacts.find((artifact) => artifact.id === visible.id);
    const cloud = cloudCopyOf(visible.id);
    if (!local || !cloud || cloud.deletedAt) return visible;
    const editedHere =
      shared.getArtifactVersions(local.id).length > 1 || _renamedHereIds.has(local.id);
    return editedHere && supersedesCloudCopy(local, cloud) ? local : visible;
  });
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

function cloudBaseVersion(cloud: CloudArtifact | undefined): string {
  const serverVersion = cloud?.metadata?.['serverVersion'];
  return typeof serverVersion === 'string' ? serverVersion : '0';
}

function revisedAt(artifact: { updatedAt?: string; createdAt?: string }, fallback: number): number {
  const parsed = Date.parse(artifact.updatedAt ?? artifact.createdAt ?? '');
  return Number.isNaN(parsed) ? fallback : parsed;
}

function supersedesCloudCopy(local: SharedArtifact, cloud: CloudArtifact): boolean {
  const sameContent =
    local.content === cloud.content &&
    local.title === cloud.title &&
    (local.language ?? null) === (cloud.language ?? null);
  if (sameContent) return false;
  return revisedAt(local, Number.POSITIVE_INFINITY) > revisedAt(cloud, 0);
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
 * artifact. The losing content is kept here, and as a version on the artifact,
 * because the merge below hands the live slot to the server copy: without this
 * the edit is masked, never pushed again (its timestamp no longer supersedes
 * the server's), and gone with no trace.
 */
export interface ArtifactConflict {
  id: string;
  localContent: string;
  serverContent: string;
  detectedAt: string;
}

let _conflictsById: Record<string, ArtifactConflict> = {};

function recordConflict(conflict: ArtifactConflict): void {
  _conflictsById = { ..._conflictsById, [conflict.id]: conflict };
}

function clearConflict(id: string): void {
  if (!(id in _conflictsById)) return;
  const { [id]: _dropped, ...rest } = _conflictsById;
  _conflictsById = rest;
}

/**
 * Keep the refused edit reachable through the version control the panel
 * already has, rather than inventing a second place to find it. Appended
 * without touching the live artifact, which the server copy now owns.
 */
function appendLosingVersion(id: string, losing: SharedArtifact): void {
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
  if (_renamedHereIds.delete(from)) _renamedHereIds.add(to);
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
  const legacyCloud = liveCloudCopyOf(legacyId);
  const editedHere =
    _sharedArtifactStore.getState().getArtifactVersions(legacyId).length > 1 ||
    _renamedHereIds.has(legacyId);
  const unpushed = editedHere && (!legacyCloud || supersedesCloudCopy(local, legacyCloud));
  moveLocalArtifact(legacyId, id);
  const adopterCloud = liveCloudCopyOf(id);
  if (!unpushed || !adopterCloud || adopterCloud.content === local.content) return;
  if (supersedesCloudCopy(local, adopterCloud)) return;
  recordConflict({
    id,
    localContent: local.content,
    serverContent: adopterCloud.content,
    detectedAt: new Date().toISOString(),
  });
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

interface PersistedShape {
  artifacts: SharedArtifact[];
  versionsById: Record<string, SharedArtifact[]>;
  selectedArtifactId: string | null;
}

function rehydrateSharedStore(shape: PersistedShape): void {
  _sharedArtifactStore.getState().clearAll();
  clearSideMap();
  const artifacts = Array.isArray(shape.artifacts) ? shape.artifacts : [];
  const versionsById: Record<string, SharedArtifact[]> = {};
  for (const artifact of artifacts) {
    const persistedVersions = shape.versionsById?.[artifact.id];
    versionsById[artifact.id] =
      Array.isArray(persistedVersions) && persistedVersions.length > 0
        ? persistedVersions
        : [artifact];
  }
  _sharedArtifactStore.setState({ artifacts, versionsById });
  if (shape.selectedArtifactId && artifacts.some((a) => a.id === shape.selectedArtifactId)) {
    _sharedArtifactStore.getState().selectArtifact(shape.selectedArtifactId);
  }
}

function buildPersistedShape(): PersistedShape {
  const { artifacts, versionsById, selectedArtifactId } = _sharedArtifactStore.getState();
  return { artifacts, versionsById, selectedArtifactId };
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

function shrinkPersistedPayload(raw: string): string | null {
  try {
    const parsed = JSON.parse(raw) as { state?: Partial<PersistedShape> };
    const artifacts = parsed.state?.artifacts;
    if (!Array.isArray(artifacts) || artifacts.length === 0) return null;
    const keep = artifacts.slice(Math.ceil(artifacts.length / 2));
    if (keep.length === artifacts.length) return null;
    const keptIds = new Set(keep.map((a) => a.id));
    const versionsById: Record<string, SharedArtifact[]> = {};
    for (const [id, versions] of Object.entries(parsed.state?.versionsById ?? {})) {
      if (keptIds.has(id)) versionsById[id] = versions;
    }
    const selectedArtifactId = parsed.state?.selectedArtifactId ?? null;
    return JSON.stringify({
      ...parsed,
      state: {
        ...parsed.state,
        artifacts: keep,
        versionsById,
        selectedArtifactId: keptIds.has(selectedArtifactId ?? '') ? selectedArtifactId : null,
      },
    });
  } catch {
    return null;
  }
}

const quotaAwareArtifactStorage = {
  getItem: (name: string): string | null => localStorage.getItem(name),
  removeItem: (name: string): void => localStorage.removeItem(name),
  setItem: (name: string, value: string): void => {
    let payload: string | null = value;
    for (let attempt = 0; attempt < 4 && payload !== null; attempt++) {
      try {
        localStorage.setItem(name, payload);
        if (_persistDegraded) {
          _persistDegraded = false;
          notifyArtifactSubscribers();
        }
        return;
      } catch (error) {
        if (attempt === 0) {
          logger.warn('Artifact persistence write failed; shrinking payload', error);
        }
        payload = shrinkPersistedPayload(payload);
      }
    }
    if (!_persistDegraded) {
      _persistDegraded = true;
      logger.error('Artifact persistence disabled: browser storage quota exhausted');
      notifyArtifactSubscribers();
    }
  },
};

const _persistStore = create<PersistedShape>()(
  persist(() => buildPersistedShape(), {
    name: 'agi-artifacts-store',
    version: 3,
    storage: createJSONStorage(() => quotaAwareArtifactStorage),
    migrate: (persisted, fromVersion) => {
      if (fromVersion < 2) {
        const s = persisted as Partial<PersistedShape>;
        return { ...s, artifacts: [], versionsById: {}, selectedArtifactId: null };
      }
      if (fromVersion < 3) {
        const s = persisted as Partial<PersistedShape>;
        const artifacts = Array.isArray(s.artifacts) ? s.artifacts : [];
        const versionsById: Record<string, SharedArtifact[]> = {};
        for (const artifact of artifacts) versionsById[artifact.id] = [artifact];
        return { ...s, artifacts, versionsById, selectedArtifactId: s.selectedArtifactId ?? null };
      }
      return persisted as PersistedShape;
    },
    partialize: (state) => {
      const temporaryIds = temporaryConversationIds();
      if (temporaryIds.size === 0) {
        return {
          artifacts: state.artifacts,
          versionsById: state.versionsById,
          selectedArtifactId: state.selectedArtifactId,
        };
      }
      const artifacts = state.artifacts.filter(
        (artifact) => !artifact.conversationId || !temporaryIds.has(artifact.conversationId),
      );
      const keptIds = new Set(artifacts.map((artifact) => artifact.id));
      return {
        artifacts,
        versionsById: Object.fromEntries(
          Object.entries(state.versionsById).filter(([id]) => keptIds.has(id)),
        ),
        selectedArtifactId: keptIds.has(state.selectedArtifactId ?? '')
          ? state.selectedArtifactId
          : null,
      };
    },
    onRehydrateStorage: () => (state) => {
      if (!state) return;
      rehydrateSharedStore(state);
    },
  }),
);

function flushToPersist(): void {
  _persistStore.setState(buildPersistedShape());
}

_sharedArtifactStore.subscribe(() => {
  flushToPersist();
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
  retainPartialArtifact: (artifact: ArtifactInput) => PartialArtifactRetention;
  markArtifactInterrupted: (id: string) => boolean;
  removeArtifact: (id: string) => void;
  selectArtifact: (id: string | null) => void;
  openArtifactForEditing: (id: string) => void;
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
  resolveArtifactConflict: (id: string, keep: 'mine' | 'theirs') => boolean;
  restoreArtifactVersion: (id: string, versionIndex: number) => boolean;
  renameArtifact: (id: string, title: string) => boolean;
  forkArtifact: (id: string, content?: string) => string | null;
  applyCloudArtifactDeltas: (deltas: ReadonlyArray<ArtifactWireDelta>) => void;
  collectArtifactPushBatch: () => ArtifactSyncPushItem[];
  applyArtifactPushResult: (result: ChatSyncPushResponse) => void;
  clearCloudArtifacts: () => void;
  setCloudSyncStatus: (
    status: 'idle' | 'syncing' | 'synced' | 'error',
    error?: string | null,
  ) => void;
  reset: () => void;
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
      _renamedHereIds.has(id) ||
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
    const normalized = normalizeInput({ ...artifact, id });
    setSideEntry(id, {
      computeSession: normalized.computeSession,
      generatedFile: normalized.generatedFile,
      artifactManifest: normalized.artifactManifest,
      interrupted: normalized.interrupted,
    });
    _sharedArtifactStore.getState().upsertArtifact(toSharedArtifact(normalized));
    if (!_sharedArtifactStore.getState().selectedArtifactId) {
      _sharedArtifactStore.getState().selectArtifact(id);
    }
    return id;
  },

  upsertArtifact(artifact: ArtifactInput): void {
    const normalized = normalizeInput(artifact);
    const engine = _sharedArtifactStore.getState();
    const existing = engine.artifacts.find((a) => a.id === normalized.id);

    if (!existing) {
      setSideEntry(normalized.id, {
        computeSession: normalized.computeSession,
        generatedFile: normalized.generatedFile,
        artifactManifest: normalized.artifactManifest,
        interrupted: normalized.interrupted,
      });
      engine.upsertArtifact(toSharedArtifact(normalized));
      if (!engine.selectedArtifactId) {
        _sharedArtifactStore.getState().selectArtifact(normalized.id);
      }
      return;
    }

    const nextConversationId = normalized.conversationId ?? existing.conversationId;
    const conversationChanged = nextConversationId !== existing.conversationId;
    const side = getSideEntry(existing.id);
    const existingAsInput: ArtifactInput = {
      id: existing.id,
      type: existing.type as ArtifactData['type'],
      title: existing.title,
      language: existing.language ?? existing.type,
      content: existing.content,
      messageId: existing.messageId ?? '',
      conversationId: existing.conversationId,
      computeSession: side.computeSession,
      generatedFile: side.generatedFile,
      artifactManifest: side.artifactManifest,
      interrupted: side.interrupted,
    };
    const contentChanged = !artifactsContentEqual(normalized, existingAsInput);

    if (contentChanged) {
      setSideEntry(normalized.id, {
        computeSession: normalized.computeSession,
        generatedFile: normalized.generatedFile,
        artifactManifest: normalized.artifactManifest,
        interrupted: normalized.interrupted,
      });
      _sharedArtifactStore
        .getState()
        .upsertArtifact(toSharedArtifact({ ...normalized, conversationId: nextConversationId }));
    } else if (conversationChanged) {
      _sharedArtifactStore.setState((s) => ({
        artifacts: s.artifacts.map((a) =>
          a.id === normalized.id ? { ...a, conversationId: nextConversationId } : a,
        ),
      }));
    }
    // else: identical content + no metadata change = no-op (idempotent)
  },

  removeArtifact(id: string): void {
    const engine = _sharedArtifactStore.getState();
    engine.removeArtifact(id);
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
    _sharedArtifactStore.getState().clearAll();
    clearSideMap();
    _cloudArtifacts = [];
    _cloudSyncStatus = 'idle';
    _cloudSyncError = null;
    _inFlightPushById = new Map();
    _rejectedPushContentById = {};
    _renamedHereIds = new Set();
    _legacyAdopterById = new Map();
    _legacyAdoptionsByMessage = new Map();
    _conflictsById = {};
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
    if (!_sharedArtifactStore.getState().selectedArtifactId) {
      _sharedArtifactStore.getState().selectArtifact(normalized.id);
    }
  },

  getMessageArtifacts(messageId: string): Artifact[] {
    return mergedArtifacts()
      .filter((artifact) => artifact.messageId === messageId)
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

  /**
   * The user's answer to a refused push. Keeping theirs simply accepts the
   * server copy that is already live. Keeping mine re-applies the refused
   * content with a fresh revision so it supersedes the server copy again, and
   * releases the rejection guard, so the next batch pushes it against the base
   * version the server has just told us about instead of the stale one it
   * refused.
   */
  resolveArtifactConflict(id: string, keep: 'mine' | 'theirs'): boolean {
    const conflict = _conflictsById[id];
    if (!conflict) return false;
    clearConflict(id);

    if (keep === 'theirs') {
      const current = _sharedArtifactStore.getState().artifacts.find((a) => a.id === id);
      if (current && current.content !== conflict.serverContent) {
        _sharedArtifactStore
          .getState()
          .upsertArtifact({ ...current, content: conflict.serverContent });
      }
      notifyArtifactSubscribers();
      return true;
    }

    delete _rejectedPushContentById[id];
    const current = _sharedArtifactStore.getState().artifacts.find((a) => a.id === id);
    if (current) {
      _sharedArtifactStore.getState().upsertArtifact({
        ...current,
        content: conflict.localContent,
        updatedAt: new Date().toISOString(),
      });
    }
    _cloudArtifacts = _cloudArtifacts.filter((artifact) => artifact.id !== id);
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
    const source = _sharedArtifactStore.getState().artifacts.find((a) => a.id === id);
    if (!source) return null;
    const side = getSideEntry(id);
    const forkId = crypto.randomUUID();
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
    const current = _sharedArtifactStore.getState().artifacts.find((a) => a.id === id);
    if (!current || current.title === nextTitle) return false;
    const updatedAt = new Date().toISOString();
    _renamedHereIds.add(id);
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

    _sharedArtifactStore.getState().clearConversation(conversationId);
    for (const id of doomed) deleteSideEntry(id);
    _cloudArtifacts = _cloudArtifacts.filter((a) => a.conversationId !== conversationId);

    const remaining = _sharedArtifactStore.getState().artifacts;
    if (!remaining.some((a) => a.id === _sharedArtifactStore.getState().selectedArtifactId)) {
      _sharedArtifactStore.getState().selectArtifact(remaining[0]?.id ?? null);
    }
    if (remaining.length === 0) {
      _sharedArtifactStore.getState().setPanelOpen(false);
    }
  },

  applyCloudArtifactDeltas(deltas: ReadonlyArray<ArtifactWireDelta>): void {
    _cloudArtifacts = applySharedArtifactDeltas(_cloudArtifacts, deltas);
    recordLegacyAdopters();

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
      if (artifact.conversationId !== undefined && staysOffTheAccount(artifact.conversationId)) {
        continue;
      }
      if (_rejectedPushContentById[artifact.id] === artifact.content) continue;
      const cloud = cloudCopyOf(artifact.id);
      if (cloud?.deletedAt) continue;
      if (cloud && !supersedesCloudCopy(artifact, cloud)) continue;
      const item = toArtifactPushItem(artifact, cloudBaseVersion(cloud));
      if (!item) continue;
      batch.push(item);
      snapshots.set(artifact.id, { ...artifact });
    }

    _inFlightPushById = snapshots;
    return batch;
  },

  applyArtifactPushResult(result: ChatSyncPushResponse): void {
    for (const row of result.applied.artifacts) {
      const pushed = _inFlightPushById.get(row.id);
      if (!pushed) continue;
      recordCloudCopy({
        ...pushed,
        metadata: { ...pushed.metadata, serverVersion: row.server_version },
      });
      delete _rejectedPushContentById[row.id];
      _renamedHereIds.delete(row.id);
    }

    for (const conflict of result.conflicts.artifacts) {
      const pushed = _inFlightPushById.get(conflict.id);
      if (conflict.current) {
        const server = wireToCloudArtifact(conflict.current);
        recordCloudCopy(server);
        // The server takes the live slot; the edit it beat is kept as a version
        // the panel can restore and recorded as a conflict the panel can name.
        // The panel now shows the server's content, so a marker describing the
        // local copy no longer applies.
        setSideEntry(conflict.id, { interrupted: false });
        if (pushed && pushed.content !== server.content) {
          appendLosingVersion(conflict.id, pushed);
          recordConflict({
            id: conflict.id,
            localContent: pushed.content,
            serverContent: server.content,
            detectedAt: new Date().toISOString(),
          });
        }
        continue;
      }
      if (pushed) _rejectedPushContentById[conflict.id] = pushed.content;
    }

    _inFlightPushById = new Map();
    notifyArtifactSubscribers();
  },

  clearCloudArtifacts(): void {
    _inFlightPushById = new Map();
    _rejectedPushContentById = {};
    if (_cloudArtifacts.length === 0 && _cloudSyncStatus === 'idle' && !_cloudSyncError) return;
    _cloudArtifacts = [];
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
    _sharedArtifactStore.getState().clearAll();
    clearSideMap();
    _cloudArtifacts = [];
    _cloudSyncStatus = 'idle';
    _cloudSyncError = null;
    _inFlightPushById = new Map();
    _rejectedPushContentById = {};
    _renamedHereIds = new Set();
    _legacyAdopterById = new Map();
    _legacyAdoptionsByMessage = new Map();
    _conflictsById = {};
  },
};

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
