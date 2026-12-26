import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { bigintGreater } from '@agiworkforce/sync';
import type { ManagedCloudProject } from '@agiworkforce/cloud-contracts';
import { mmkvStorage, rehydrateWhenMmkvReady } from '@/lib/mmkv';
import { moveRowsToWorkspace, type HeldWorkspaceRow } from '@/stores/workspaceRows';

export interface CloudProject {
  id: string;
  name: string;
  description: string | null;
  instructions: string | null;
  color: string | null;
  isArchived: boolean;
  metadata: Record<string, unknown> | null;
  source: 'mobile' | 'desktop' | 'web';
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  serverVersion?: string;
}

export type CloudProjectDetails = Pick<
  ManagedCloudProject,
  | 'iconEmoji'
  | 'accentColor'
  | 'defaultModelId'
  | 'conversationCount'
  | 'knowledgeFileCount'
  | 'usesGlobalMemory'
  | 'usesAccountInstructions'
  | 'usesAccountStyle'
  | 'isOrgShared'
  | 'sharedAccess'
>;

const pendingProjectFetches = new Map<string, { generation: number; count: number }>();

export function beginCloudProjectFetch(id: string): {
  isCurrent: () => boolean;
  release: () => void;
} {
  const entry = pendingProjectFetches.get(id) ?? { generation: 0, count: 0 };
  entry.count += 1;
  pendingProjectFetches.set(id, entry);
  const generation = entry.generation;
  return {
    isCurrent: () => pendingProjectFetches.get(id)?.generation === generation,
    release: () => {
      const current = pendingProjectFetches.get(id);
      if (current !== entry) return;
      current.count -= 1;
      if (current.count === 0) pendingProjectFetches.delete(id);
    },
  };
}

function invalidateProjectFetch(id: string): void {
  const entry = pendingProjectFetches.get(id);
  if (entry) entry.generation += 1;
}

interface CloudProjectState {
  projects: CloudProject[];
  /** The workspace `projects` were pulled from; null until a pull has named it. */
  workspaceScope: string | null;
  /** Projects of other workspaces with a change still to send. Never shown. */
  heldProjects: HeldWorkspaceRow<CloudProject>[];

  activeProjectId: string | null;
  details: Record<string, CloudProjectDetails>;

  upsertCloudProject: (project: CloudProject) => void;
  hardDeleteCloudProject: (id: string) => void;
  applyCloudProjectDeltas: (deltas: CloudProject[]) => void;
  moveCloudProjectsToWorkspace: (scope: string, pendingIds: readonly string[]) => void;
  setActiveCloudProject: (id: string | null) => void;
  clearCloudProjectData: () => void;
  setCloudProjectDetails: (projects: readonly ManagedCloudProject[]) => void;
  patchCloudProjectDetails: (id: string, patch: Partial<CloudProjectDetails>) => void;
}

