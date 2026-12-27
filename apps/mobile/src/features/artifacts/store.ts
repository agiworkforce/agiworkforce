import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { mmkvStorage, rehydrateWhenMmkvReady } from '@/lib/mmkv';
import {
  INITIAL_ARTIFACT_CURSOR,
  artifactFingerprint,
  cloudCopiesWithinBudget,
  cloudServerVersion,
  computeDerivedArtifactId,
  wireToCloudArtifact,
  deriveArtifacts,
  detectArtifactType,
  keptEditArtifactId,
  extractCodeBlocks,
  applyArtifactDeltas,
  mergeCloudArtifacts,
  legacyArtifactIdAdoptions,
  withoutTitleDirectives,
  EXPLICIT_ARTIFACT_MARKERS,
  EXPLICIT_ARTIFACT_MARKER_FOR,
} from '@agiworkforce/artifacts';
import { isUuidV7, uuidV7TimestampMs } from '@agiworkforce/utils';
import { offersMessageArtifact } from '@/stores/chat/derivedMessageArtifact';
import type { CloudArtifact, DerivedCodeBlock, PendingArtifactEdit } from '@agiworkforce/artifacts';
import { ArtifactSyncPushItemSchema } from '@agiworkforce/cloud-contracts';
import type { ArtifactSyncPushItem, ArtifactWireDelta } from '@agiworkforce/cloud-contracts';
import type { SharedArtifact, SharedArtifactType } from '@agiworkforce/types';
import type { Artifact } from '@/types/chat';
import { agiNativeColors } from '@agiworkforce/design-tokens';
import { captureCloudAccountEpoch } from '@/src/features/auth/services/cloudAccountSession';
import type {
  MobileArtifact,
  MobileArtifactKind,
  MobileArtifactProvenance,
  ScopedMobileArtifact,
} from './types';
import { translatePlural } from '@/src/i18n/plural';
import {
  clearAccountScopedArtifactDrafts,
  discardArtifactDraft,
  keepArtifactDraft,
} from './artifactDrafts';
import { normalizedArtifactProvenance, normalizedCloudOwnerId } from './provenance';
import { artifactDisplayTitle, storedArtifactTitle, studyPreviewLines } from './artifactTitle';
import { translateDaysAgo } from '@/src/i18n/daysAgo';

const MAX_ARTIFACTS = 200;

const CLOUD_COPIES_MAX_CHARS = 2_000_000;
const CURSOR_NOT_RECORDED = '9223372036854775807';

/**
 * The account copies written to the phone, with the sync cursor they still stand for. When they do
 * not all fit, the cursor falls back to just before the first one left out, so the next pull brings
 * it again instead of never.
 */
function storedCloudCopies(
  rows: ReadonlyArray<CloudArtifact>,
  cursor: string | null,
): { cloudArtifacts: CloudArtifact[]; cloudArtifactsCursor: string | null } {
  const kept = cloudCopiesWithinBudget(rows, cursor ?? CURSOR_NOT_RECORDED, CLOUD_COPIES_MAX_CHARS);
  return {
    cloudArtifacts: kept.cloudArtifacts,
    cloudArtifactsCursor: kept.cursor === CURSOR_NOT_RECORDED ? null : kept.cursor,
  };
}

/** Builds before 2026-12-25 kept 200 copies and no cursor beside them; a full set may have lost some. */
const UNRECORDED_CURSOR_ROW_LIMIT = 200;

function readCloudCopies(
  persisted: Partial<ArtifactStoreState> | undefined,
): Pick<ArtifactStoreState, 'cloudArtifacts' | 'cloudArtifactsOwnerId' | 'cloudArtifactsCursor'> {
  const ownerId = normalizedCloudOwnerId(persisted?.cloudArtifactsOwnerId);
  if (!ownerId || !Array.isArray(persisted?.cloudArtifacts)) {
    return {
      cloudArtifacts: [],
      cloudArtifactsOwnerId: ownerId,
      cloudArtifactsCursor: INITIAL_ARTIFACT_CURSOR,
    };
  }
  const cloudArtifacts = persisted.cloudArtifacts;
  const cursor = persisted.cloudArtifactsCursor;
  return {
    cloudArtifacts,
    cloudArtifactsOwnerId: ownerId,
    cloudArtifactsCursor:
      typeof cursor === 'string' && /^\d+$/.test(cursor)
        ? cursor
        : cloudArtifacts.length < UNRECORDED_CURSOR_ROW_LIMIT
          ? null
          : INITIAL_ARTIFACT_CURSOR,
  };
}

interface LegacyIdAdoption {
  id: string;
  conversationId: string;
  messageId: string;
}

const legacyIdAdoptions = new Map<string, LegacyIdAdoption>();
const MAX_VERSIONS_PER_ARTIFACT = 20;
const ARTIFACT_STORE_VERSION = 4;

function isValidArtifactProvenance(value: unknown): value is MobileArtifactProvenance {
  return normalizedArtifactProvenance(value) !== null;
}

function isScopedMobileArtifact(value: unknown): value is ScopedMobileArtifact {
  if (!value || typeof value !== 'object') return false;
  return isValidArtifactProvenance((value as { provenance?: unknown }).provenance);
}

function requireArtifactProvenance(provenance: MobileArtifactProvenance): MobileArtifactProvenance {
  const normalized = normalizedArtifactProvenance(provenance);
  if (!normalized) {
    throw new Error('Artifact persistence requires Local scope or a non-empty Cloud owner id');
  }
  return normalized;
}

type VersionsById = Record<string, MobileArtifact[]>;

export type CloudLinkedMobileArtifact = ScopedMobileArtifact & {
  conversationId?: string;
  artifactType?: SharedArtifactType;
};

/** `item.baseVersion` is the account's version the first edit not sent yet was made on. */
export interface PendingCloudArtifactPush extends Pick<PendingArtifactEdit, 'basis' | 'sent'> {
  ownerId: string;
  item: ArtifactSyncPushItem;
}

/** The phone never renames an artifact, so only its text says whose change it is. */
function textFingerprint(content: string): string {
  return artifactFingerprint({ title: '', type: 'document', content });
}

function pendingPushKnows(pending: PendingCloudArtifactPush, content: string): boolean {
  const fingerprint = textFingerprint(content);
  return pending.basis === fingerprint || pending.sent.includes(fingerprint);
}

/** The edit goes on top of a copy of the account it already knew, keeping a name given elsewhere. */
function rebasedPush(
  pending: PendingCloudArtifactPush,
  onto: { content: string; title: string | null; server_version: string },
): PendingCloudArtifactPush {
  return {
    ownerId: pending.ownerId,
    basis: textFingerprint(onto.content),
    sent: [],
    item: {
      ...pending.item,
      ...(onto.title ? { title: onto.title } : {}),
      baseVersion: onto.server_version,
    },
  };
}

type PendingCloudPushesById = Record<string, PendingCloudArtifactPush>;
type TemporaryConversationIds = Readonly<Record<string, true>>;

