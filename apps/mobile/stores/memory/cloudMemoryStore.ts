import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { mmkvStorage, rehydrateWhenMmkvReady } from '@/lib/mmkv';
import { moveRowsToWorkspace, type HeldWorkspaceRow } from '@/stores/workspaceRows';

export interface CloudMemoryEntry {
  id: string;
  content: string;
  category: string | null;
  source: 'mobile' | 'desktop' | 'web' | 'auto';
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  serverVersion?: string;
  isDeleted: boolean;
  origin?: string | null;
  sourceConversationId?: string | null;
  sourceConversationTitle?: string | null;
  projectId?: string | null;
  projectName?: string | null;
}

interface CloudMemoryState {
  entries: CloudMemoryEntry[];
  /** The workspace `entries` were pulled from; null until a pull has named it. */
  workspaceScope: string | null;
  /** Memories of other workspaces with a change still to send. Never shown. */
  heldEntries: HeldWorkspaceRow<CloudMemoryEntry>[];

  upsertCloudMemory: (entry: CloudMemoryEntry) => void;
  hardDeleteCloudMemory: (id: string) => void;
  applyCloudMemoryDeltas: (deltas: CloudMemoryEntry[]) => void;
  moveCloudMemoryToWorkspace: (scope: string, pendingIds: readonly string[]) => void;
  clearCloudMemoryData: () => void;
}

export const useCloudMemoryStore = create<CloudMemoryState>()(
  persist(
    (set) => ({
      entries: [],
      workspaceScope: null,
      heldEntries: [],

      upsertCloudMemory: (entry) => {
        set((state) => {
          if (state.heldEntries.some((held) => held.row.id === entry.id)) {
            return {
              heldEntries: state.heldEntries.map((held) =>
                held.row.id === entry.id ? { ...held, row: entry } : held,
              ),
            };
          }
          const idx = state.entries.findIndex((e) => e.id === entry.id);
          if (idx === -1) return { entries: [...state.entries, entry] };
          const updated = [...state.entries];
          updated[idx] = entry;
          return { entries: updated };
        });
      },

      hardDeleteCloudMemory: (id) => {
        set((state) => ({
          entries: state.entries.filter((e) => e.id !== id),
          heldEntries: state.heldEntries.filter((held) => held.row.id !== id),
        }));
      },

      applyCloudMemoryDeltas: (deltas) => {
        set((state) => {
          const byId = new Map(state.entries.map((e) => [e.id, e]));
          for (const delta of deltas) {
            if (delta.isDeleted) {
              byId.delete(delta.id);
            } else {
              byId.set(delta.id, delta);
            }
          }
          return { entries: Array.from(byId.values()) };
        });
      },

      moveCloudMemoryToWorkspace: (scope, pendingIds) => {
        set((state) => {
          const { rows, held } = moveRowsToWorkspace(
            { rows: state.entries, held: state.heldEntries, workspaceScope: state.workspaceScope },
            scope,
            pendingIds,
          );
          return { entries: rows, heldEntries: held, workspaceScope: scope };
        });
      },

      clearCloudMemoryData: () => {
        set({ entries: [], heldEntries: [], workspaceScope: null });
      },
    }),
    {
      name: 'memory-store-cloud',
      storage: createJSONStorage(() => mmkvStorage),
      skipHydration: true,
      onRehydrateStorage: () => (_state, error) => {
        if (error) console.warn('[cloudMemoryStore] Hydration failed:', error);
      },
      partialize: (state) => ({
        entries: state.entries,
        workspaceScope: state.workspaceScope,
        heldEntries: state.heldEntries,
      }),
    },
  ),
);

rehydrateWhenMmkvReady(useCloudMemoryStore, 'memory-store-cloud');
