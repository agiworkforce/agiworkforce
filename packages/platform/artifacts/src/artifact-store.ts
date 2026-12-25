/**
 * Shared, platform-agnostic artifact store (consolidation Step 1b).
 *
 * Returns a Zustand **vanilla** store (`createStore`) so each surface wraps it with its own
 * React bindings + persistence: exactly like {@link createChatStore}. PURE: no `next/`, no
 * `@tauri-apps`, no DOM. Operates on the canonical {@link SharedArtifact} (from
 * `@agiworkforce/types`); each surface maps it to its own view type (web `ArtifactData`,
 * mobile `MobileArtifact`).
 *
 * Replaces the three forked artifact stores (web `features/chat/stores/artifacts-store.ts`,
 * desktop Tauri-SQLite store, mobile MMKV store), see
 * `docs/plans/shared-packages-consolidation-plan-2026-06-21.md` §4 (Step 1b).
 *
 * Versioning is CONTENT-keyed: re-upserting an artifact with identical content is idempotent
 * (so deterministic re-derivation never spuriously bumps a version, despite changing
 * timestamps); upserting the SAME id with DIFFERENT content appends a new version. This makes
 * derived artifacts stable and editable artifacts versioned, on one model.
 *
 * @module artifacts/artifactStore
 */

import { createStore, type StoreApi } from 'zustand/vanilla';
import type { SharedArtifact } from '@agiworkforce/types';

export interface ArtifactStoreState {
  artifacts: SharedArtifact[];
  versionsById: Record<string, SharedArtifact[]>;
  selectedArtifactId: string | null;
  panelOpen: boolean;
  /** An artifact the user asked to edit, waiting for the viewer to open its source editor. */
  editRequestedArtifactId: string | null;

  upsertArtifact: (artifact: SharedArtifact) => void;
  upsertArtifacts: (artifacts: SharedArtifact[]) => void;
  removeArtifact: (id: string) => void;
  clearConversation: (conversationId: string) => void;
  clearAll: () => void;

  /**
   * Re-publish an earlier version as the newest one. History is append-only, so
   * a restore adds a version rather than deleting the ones after it; restoring
   * the current version is a no-op and reports false.
   */
  restoreArtifactVersion: (id: string, version: number) => boolean;

  getArtifact: (id: string) => SharedArtifact | undefined;
  getArtifactVersions: (id: string) => SharedArtifact[];
  getConversationArtifacts: (conversationId: string) => SharedArtifact[];

  selectArtifact: (id: string | null) => void;
  setPanelOpen: (open: boolean) => void;
  togglePanel: () => void;
  openArtifact: (id: string) => void;
  openArtifactForEditing: (id: string) => void;
  clearEditRequest: () => void;
}

export interface CreateArtifactStoreOptions {
  maxArtifacts?: number;
  /** Artifacts that make room last when `maxArtifacts` is reached, such as edits not saved elsewhere. */
  keepsLongest?: (id: string) => boolean;
}

export type ArtifactStore = StoreApi<ArtifactStoreState>;

interface Collection {
  artifacts: SharedArtifact[];
  versionsById: Record<string, SharedArtifact[]>;
}