function cloudLinkOf(artifact: MobileArtifact): {
  conversationId?: string;
  artifactType?: string;
} {
  const linked = artifact as Partial<CloudLinkedMobileArtifact>;
  return {
    conversationId: typeof linked.conversationId === 'string' ? linked.conversationId : undefined,
    artifactType: typeof linked.artifactType === 'string' ? linked.artifactType : undefined,
  };
}

function ownedCloudRow(
  state: Pick<ArtifactStoreState, 'cloudArtifacts' | 'cloudArtifactsOwnerId'>,
  id: string,
  ownerId: string,
): CloudArtifact | undefined {
  if (state.cloudArtifactsOwnerId !== ownerId) return undefined;
  return state.cloudArtifacts.find((row) => row.id === id);
}

function cloudPushItemFor(
  state: Pick<ArtifactStoreState, 'cloudArtifacts' | 'cloudArtifactsOwnerId' | 'versionsById'>,
  artifact: MobileArtifact,
  ownerId: string,
): ArtifactSyncPushItem | null {
  const cloud = ownedCloudRow(state, artifact.id, ownerId);
  if (cloud?.deletedAt) return null;
  const link = cloudLinkOf(artifact);
  const pinned = cloud?.metadata?.['pinned'];
  const tags = cloud?.metadata?.['tags'];
  const parsed = ArtifactSyncPushItemSchema.safeParse({
    id: artifact.id,
    conversationId: cloud?.conversationId ?? link.conversationId,
    messageId: cloud?.messageId ?? artifact.messageId ?? null,
    title: cloud?.title || artifact.title,
    artifactType: cloud?.type ?? link.artifactType ?? mobileToCanonicalArtifact(artifact).type,
    language: artifact.language ?? null,
    content: artifact.content,
    currentVersion: cloud
      ? Math.max(1, cloud.version) + 1
      : Math.max(1, state.versionsById[artifact.id]?.length ?? 1),
    ...(typeof pinned === 'boolean' ? { pinned } : {}),
    ...(Array.isArray(tags) && tags.every((tag) => typeof tag === 'string') ? { tags } : {}),
    baseVersion: cloudServerVersion(cloud),
  });
  return parsed.success ? parsed.data : null;
}

function withPendingCloudPush(
  pending: PendingCloudPushesById,
  state: Pick<
    ArtifactStoreState,
    'artifacts' | 'cloudArtifacts' | 'cloudArtifactsOwnerId' | 'versionsById'
  >,
  id: string,
  ownerId: string | null,
  startedFrom: string,
): PendingCloudPushesById {
  if (!ownerId) return pending;
  const artifact = state.artifacts.find((candidate) => candidate.id === id);
  if (
    !artifact ||
    !isScopedMobileArtifact(artifact) ||
    artifact.provenance.scope !== 'cloud' ||
    artifact.provenance.ownerId !== ownerId
  ) {
    return pending;
  }
  const item = cloudPushItemFor(state, artifact, ownerId);
  if (!item) return pending;
  const waiting = pending[id]?.ownerId === ownerId ? pending[id] : undefined;
  if (waiting) {
    const { title, baseVersion } = waiting.item;
    return { ...pending, [id]: { ...waiting, item: { ...item, title, baseVersion } } };
  }
  // The account holds a text this edit was not made on: with no base the server refuses the push,
  // and the conflict keeps both texts.
  const cloud = ownedCloudRow(state, id, ownerId);
  const baseVersion =
    cloud && cloud.content !== startedFrom ? INITIAL_ARTIFACT_CURSOR : item.baseVersion;
  return {
    ...pending,
    [id]: {
      ownerId,
      item: { ...item, baseVersion },
      basis: textFingerprint(startedFrom),
      sent: [],
    },
  };
}

function withoutPendingPush(pending: PendingCloudPushesById, id: string): PendingCloudPushesById {
  if (!(id in pending)) return pending;
  const { [id]: _settled, ...rest } = pending;
  return rest;
}

function validPendingPushes(pending: unknown): PendingCloudPushesById {
  if (!pending || typeof pending !== 'object') return {};
  const kept: PendingCloudPushesById = {};
  for (const [id, entry] of Object.entries(pending as Record<string, unknown>)) {
    const candidate = entry as Partial<PendingCloudArtifactPush> | null;
    const ownerId = normalizedCloudOwnerId(candidate?.ownerId);
    if (!ownerId) continue;
    const parsed = ArtifactSyncPushItemSchema.safeParse(candidate?.item);
    if (!parsed.success || parsed.data.id !== id) continue;
    kept[id] = {
      ownerId,
      item: parsed.data,
      basis: typeof candidate?.basis === 'string' ? candidate.basis : '',
      sent: Array.isArray(candidate?.sent)
        ? candidate.sent.filter((entry) => typeof entry === 'string')
        : [],
    };
  }
  return kept;
}

function appendVersion(versions: MobileArtifact[], next: MobileArtifact): MobileArtifact[] {
  return [...versions, { ...next, savedAt: new Date().toISOString() }].slice(
    -MAX_VERSIONS_PER_ARTIFACT,
  );
}

function versionsForArtifacts(
  versionsById: VersionsById | undefined,
  artifacts: ReadonlyArray<MobileArtifact>,
): VersionsById {
  const kept: VersionsById = {};
  for (const artifact of artifacts) {
    const versions = versionsById?.[artifact.id];
    kept[artifact.id] =
      Array.isArray(versions) && versions.length > 0
        ? versions.slice(-MAX_VERSIONS_PER_ARTIFACT)
        : [artifact];
  }
  return kept;
}

/** The account's newer text becomes the newest version here, unless an edit made here is waiting. */
function withAdoptedCloudCopies(
  state: Pick<ArtifactStoreState, 'versionsById'> & { artifacts: ScopedMobileArtifact[] },
  rows: ReadonlyArray<CloudArtifact>,
  pending: PendingCloudPushesById,
): Pick<ArtifactStoreState, 'artifacts' | 'versionsById'> {
  const rowById = new Map(rows.map((row) => [row.id, row]));
  let versionsById = state.versionsById;
  const artifacts = state.artifacts.map((artifact) => {
    const cloud = rowById.get(artifact.id);
    if (
      !cloud ||
      cloud.deletedAt ||
      cloud.content === artifact.content ||
      artifact.provenance.scope !== 'cloud' ||
      pending[artifact.id]
    ) {
      return artifact;
    }
    const adopted: ScopedMobileArtifact = { ...artifact, ...cloudTextFor(artifact, cloud) };
    const versions = state.versionsById[artifact.id] ?? [artifact];
    // The same first version, read from the reply a little differently by the server.
    const sameVersion = cloud.version <= 1 && versions.length <= 1 && !artifact.editedAt;
    versionsById = {
      ...versionsById,
      [artifact.id]: sameVersion ? [adopted] : appendVersion(versions, adopted),
    };
    return adopted;
  });
  return { artifacts, versionsById };
}

/**
 * An artifact deleted elsewhere while an edit of it waited here: the edit goes on as an artifact of
 * its own, which the person can delete, instead of disappearing with the one that was deleted.
 */