export const useCloudProjectStore = create<CloudProjectState>()(
  persist(
    (set) => ({
      projects: [],
      workspaceScope: null,
      heldProjects: [],
      activeProjectId: null,
      details: {},

      upsertCloudProject: (project) => {
        set((state) => {
          if (state.heldProjects.some((held) => held.row.id === project.id)) {
            return {
              heldProjects: state.heldProjects.map((held) =>
                held.row.id === project.id ? { ...held, row: project } : held,
              ),
            };
          }
          const idx = state.projects.findIndex((p) => p.id === project.id);
          const projects =
            idx === -1
              ? [...state.projects, project]
              : state.projects.map((p, i) => (i === idx ? project : p));
          const activeProjectId =
            project.deletedAt !== null && state.activeProjectId === project.id
              ? null
              : state.activeProjectId;
          return { projects, activeProjectId };
        });
      },

      hardDeleteCloudProject: (id) => {
        invalidateProjectFetch(id);
        set((state) => ({
          projects: state.projects.filter((p) => p.id !== id),
          heldProjects: state.heldProjects.filter((held) => held.row.id !== id),
          activeProjectId: state.activeProjectId === id ? null : state.activeProjectId,
        }));
      },

      applyCloudProjectDeltas: (deltas) => {
        set((state) => {
          const byId = new Map(state.projects.map((p) => [p.id, p]));
          let activeProjectId = state.activeProjectId;
          for (const delta of deltas) {
            const current = byId.get(delta.id);
            if (
              current?.serverVersion &&
              delta.serverVersion &&
              bigintGreater(current.serverVersion, delta.serverVersion)
            ) {
              continue;
            }
            if (delta.deletedAt !== null) {
              invalidateProjectFetch(delta.id);
              byId.delete(delta.id);
              if (activeProjectId === delta.id) activeProjectId = null;
            } else {
              byId.set(delta.id, delta);
            }
          }
          return { projects: Array.from(byId.values()), activeProjectId };
        });
      },

      moveCloudProjectsToWorkspace: (scope, pendingIds) => {
        for (const entry of pendingProjectFetches.values()) entry.generation += 1;
        set((state) => {
          const { rows, held } = moveRowsToWorkspace(
            {
              rows: state.projects,
              held: state.heldProjects,
              workspaceScope: state.workspaceScope,
            },
            scope,
            pendingIds,
          );
          return {
            projects: rows,
            heldProjects: held,
            workspaceScope: scope,
            activeProjectId: state.workspaceScope === null ? state.activeProjectId : null,
          };
        });
      },

      setActiveCloudProject: (id) => {
        set((state) => {
          if (id === null) return { activeProjectId: null };
          const live = state.projects.some((p) => p.id === id && p.deletedAt === null);
          return live ? { activeProjectId: id } : state;
        });
      },

      clearCloudProjectData: () => {
        for (const entry of pendingProjectFetches.values()) entry.generation += 1;
        set({
          projects: [],
          heldProjects: [],
          workspaceScope: null,
          activeProjectId: null,
          details: {},
        });
      },

      setCloudProjectDetails: (projects) => {
        set((state) => {
          const details = { ...state.details };
          for (const project of projects) {
            details[project.id] = {
              iconEmoji: project.iconEmoji ?? null,
              accentColor: project.accentColor ?? null,
              defaultModelId: project.defaultModelId ?? null,
              conversationCount: project.conversationCount ?? null,
              knowledgeFileCount: project.knowledgeFileCount ?? null,
              usesGlobalMemory: project.usesGlobalMemory !== false,
              usesAccountInstructions: project.usesAccountInstructions !== false,
              usesAccountStyle: project.usesAccountStyle !== false,
              isOrgShared: project.isOrgShared === true,
              sharedAccess: project.sharedAccess ?? null,
            };
          }
          return { details };
        });
      },

      patchCloudProjectDetails: (id, patch) => {
        set((state) => ({
          details: { ...state.details, [id]: { ...state.details[id], ...patch } },
        }));
      },
    }),
    {
      name: 'projects-store-cloud',
      storage: createJSONStorage(() => mmkvStorage),
      skipHydration: true,
      onRehydrateStorage: () => (_state, error) => {
        if (error) console.warn('[cloudProjectStore] Hydration failed:', error);
      },
      // activeProjectId scopes one new chat started from a project; persisting it
      // would put every later chat into that project.
      partialize: (state) => ({
        projects: state.projects,
        workspaceScope: state.workspaceScope,
        heldProjects: state.heldProjects,
      }),
      merge: (persisted, current) => {
        const stored = persisted as Partial<CloudProjectState> | undefined;
        return {
          ...current,
          projects: stored?.projects ?? current.projects,
          workspaceScope: stored?.workspaceScope ?? current.workspaceScope,
          heldProjects: stored?.heldProjects ?? current.heldProjects,
        };
      },
    },
  ),
);

rehydrateWhenMmkvReady(useCloudProjectStore, 'projects-store-cloud');