function upsertOne(
  state: Collection,
  incoming: SharedArtifact,
  { maxArtifacts, keepsLongest }: CreateArtifactStoreOptions,
): Collection {
  const existing = state.artifacts.find((a) => a.id === incoming.id);

  if (!existing) {
    let artifacts = [...state.artifacts, incoming];
    const versionsById = { ...state.versionsById, [incoming.id]: [incoming] };
    if (maxArtifacts && maxArtifacts > 0 && artifacts.length > maxArtifacts) {
      const dropped = state.artifacts.find((a) => !keepsLongest?.(a.id)) ?? artifacts[0]!;
      artifacts = artifacts.filter((a) => a !== dropped);
      delete versionsById[dropped.id];
    }
    return { artifacts, versionsById };
  }

  const contentUnchanged = existing.content === incoming.content;
  const metadataUnchanged =
    existing.title === incoming.title && existing.language === incoming.language;
  if (contentUnchanged && metadataUnchanged) return state;

  if (contentUnchanged) {
    const patched: SharedArtifact = {
      ...existing,
      title: incoming.title,
      language: incoming.language,
    };
    return {
      artifacts: state.artifacts.map((a) => (a.id === incoming.id ? patched : a)),
      versionsById: {
        ...state.versionsById,
        [incoming.id]: (state.versionsById[incoming.id] ?? [existing]).map((v) =>
          v.version === existing.version ? patched : v,
        ),
      },
    };
  }

  const nextVersion: SharedArtifact = {
    ...incoming,
    version: existing.version + 1,
    createdAt: existing.createdAt,
    updatedAt: incoming.updatedAt ?? incoming.createdAt,
  };
  return {
    artifacts: state.artifacts.map((a) => (a.id === incoming.id ? nextVersion : a)),
    versionsById: {
      ...state.versionsById,
      [incoming.id]: [...(state.versionsById[incoming.id] ?? [existing]), nextVersion],
    },
  };
}

export function createArtifactStore(options: CreateArtifactStoreOptions = {}): ArtifactStore {
  return createStore<ArtifactStoreState>((set, get) => ({
    artifacts: [],
    versionsById: {},
    selectedArtifactId: null,
    panelOpen: false,
    editRequestedArtifactId: null,

    upsertArtifact: (artifact) => set((s) => upsertOne(s, artifact, options)),

    upsertArtifacts: (incoming) =>
      set((s) => incoming.reduce<Collection>((acc, a) => upsertOne(acc, a, options), s)),

    removeArtifact: (id) =>
      set((s) => {
        const versionsById = { ...s.versionsById };
        delete versionsById[id];
        return {
          artifacts: s.artifacts.filter((a) => a.id !== id),
          versionsById,
          selectedArtifactId: s.selectedArtifactId === id ? null : s.selectedArtifactId,
          editRequestedArtifactId:
            s.editRequestedArtifactId === id ? null : s.editRequestedArtifactId,
        };
      }),

    clearConversation: (conversationId) =>
      set((s) => {
        const versionsById = { ...s.versionsById };
        for (const a of s.artifacts) {
          if (a.conversationId === conversationId) delete versionsById[a.id];
        }
        const artifacts = s.artifacts.filter((a) => a.conversationId !== conversationId);
        const stillSelected =
          s.selectedArtifactId && artifacts.some((a) => a.id === s.selectedArtifactId);
        return {
          artifacts,
          versionsById,
          selectedArtifactId: stillSelected ? s.selectedArtifactId : null,
        };
      }),

    clearAll: () =>
      set({
        artifacts: [],
        versionsById: {},
        selectedArtifactId: null,
        editRequestedArtifactId: null,
      }),

    restoreArtifactVersion: (id, version) => {
      const state = get();
      const current = state.artifacts.find((a) => a.id === id);
      const target = (state.versionsById[id] ?? []).find((v) => v.version === version);
      if (!current || !target || target === current) return false;
      if (current.content === target.content && current.title === target.title) return false;
      set((s) =>
        upsertOne(
          s,
          { ...target, version: current.version, updatedAt: new Date().toISOString() },
          options,
        ),
      );
      return true;
    },

    getArtifact: (id) => get().artifacts.find((a) => a.id === id),
    getArtifactVersions: (id) => get().versionsById[id] ?? [],
    getConversationArtifacts: (conversationId) =>
      get().artifacts.filter((a) => a.conversationId === conversationId),

    selectArtifact: (id) => set({ selectedArtifactId: id, editRequestedArtifactId: null }),
    setPanelOpen: (open) => set({ panelOpen: open }),
    togglePanel: () => set((s) => ({ panelOpen: !s.panelOpen })),
    openArtifact: (id) =>
      set({ selectedArtifactId: id, panelOpen: true, editRequestedArtifactId: null }),
    openArtifactForEditing: (id) =>
      set({ selectedArtifactId: id, panelOpen: true, editRequestedArtifactId: id }),
    clearEditRequest: () => set({ editRequestedArtifactId: null }),
  }));
}