function withKeptEdit(
  state: Pick<ArtifactStoreState, 'artifacts' | 'versionsById' | 'pendingCloudPushes'>,
  deleted: Pick<ArtifactWireDelta, 'id' | 'server_version'>,
): Pick<ArtifactStoreState, 'artifacts' | 'versionsById' | 'pendingCloudPushes'> {
  const pending = state.pendingCloudPushes[deleted.id];
  if (!pending) return state;
  const id = keptEditArtifactId(pending.item.conversationId, deleted.id, deleted.server_version);
  const { [deleted.id]: versions, ...versionsById } = state.versionsById;
  return {
    artifacts: state.artifacts.map((artifact) =>
      artifact.id === deleted.id ? { ...artifact, id } : artifact,
    ),
    versionsById: versions
      ? { ...versionsById, [id]: versions.map((version) => ({ ...version, id })) }
      : versionsById,
    pendingCloudPushes: {
      ...withoutPendingPush(state.pendingCloudPushes, deleted.id),
      [id]: {
        ownerId: pending.ownerId,
        item: { ...pending.item, id, baseVersion: INITIAL_ARTIFACT_CURSOR },
        basis: '',
        sent: [],
      },
    },
  };
}

function cloudTextFor(
  artifact: MobileArtifact,
  cloud: CloudArtifact,
): Pick<MobileArtifact, 'title' | 'content' | 'language' | 'previewLines' | 'editedAt'> {
  return {
    title: cloud.title || artifact.title,
    content: cloud.content,
    language: cloud.language ?? artifact.language,
    previewLines: buildPreviewLines(cloud.content),
    editedAt: cloud.updatedAt ?? cloud.createdAt,
  };
}

interface ChatLookup {
  isTemporary: (conversationId: string) => boolean;
  holdsLocalAnswer: (made: { conversationId?: string; messageId?: string }) => boolean;
}

let chats: ChatLookup = { isTemporary: () => false, holdsLocalAnswer: () => true };

/** The chat store imports this one, so it hands over what is asked of it here. */
export function provideChatLookup(lookup: ChatLookup): void {
  chats = lookup;
}

/**
 * A Local artifact goes with its chat, and an open chat would only make a deleted one again, so
 * only one whose chat is already gone can be deleted by itself.
 */
export function isLocalArtifactWithoutChat(artifact: MobileArtifact): boolean {
  if (artifact.provenance?.scope !== 'local') return false;
  const { conversationId } = cloudLinkOf(artifact);
  const { messageId } = artifact;
  return !chats.holdsLocalAnswer({
    ...(conversationId ? { conversationId } : {}),
    ...(messageId ? { messageId } : {}),
  });
}

function withTemporaryChatsOf(
  known: TemporaryConversationIds,
  incoming: ReadonlyArray<MobileArtifact>,
): TemporaryConversationIds {
  let next = known;
  for (const artifact of incoming) {
    const { conversationId } = cloudLinkOf(artifact);
    if (!conversationId || next[conversationId] || !chats.isTemporary(conversationId)) continue;
    next = { ...next, [conversationId]: true };
  }
  return next;
}

export function isSessionOnlyArtifact(
  state: Pick<ArtifactStoreState, 'temporaryConversationIds'>,
  artifact: MobileArtifact,
): boolean {
  const { conversationId } = cloudLinkOf(artifact);
  return conversationId !== undefined && state.temporaryConversationIds[conversationId] === true;
}

type IncomingArtifactOrigin = 'derived' | 'edited';

function mergeIncomingArtifacts(
  state: ArtifactStoreState,
  safeIncoming: ScopedMobileArtifact[],
  activeOwnerId: string | null,
  origin: IncomingArtifactOrigin,
): Partial<ArtifactStoreState> {
  const existing = state.artifacts.filter(
    (artifact): artifact is ScopedMobileArtifact =>
      isScopedMobileArtifact(artifact) &&
      (artifact.provenance.scope === 'local' || artifact.provenance.ownerId === activeOwnerId),
  );
  const currentById = new Map(existing.map((artifact) => [artifact.id, artifact]));
  const novel =
    origin === 'edited' ? [] : safeIncoming.filter((artifact) => !currentById.has(artifact.id));
  const revised = new Map<string, ScopedMobileArtifact>();
  const renamed = new Map<string, ScopedMobileArtifact>();
  for (const artifact of safeIncoming) {
    const current = currentById.get(artifact.id);
    if (!current) continue;
    if (current.content === artifact.content) {
      const rename =
        origin === 'derived' &&
        current.title !== artifact.title &&
        (state.versionsById[artifact.id]?.length ?? 1) <= 1;
      const madeAt = origin === 'derived' && !current.createdAt ? artifact.createdAt : undefined;
      if (rename || madeAt) {
        renamed.set(artifact.id, {
          ...current,
          ...(rename ? { title: artifact.title, previewLines: artifact.previewLines } : {}),
          ...(madeAt ? { createdAt: madeAt } : {}),
        });
      }
      continue;
    }
    if (origin === 'derived') {
      const seen = state.versionsById[artifact.id];
      if (
        current.editedAt ||
        (Array.isArray(seen) && seen.some((version) => version.content === artifact.content))
      ) {
        continue;
      }
      revised.set(artifact.id, {
        ...artifact,
        ...(current.createdAt ? { createdAt: current.createdAt } : {}),
      });
      continue;
    }
    revised.set(artifact.id, artifact);
  }
  const artifacts = [
    ...novel,
    ...existing.map((artifact) => revised.get(artifact.id) ?? renamed.get(artifact.id) ?? artifact),
  ];
  const versionsById = versionsForArtifacts(state.versionsById, artifacts);
  for (const [id, revision] of revised) {
    const priorVersions = state.versionsById[id];
    versionsById[id] = appendVersion(
      Array.isArray(priorVersions) && priorVersions.length > 0
        ? priorVersions
        : [currentById.get(id)!],
      revision,
    );
  }
  // A reply read again gives the first text; what the account saved for it since is newer.
  const novelIds = new Set(novel.map((artifact) => artifact.id));
  const adopted = withAdoptedCloudCopies(
    { artifacts, versionsById },
    state.cloudArtifactsOwnerId === activeOwnerId
      ? state.cloudArtifacts.filter((row) => novelIds.has(row.id))
      : [],
    state.pendingCloudPushes,
  );
  const hasIncomingCloud = novel.some((artifact) => artifact.provenance.scope === 'cloud');
  const ownerChanged =
    state.cloudArtifactsOwnerId !== null && state.cloudArtifactsOwnerId !== activeOwnerId;
  return {
    ...adopted,
    cloudArtifacts: ownerChanged ? [] : state.cloudArtifacts,
    ...(ownerChanged ? { cloudArtifactsCursor: INITIAL_ARTIFACT_CURSOR } : {}),
    cloudArtifactsOwnerId: hasIncomingCloud
      ? activeOwnerId
      : ownerChanged
        ? null
        : state.cloudArtifactsOwnerId,
  };
}

interface ArtifactStoreState {
  artifacts: MobileArtifact[];

  versionsById: VersionsById;

  addArtifacts: (incoming: MobileArtifact[]) => void;

  saveArtifactEdit: (artifact: MobileArtifact) => void;

  getArtifactVersions: (id: string) => MobileArtifact[];

  restoreArtifactVersion: (id: string, versionIndex: number) => boolean;

  removeArtifact: (id: string) => void;

  /**
   * Temporary chats that made artifacts since the app opened. Their artifacts work while the chat
   * is open and are never written to the phone; the mark outlives the chat, so that nothing it made
   * is written after it is gone.
   */
  temporaryConversationIds: TemporaryConversationIds;

  /** The person kept the temporary chat, so what it made is saved like any other artifact. */
  keepConversationArtifacts: (conversationId: string) => void;

  /** What a deleted chat made on this phone goes with it; the account's own copies are the server's. */
  removeConversationArtifacts: (conversationId: string, messageIds?: ReadonlyArray<string>) => void;

  clearArtifacts: () => void;

  /** Drops the account's artifacts; the edits waiting to sync go through `clearUnsentArtifactWork`. */
  clearAccountScopedArtifacts: () => void;

  cloudArtifacts: CloudArtifact[];
  cloudArtifactsOwnerId: string | null;
  /** How far `cloudArtifacts` reach in the account's sync; null when an earlier build did not say. */
  cloudArtifactsCursor: string | null;
  cloudArtifactSyncCursor: (ownerId: string) => string | null;
  applyCloudArtifactDeltas: (deltas: ArtifactWireDelta[], ownerId: string, cursor?: string) => void;
  clearCloudArtifacts: () => void;

  pendingCloudPushes: PendingCloudPushesById;
  pendingCloudArtifactPushes: (ownerId: string) => ArtifactSyncPushItem[];
  /** Written before the request leaves, so an answer that never arrives still leaves the edit known as ours. */
  markArtifactPushesSent: (items: ReadonlyArray<ArtifactSyncPushItem>) => void;
  markArtifactPushed: (id: string, serverVersion: string, pushedContent?: string) => void;
  settleArtifactPushConflict: (id: string, current: ArtifactWireDelta | null) => void;
}

export const useArtifactStore = create<ArtifactStoreState>()(
  persist(
    (set, get) => ({
      artifacts: [],

      versionsById: {},

      addArtifacts: (incoming) => {
        if (incoming.length === 0) return;
        const activeOwnerId = captureCloudAccountEpoch()?.ownerId ?? null;
        const safeIncoming = incoming.filter((artifact): artifact is ScopedMobileArtifact => {
          if (!isScopedMobileArtifact(artifact)) return false;
          return (
            artifact.provenance.scope === 'local' || artifact.provenance.ownerId === activeOwnerId
          );
        });
        if (safeIncoming.length === 0) return;

        set((state) => ({
          ...mergeIncomingArtifacts(state, safeIncoming, activeOwnerId, 'derived'),
          temporaryConversationIds: withTemporaryChatsOf(
            state.temporaryConversationIds,
            safeIncoming,
          ),
        }));
      },

      saveArtifactEdit: (edit) => {
        const activeOwnerId = captureCloudAccountEpoch()?.ownerId ?? null;
        if (!isScopedMobileArtifact(edit)) return;
        const artifact: ScopedMobileArtifact = { ...edit, editedAt: new Date().toISOString() };
        if (
          artifact.provenance.scope === 'cloud' &&
          artifact.provenance.ownerId !== activeOwnerId
        ) {
          return;
        }
        set((state) => {
          const merged = mergeIncomingArtifacts(state, [artifact], activeOwnerId, 'edited');
          const next = { ...state, ...merged };
          const revised = merged.artifacts?.find((candidate) => candidate.id === artifact.id);
          const current = state.artifacts.find((candidate) => candidate.id === artifact.id);
          if (!revised || !current || revised.content === current.content) return merged;
          return {
            ...merged,
            pendingCloudPushes: withPendingCloudPush(
              state.pendingCloudPushes,
              next,
              artifact.id,
              activeOwnerId,
              current.content,
            ),
          };
        });
      },

      getArtifactVersions: (id) => get().versionsById[id] ?? [],

      restoreArtifactVersion: (id, versionIndex) => {
        const versions = get().versionsById[id];
        const target = versions?.[versionIndex];
        if (!versions || !target || versionIndex >= versions.length - 1) return false;
        const activeOwnerId = captureCloudAccountEpoch()?.ownerId ?? null;
        const restored: MobileArtifact = { ...target, editedAt: new Date().toISOString() };
        set((state) => {
          const artifacts = state.artifacts.map((artifact) =>
            artifact.id === id ? restored : artifact,
          );
          const versionsById = { ...state.versionsById, [id]: appendVersion(versions, restored) };
          return {
            artifacts,
            versionsById,
            pendingCloudPushes: withPendingCloudPush(
              state.pendingCloudPushes,
              { ...state, artifacts, versionsById },
              id,
              activeOwnerId,
              versions[versions.length - 1]?.content ?? '',
            ),
          };
        });
        return true;
      },

      removeArtifact: (id) => {
        const removed = get().artifacts.find((artifact) => artifact.id === id);
        if (removed) discardArtifactDraft(id, removed.provenance);
        set((state) => {
          const artifacts = state.artifacts.filter((a) => a.id !== id);
          return {
            artifacts,
            versionsById: versionsForArtifacts(state.versionsById, artifacts),
            pendingCloudPushes: withoutPendingPush(state.pendingCloudPushes, id),
          };
        });
      },

      temporaryConversationIds: {},

      keepConversationArtifacts: (conversationId) => {
        set((state) => {
          const { [conversationId]: _kept, ...temporaryConversationIds } =
            state.temporaryConversationIds;
          return { temporaryConversationIds, artifacts: [...state.artifacts] };
        });
      },

      removeConversationArtifacts: (conversationId, messageIds = []) => {
        const state = get();
        for (const artifact of state.artifacts) {
          const madeByIt =
            cloudLinkOf(artifact).conversationId === conversationId ||
            (artifact.messageId !== undefined && messageIds.includes(artifact.messageId));
          if (!madeByIt) continue;
          if (artifact.provenance?.scope !== 'local' && !isSessionOnlyArtifact(state, artifact)) {
            continue;
          }
          state.removeArtifact(artifact.id);
        }
      },

      clearArtifacts: () => {
        legacyIdAdoptions.clear();
        set({ artifacts: [], versionsById: {}, pendingCloudPushes: {} });
      },

      clearAccountScopedArtifacts: () => {
        legacyIdAdoptions.clear();
        set((state) => {
          const artifacts = state.artifacts.filter(
            (artifact): artifact is ScopedMobileArtifact =>
              isScopedMobileArtifact(artifact) && artifact.provenance.scope === 'local',
          );
          return {
            artifacts,
            versionsById: versionsForArtifacts(state.versionsById, artifacts),
            cloudArtifacts: [],
            cloudArtifactsOwnerId: null,
            cloudArtifactsCursor: INITIAL_ARTIFACT_CURSOR,
          };
        });
      },

      cloudArtifacts: [],
      cloudArtifactsOwnerId: null,
      cloudArtifactsCursor: INITIAL_ARTIFACT_CURSOR,

      cloudArtifactSyncCursor: (ownerId) =>
        get().cloudArtifactsOwnerId === normalizedCloudOwnerId(ownerId)
          ? get().cloudArtifactsCursor
          : INITIAL_ARTIFACT_CURSOR,

      applyCloudArtifactDeltas: (deltas, ownerId, cursor) => {
        const normalizedOwnerId = normalizedCloudOwnerId(ownerId);
        if (!normalizedOwnerId) return;
        if (captureCloudAccountEpoch()?.ownerId !== normalizedOwnerId) return;
        set((state) => {
          let held: Pick<ArtifactStoreState, 'artifacts' | 'versionsById' | 'pendingCloudPushes'> =
            state;
          for (const delta of deltas) {
            if (!delta.deleted_at) continue;
            if (held.pendingCloudPushes[delta.id]?.ownerId !== normalizedOwnerId) continue;
            held = withKeptEdit(held, delta);
          }
          const artifacts = held.artifacts.filter(
            (artifact): artifact is ScopedMobileArtifact =>
              isScopedMobileArtifact(artifact) &&
              (artifact.provenance.scope === 'local' ||
                artifact.provenance.ownerId === normalizedOwnerId),
          );
          let { pendingCloudPushes } = held;
          for (const delta of deltas) {
            const pending = pendingCloudPushes[delta.id];
            if (pending?.ownerId !== normalizedOwnerId) continue;
            if (delta.content === pending.item.content) {
              pendingCloudPushes = withoutPendingPush(pendingCloudPushes, delta.id);
            } else if (
              delta.server_version !== pending.item.baseVersion &&
              pendingPushKnows(pending, delta.content)
            ) {
              pendingCloudPushes = {
                ...pendingCloudPushes,
                [delta.id]: rebasedPush(pending, delta),
              };
            }
          }
          const sameOwner = state.cloudArtifactsOwnerId === normalizedOwnerId;
          const cloudArtifacts = applyArtifactDeltas(sameOwner ? state.cloudArtifacts : [], deltas);
          const pulled = new Set(deltas.map((delta) => delta.id));
          const adopted = withAdoptedCloudCopies(
            { artifacts, versionsById: versionsForArtifacts(held.versionsById, artifacts) },
            cloudArtifacts.filter((row) => pulled.has(row.id)),
            pendingCloudPushes,
          );
          return {
            cloudArtifacts,
            ...adopted,
            cloudArtifactsOwnerId: normalizedOwnerId,
            cloudArtifactsCursor:
              cursor ?? (sameOwner ? state.cloudArtifactsCursor : INITIAL_ARTIFACT_CURSOR),
            pendingCloudPushes,
          };
        });
      },

      clearCloudArtifacts: () =>
        set({
          cloudArtifacts: [],
          cloudArtifactsOwnerId: null,
          cloudArtifactsCursor: INITIAL_ARTIFACT_CURSOR,
          pendingCloudPushes: {},
        }),

      pendingCloudPushes: {},

      pendingCloudArtifactPushes: (ownerId) => {
        const normalizedOwnerId = normalizedCloudOwnerId(ownerId);
        if (!normalizedOwnerId) return [];
        return Object.values(get().pendingCloudPushes)
          .filter((entry) => entry.ownerId === normalizedOwnerId)
          .map((entry) => entry.item);
      },

      markArtifactPushesSent: (items) => {
        set((state) => {
          let pendingCloudPushes = state.pendingCloudPushes;
          for (const item of items) {
            const pending = pendingCloudPushes[item.id];
            const fingerprint = textFingerprint(item.content);
            if (!pending || pending.sent.includes(fingerprint)) continue;
            pendingCloudPushes = {
              ...pendingCloudPushes,
              [item.id]: { ...pending, sent: [...pending.sent, fingerprint] },
            };
          }
          return pendingCloudPushes === state.pendingCloudPushes ? {} : { pendingCloudPushes };
        });
      },

      markArtifactPushed: (id, serverVersion, pushedContent) => {
        const activeOwnerId = captureCloudAccountEpoch()?.ownerId ?? null;
        set((state) => {
          const pending = state.pendingCloudPushes[id];
          if (!pending || pending.ownerId !== activeOwnerId) return {};
          if (
            state.cloudArtifactsOwnerId !== null &&
            state.cloudArtifactsOwnerId !== activeOwnerId
          ) {
            return {};
          }
          const pushed =
            pushedContent === undefined || pushedContent === pending.item.content
              ? pending.item
              : { ...pending.item, content: pushedContent };
          const existing = state.cloudArtifacts.find((row) => row.id === id);
          const local = state.artifacts.find((artifact) => artifact.id === id);
          const now = new Date().toISOString();
          const row: CloudArtifact = {
            ...(existing ?? {}),
            id,
            type: pushed.artifactType as SharedArtifactType,
            title: pushed.title ?? '',
            content: pushed.content,
            language: pushed.language ?? undefined,
            version: pushed.currentVersion ?? 1,
            createdAt: existing?.createdAt ?? local?.createdAt ?? now,
            updatedAt: local?.editedAt ?? now,
            conversationId: pushed.conversationId,
            messageId: pushed.messageId ?? undefined,
            metadata: { ...(existing?.metadata ?? {}), serverVersion },
            deletedAt: null,
          };
          const cloudArtifacts = [...state.cloudArtifacts.filter((r) => r.id !== id), row];
          const stillNewer = pushed.content !== pending.item.content;
          return {
            cloudArtifacts,
            cloudArtifactsOwnerId: activeOwnerId,
            pendingCloudPushes: stillNewer
              ? {
                  ...state.pendingCloudPushes,
                  [id]: rebasedPush(pending, {
                    content: pushed.content,
                    title: null,
                    server_version: serverVersion,
                  }),
                }
              : withoutPendingPush(state.pendingCloudPushes, id),
          };
        });
      },

      settleArtifactPushConflict: (id, current) => {
        const activeOwnerId = captureCloudAccountEpoch()?.ownerId ?? null;
        const refused = get().pendingCloudPushes[id];
        // An edit kept through an ended session has no copy here to fall back on,
        // so it becomes the artifact's unsaved draft over the version that won.
        if (
          refused &&
          refused.ownerId === activeOwnerId &&
          current?.id === id &&
          !current.deleted_at &&
          current.content !== refused.item.content &&
          !pendingPushKnows(refused, current.content) &&
          !get().artifacts.some((artifact) => artifact.id === id)
        ) {
          keepArtifactDraft(
            id,
            { scope: 'cloud', ownerId: refused.ownerId },
            { base: current.content, content: refused.item.content },
          );
        }
        set((state) => {
          const pending = state.pendingCloudPushes[id];
          if (!pending || pending.ownerId !== activeOwnerId) return {};
          const pendingCloudPushes = withoutPendingPush(state.pendingCloudPushes, id);
          if (!current || current.id !== id) return { pendingCloudPushes };
          const cloudArtifacts = applyArtifactDeltas(
            state.cloudArtifactsOwnerId === activeOwnerId ? state.cloudArtifacts : [],
            [current],
          );
          const live = state.artifacts.find((artifact) => artifact.id === id);
          const versions = state.versionsById[id] ?? [];
          if (
            !current.deleted_at &&
            current.content !== pending.item.content &&
            pendingPushKnows(pending, current.content)
          ) {
            return {
              cloudArtifacts,
              cloudArtifactsOwnerId: activeOwnerId,
              pendingCloudPushes: {
                ...state.pendingCloudPushes,
                [id]: rebasedPush(pending, current),
              },
            };
          }
          if (current.deleted_at) {
            return {
              cloudArtifacts,
              cloudArtifactsOwnerId: activeOwnerId,
              ...withKeptEdit(state, current),
            };
          }
          if (!live || live.content === current.content) {
            return { cloudArtifacts, cloudArtifactsOwnerId: activeOwnerId, pendingCloudPushes };
          }
          const serverCopy: MobileArtifact = {
            ...live,
            ...cloudTextFor(live, wireToCloudArtifact(current)),
          };
          return {
            artifacts: state.artifacts.map((artifact) =>
              artifact.id === id ? serverCopy : artifact,
            ),
            versionsById: {
              ...state.versionsById,
              [id]: appendVersion(versions.length > 0 ? versions : [live], serverCopy),
            },
            cloudArtifacts,
            cloudArtifactsOwnerId: activeOwnerId,
            pendingCloudPushes,
          };
        });
      },
    }),
    {
      name: 'artifact-store',
      storage: createJSONStorage(() => mmkvStorage),
      skipHydration: true,
      onRehydrateStorage: () => (_state, error) => {
        if (error) console.warn('[artifactStore] Hydration failed:', error);
      },
      partialize: (state) => {
        const artifacts = state.artifacts
          .filter((artifact) => !isSessionOnlyArtifact(state, artifact))
          .slice(0, MAX_ARTIFACTS);
        return {
          artifacts,
          versionsById: versionsForArtifacts(state.versionsById, artifacts),
          ...storedCloudCopies(state.cloudArtifacts, state.cloudArtifactsCursor),
          cloudArtifactsOwnerId: state.cloudArtifactsOwnerId,
          pendingCloudPushes: Object.fromEntries(
            Object.entries(validPendingPushes(state.pendingCloudPushes)).filter(
              ([, push]) => !state.temporaryConversationIds[push.item.conversationId],
            ),
          ),
        };
      },
      version: ARTIFACT_STORE_VERSION,
      migrate: (persistedState, version) => {
        const persisted = persistedState as Partial<ArtifactStoreState> | undefined;
        const scoped = Array.isArray(persisted?.artifacts)
          ? persisted.artifacts.filter(isScopedMobileArtifact)
          : [];
        const artifacts = (
          version < ARTIFACT_STORE_VERSION
            ? repairedStoredArtifacts(scoped, persisted?.versionsById)
            : scoped
        ).slice(0, MAX_ARTIFACTS);
        return {
          artifacts,
          versionsById: versionsForArtifacts(
            version < ARTIFACT_STORE_VERSION
              ? repairedVersions(persisted?.versionsById, artifacts)
              : persisted?.versionsById,
            artifacts,
          ),
          ...readCloudCopies(persisted),
          pendingCloudPushes: validPendingPushes(persisted?.pendingCloudPushes),
        };
      },
      merge: (persistedState, currentState) => {
        const persisted = persistedState as Partial<ArtifactStoreState> | undefined;
        const artifacts = Array.isArray(persisted?.artifacts)
          ? persisted.artifacts.filter(isScopedMobileArtifact).slice(0, MAX_ARTIFACTS)
          : [];
        return {
          ...currentState,
          artifacts,
          versionsById: versionsForArtifacts(persisted?.versionsById, artifacts),
          ...readCloudCopies(persisted),
          pendingCloudPushes: validPendingPushes(persisted?.pendingCloudPushes),
        };
      },
    },
  ),
);

rehydrateWhenMmkvReady(useArtifactStore, 'artifactStore');

/** Without an owner every account's unsynced edits and drafts go; with one, only that account's. */
export function clearUnsentArtifactWork(ownerId?: string): void {
  const owner = normalizedCloudOwnerId(ownerId);
  useArtifactStore.setState((state) => ({
    pendingCloudPushes: owner
      ? Object.fromEntries(
          Object.entries(state.pendingCloudPushes).filter(([, push]) => push.ownerId !== owner),
        )
      : {},
  }));
  clearAccountScopedArtifactDrafts(owner ?? undefined);
}

export function clearAccountScopedArtifactState(): void {
  useArtifactStore.getState().clearAccountScopedArtifacts();
  // Loaded on demand so this store never imports the file service, which reaches the API client.
  const fileService =
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('@/services/fileCreation') as typeof import('@/services/fileCreation');
  void fileService.removeViewerFileCopies().catch((error: unknown) => {
    console.warn('[artifacts] Failed to remove viewed file copies:', error);
  });
}

const SOURCE_KINDS: ReadonlySet<string> = new Set([
  'code',
  'html',
  'react',
  'component',
  'svg',
  'mermaid',
  'diagram',
  'csv',
  'json',
  'table',
  'spreadsheet',
  'data',
]);

function toMobileKind(type: string): MobileArtifactKind {
  if (SOURCE_KINDS.has(type)) return 'code';
  switch (type) {
    case 'chart':
      return 'chart';
    case 'research':
      return 'research';
    case 'image':
      return 'image';
    default:
      return 'document';
  }
}

export function accentColorForKind(
  kind: MobileArtifactKind,
  themeColors: { teal: string; terraCotta: string; agentThinking: string; agentActive: string },
): string {
  switch (kind) {
    case 'code':
      return themeColors.teal;
    case 'chart':
      return themeColors.terraCotta;
    case 'research':
      return themeColors.agentThinking;
    case 'document':
      return themeColors.agentActive;
    case 'image':
      return themeColors.terraCotta;
  }
}

const FENCE_LINE = /^(`{3,}|~{3,})/;
const ARTIFACT_MARKER_LINES: ReadonlySet<string> = new Set(EXPLICIT_ARTIFACT_MARKERS);

function previewLinesFor(source: { type: string; content: string; language?: string }): string[] {
  return studyPreviewLines(source) ?? buildPreviewLines(source.content);
}

function buildPreviewLines(content: string, max = 6): string[] {
  const lines = withoutTitleDirectives(content)
    .split('\n')
    .map((l) => l.trimEnd())
    .filter((l) => l.length > 0 && !FENCE_LINE.test(l.trimStart()));
  const body = ARTIFACT_MARKER_LINES.has(lines[0]?.trim() ?? '') ? lines.slice(1) : lines;
  return body.slice(0, max);
}

const DERIVED_ARTIFACT_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LOCAL_MESSAGE_ID = /^msg_(\d+)_/;
const GENERATED_IMAGE_ID_PREFIX = 'generated-image-';
const MARKDOWN_LANGUAGES: ReadonlySet<string> = new Set(['markdown', 'md']);

function messageMadeAt(messageId: string | undefined): string | undefined {
  if (!messageId) return undefined;
  const ms = isUuidV7(messageId)
    ? uuidV7TimestampMs(messageId)
    : Number(LOCAL_MESSAGE_ID.exec(messageId)?.[1]);
  return Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : undefined;
}

function sourceMessageId(artifact: MobileArtifact): string | undefined {
  if (artifact.messageId) return artifact.messageId;
  return artifact.kind === 'image' && artifact.id.startsWith(GENERATED_IMAGE_ID_PREFIX)
    ? artifact.id.slice(GENERATED_IMAGE_ID_PREFIX.length)
    : undefined;
}

function storedFence(artifact: MobileArtifact): { language: string; content: string } {
  const language = artifact.language ?? 'text';
  const markedDocument =
    artifact.kind === 'document' && MARKDOWN_LANGUAGES.has(language.toLowerCase());
  return {
    language,
    content: markedDocument
      ? `${EXPLICIT_ARTIFACT_MARKER_FOR.markdown}\n${artifact.content}`
      : artifact.content,
  };
}

function isUneditedDerivedArtifact(
  artifact: MobileArtifact,
  versionsById: VersionsById | undefined,
): boolean {
  return (
    !artifact.editedAt &&
    Boolean(artifact.messageId) &&
    DERIVED_ARTIFACT_ID.test(artifact.id) &&
    (versionsById?.[artifact.id]?.length ?? 1) <= 1
  );
}

function repairedStoredArtifacts(
  artifacts: ScopedMobileArtifact[],
  versionsById: VersionsById | undefined,
): ScopedMobileArtifact[] {
  const listed = new Set<string>();
  const repaired: ScopedMobileArtifact[] = [];
  for (const artifact of artifacts) {
    const createdAt = artifact.createdAt ?? messageMadeAt(sourceMessageId(artifact));
    const dated = createdAt ? { ...artifact, createdAt } : artifact;
    if (artifact.kind === 'image') {
      repaired.push(dated);
      continue;
    }
    const fence = storedFence(artifact);
    const source = {
      type: cloudLinkOf(artifact).artifactType ?? detectArtifactType(fence.language, fence.content),
      content: artifact.content,
      ...(artifact.language ? { language: artifact.language } : {}),
    };
    if (!isUneditedDerivedArtifact(artifact, versionsById)) {
      repaired.push({
        ...dated,
        title: storedArtifactTitle(artifact.title, source.type, artifact.language),
        previewLines: previewLinesFor(source),
      });
      continue;
    }
    const sameSource = `${artifact.messageId}\n${artifact.content}`;
    if (listed.has(sameSource)) continue;
    listed.add(sameSource);
    repaired.push({
      ...dated,
      kind: toMobileKind(source.type),
      title: artifactDisplayTitle(source),
      previewLines: previewLinesFor(source),
    });
  }
  return repaired;
}

function repairedVersions(
  versionsById: VersionsById | undefined,
  artifacts: ReadonlyArray<MobileArtifact>,
): VersionsById {
  const versions: VersionsById = { ...(versionsById ?? {}) };
  for (const artifact of artifacts) {
    if ((versions[artifact.id]?.length ?? 0) <= 1) versions[artifact.id] = [artifact];
  }
  return versions;
}

export function formatAgeLabel(iso: string): string {
  const now = Date.now();
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const diffMs = Math.max(0, now - then);
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  return translateDaysAgo(iso);
}

export function canonicalToMobileArtifact(
  artifact: { id: string; type: string; title: string; content: string; language?: string },
  createdAt: string,
  conversationTitle: string,
  themeColors: { teal: string; terraCotta: string; agentThinking: string; agentActive: string },
  provenance: MobileArtifactProvenance,
): ScopedMobileArtifact {
  const kind = toMobileKind(artifact.type);
  return {
    id: artifact.id,
    title: storedArtifactTitle(artifact.title, artifact.type, artifact.language),
    kind,
    language: artifact.language,
    content: artifact.content,
    ageLabel: formatAgeLabel(createdAt),
    createdAt,
    sourceLabel: conversationTitle || 'Chat',
    accentColor: accentColorForKind(kind, themeColors),
    previewLines: previewLinesFor(artifact),
    provenance: requireArtifactProvenance(provenance),
  };
}

function mobileToCanonicalArtifact(artifact: MobileArtifact): SharedArtifact {
  return {
    id: artifact.id,
    type:
      artifact.kind === 'code' ||
      artifact.kind === 'chart' ||
      artifact.kind === 'research' ||
      artifact.kind === 'image'
        ? artifact.kind
        : 'document',
    title: artifact.title,
    content: artifact.content,
    language: artifact.language,
    version: 1,
    createdAt: '1970-01-01T00:00:00.000Z',
  };
}

function withoutSupersededLegacyRows(
  cloud: ReadonlyArray<CloudArtifact>,
  local: ReadonlyArray<MobileArtifact>,
): ReadonlyArray<CloudArtifact> {
  if (legacyIdAdoptions.size === 0) return cloud;
  const localIds = new Set(local.map((artifact) => artifact.id));
  const heldAs = (adopterId: string, content: string): boolean => {
    const adopterRow = cloud.find((row) => row.id === adopterId);
    if (adopterRow && !adopterRow.deletedAt && adopterRow.content === content) return true;
    if (local.some((artifact) => artifact.id === adopterId && artifact.content === content)) {
      return true;
    }
    const versions = useArtifactStore.getState().versionsById[adopterId];
    return Array.isArray(versions) && versions.some((version) => version.content === content);
  };
  return cloud.filter((row) => {
    const adoption = legacyIdAdoptions.get(row.id);
    if (!adoption || row.deletedAt || localIds.has(row.id)) return true;
    if (row.conversationId !== adoption.conversationId || row.messageId !== adoption.messageId) {
      return true;
    }
    return !heldAs(adoption.id, row.content);
  });
}

export function mergeMobileArtifactsForGallery(
  held: ReadonlyArray<MobileArtifact>,
  cloud: ReadonlyArray<CloudArtifact>,
  themeColors: { teal: string; terraCotta: string; agentThinking: string; agentActive: string },
  cloudOwnerId?: string | null,
): MobileArtifact[] {
  const normalizedOwnerId = normalizedCloudOwnerId(cloudOwnerId);
  const local = held.filter(
    (artifact) => !isSessionOnlyArtifact(useArtifactStore.getState(), artifact),
  );
  const ownedCloud = normalizedOwnerId ? withoutSupersededLegacyRows(cloud, local) : [];
  const merged = mergeCloudArtifacts(local.map(mobileToCanonicalArtifact), ownedCloud);
  const visibleIds = new Set(merged.map((artifact) => artifact.id));
  const localIds = new Set(local.map((artifact) => artifact.id));
  const activeCloudById = new Map(
    ownedCloud
      .filter((artifact) => !artifact.deletedAt)
      .map((artifact) => [artifact.id, artifact] as const),
  );
  const fromCloud = (artifact: CloudArtifact): MobileArtifact => {
    const createdAt = artifact.createdAt ?? artifact.updatedAt ?? '1970-01-01T00:00:00.000Z';
    const mapped = canonicalToMobileArtifact(artifact, createdAt, 'AGI Cloud', themeColors, {
      scope: 'cloud',
      ownerId: normalizedOwnerId!,
    });
    return artifact.updatedAt && artifact.updatedAt !== createdAt
      ? { ...mapped, editedAt: artifact.updatedAt }
      : mapped;
  };
  const fromCloudOver = (artifact: MobileArtifact, winner: CloudArtifact): MobileArtifact => {
    const mapped = fromCloud(winner);
    if (winner.content !== artifact.content) return mapped;
    const { editedAt: _serverTime, ...withoutServerTime } = mapped;
    return {
      ...withoutServerTime,
      ageLabel: artifact.ageLabel,
      ...(artifact.createdAt ? { createdAt: artifact.createdAt } : {}),
      ...(artifact.editedAt ? { editedAt: artifact.editedAt } : {}),
    };
  };

  const cloudOnly = merged
    .filter((artifact) => !localIds.has(artifact.id))
    .map((artifact) => activeCloudById.get(artifact.id))
    .filter((artifact): artifact is CloudArtifact => Boolean(artifact))
    .sort((a, b) =>
      (b.updatedAt ?? b.createdAt ?? '').localeCompare(a.updatedAt ?? a.createdAt ?? ''),
    )
    .map(fromCloud);

  const localSequence = local
    .filter((artifact) => visibleIds.has(artifact.id))
    .map((artifact) => {
      const cloudWinner = activeCloudById.get(artifact.id);
      return cloudWinner ? fromCloudOver(artifact, cloudWinner) : artifact;
    });

  return [...cloudOnly, ...localSequence];
}

export function viewerArtifactFor(artifact: MobileArtifact): Artifact {
  return {
    id: artifact.id,
    type: artifact.kind,
    title: artifact.title,
    content: artifact.content,
    ...(artifact.language ? { language: artifact.language } : {}),
  };
}

export function generatedImageToMobileArtifact(input: {
  messageId: string;
  imagePath: string;
  prompt?: string;
  createdAt: string;
  conversationTitle: string;
  provenance: MobileArtifactProvenance;
  accentColor: string;
  conversationId?: string;
}): CloudLinkedMobileArtifact {
  const prompt = input.prompt?.trim();
  return {
    id: `${GENERATED_IMAGE_ID_PREFIX}${input.messageId}`,
    title: prompt ? `Image: ${prompt.slice(0, 72)}` : 'Generated image',
    kind: 'image',
    language: 'PNG',
    content: input.imagePath,
    ageLabel: formatAgeLabel(input.createdAt),
    createdAt: input.createdAt,
    sourceLabel: input.conversationTitle || 'AGI Cloud',
    accentColor: input.accentColor,
    previewLines: prompt ? [prompt] : ['Generated image'],
    provenance: requireArtifactProvenance(input.provenance),
    ...(input.conversationId ? { conversationId: input.conversationId } : {}),
  };
}

export function deriveAndMapToMobileArtifacts(
  markdown: string,
  conversationId: string,
  messageId: string,
  createdAt: string,
  conversationTitle: string,
  provenance: MobileArtifactProvenance,
): CloudLinkedMobileArtifact[] {
  const safeProvenance = requireArtifactProvenance(provenance);
  for (const { id, legacyId } of legacyArtifactIdAdoptions(markdown, {
    conversationId,
    messageId,
  })) {
    legacyIdAdoptions.set(legacyId, { id, conversationId, messageId });
  }
  const shared = deriveArtifacts(markdown, {
    conversationId,
    messageId,
    include: (block) => offersMessageArtifact(block, safeProvenance.scope),
    now: createdAt,
  });

  return shared.map((s) =>
    messageLinkedArtifact(s, conversationId, messageId, conversationTitle, safeProvenance),
  );
}

function messageLinkedArtifact(
  s: {
    id: string;
    type: SharedArtifactType;
    language?: string;
    content: string;
    createdAt: string;
  },
  conversationId: string,
  messageId: string,
  conversationTitle: string,
  provenance: MobileArtifactProvenance,
): CloudLinkedMobileArtifact {
  const kind = toMobileKind(s.type);
  const language = s.type === 'svg' ? 'svg' : s.language === 'text' ? undefined : s.language;
  const source = { type: s.type, content: s.content, ...(language ? { language } : {}) };
  return {
    id: s.id,
    messageId,
    conversationId,
    artifactType: s.type,
    title: artifactDisplayTitle(source),
    kind,
    language,
    content: s.content,
    ageLabel: formatAgeLabel(s.createdAt),
    createdAt: s.createdAt,
    sourceLabel: conversationTitle || 'Chat',
    accentColor: accentColorForKind(kind, agiNativeColors.dark),
    previewLines: previewLinesFor(source),
    provenance,
  };
}

function withoutIndentation(code: string): string {
  return code
    .trim()
    .split('\n')
    .map((line) => line.trim())
    .join('\n');
}

function codeBlockShowing(blocks: readonly DerivedCodeBlock[], code: string) {
  const exact = code.trim();
  const found = blocks.find((block) => block.content === exact);
  if (found) return found;
  const loose = withoutIndentation(code);
  const matches = blocks.filter((block) => withoutIndentation(block.content) === loose);
  return matches.length === 1 ? matches[0] : undefined;
}

function editorArtifactSource(input: {
  markdown: string;
  code: string;
  language: string;
  conversationId: string;
  messageId: string;
}): { id: string; language: string } | null {
  const block = codeBlockShowing(extractCodeBlocks(input.markdown), input.code);
  if (block) {
    return {
      id: computeDerivedArtifactId(
        input.conversationId,
        `${input.messageId}:editor`,
        block.ordinal,
      ),
      language: block.language,
    };
  }
  if (!withoutIndentation(input.markdown).includes(withoutIndentation(input.code))) return null;
  return {
    id: computeDerivedArtifactId(
      input.conversationId,
      `${input.messageId}:editor:${input.language}\n${input.code.trim()}`,
      0,
    ),
    language: input.language,
  };
}

export function codeBlockEditorMobileArtifact(input: {
  markdown: string;
  code: string;
  language: string | undefined;
  conversationId: string;
  messageId: string;
  createdAt: string;
  conversationTitle: string;
  provenance: MobileArtifactProvenance;
}): CloudLinkedMobileArtifact | null {
  const content = input.code.trim();
  if (content.length === 0) return null;
  const source = editorArtifactSource({
    markdown: input.markdown,
    code: input.code,
    language: input.language?.toLowerCase() || 'text',
    conversationId: input.conversationId,
    messageId: input.messageId,
  });
  if (!source) return null;
  return messageLinkedArtifact(
    {
      id: source.id,
      type: detectArtifactType(source.language, content),
      language: source.language,
      content,
      createdAt: input.createdAt,
    },
    input.conversationId,
    input.messageId,
    input.conversationTitle,
    requireArtifactProvenance(input.provenance),
  );
}
