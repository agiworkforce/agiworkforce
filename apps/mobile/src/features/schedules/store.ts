import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { mmkvStorage, rehydrateWhenMmkvReady } from '@/lib/mmkv';
import { api } from '@/services/api';
import {
  fetchSchedules as apiFetchSchedules,
  createSchedule as apiCreateSchedule,
  updateSchedule as apiUpdateSchedule,
  deleteSchedule as apiDeleteSchedule,
  toggleSchedule as apiToggleSchedule,
  fetchScheduleRuns as apiFetchRuns,
  resolveScheduleRunApproval as apiResolveRunApproval,
} from './service';
import {
  MANAGED_CLOUD_SCHEDULE_RUNS_DEFAULT_PAGE_SIZE,
  ManagedCloudScheduleRecentRunListResponseSchema,
  managedCloudScheduleRecentRunsPath,
  managedCloudScheduleRunApproval,
  type ManagedCloudScheduleRecentRun,
} from '@agiworkforce/cloud-contracts';
import type {
  ManagedCloudScheduleRecurrence,
  ManagedCloudScheduleRunApproval,
  ManagedCloudScheduleRunPendingApproval,
  ManagedCloudScheduleTask,
} from '@agiworkforce/cloud-contracts';
import { isMobileScheduleRecurrenceSupported } from './policy';
import {
  captureCloudAccountEpoch,
  isCloudAccountEpochCurrent,
} from '@/src/features/auth/services/cloudAccountSession';
import { ApiHttpError } from '@/services/apiErrors';
import { cloudActionError } from '@/src/shared/utils/cloudActionError';

export type RecurrenceType = ManagedCloudScheduleRecurrence;

export interface Schedule {
  id: string;
  name: string;
  prompt: string;
  model: string;
  recurrence: RecurrenceType;
  recurrenceRule?: string;
  cronExpression?: string;
  scheduledAt: string | null;
  intervalMs?: number;
  daysOfWeek?: number[];
  dayOfMonth?: number;
  timeOfDay: string;
  timezone: string;
  isActive: boolean;
  status?: ManagedCloudScheduleTask['status'];
  actionType?: ManagedCloudScheduleTask['actionType'];
  agentId?: string | null;
  connectors?: string[] | null;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastRunStatus: 'success' | 'failed' | 'pending' | null;
  pausedReason?: ManagedCloudScheduleTask['pausedReason'];
  projectId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduleRun {
  id: string;
  scheduleId: string;
  status: 'success' | 'failed' | 'running' | 'timeout' | 'cancelled' | 'awaiting_approval';
  startedAt: string;
  completedAt: string | null;
  result: string | null;
  error: string | null;
  pendingApproval?: ManagedCloudScheduleRunPendingApproval | null;
  timingNote: string | null;
}

export interface RecentScheduleRun {
  id: string;
  scheduleId: string;
  scheduleName: string;
  status: ScheduleRun['status'];
  startedAt: string;
  completedAt: string | null;
  summary: string | null;
  conversationId: string | null;
}

export type CreateScheduleInput = Omit<
  Schedule,
  | 'id'
  | 'createdAt'
  | 'updatedAt'
  | 'lastRunAt'
  | 'nextRunAt'
  | 'lastRunStatus'
  | 'pausedReason'
  | 'status'
  | 'actionType'
>;

function recentRunSummary(run: ManagedCloudScheduleRecentRun): string | null {
  const text = run.result?.['text'];
  if (typeof text === 'string' && text.trim()) return text.trim();
  return run.output?.trim() ? run.output.trim() : null;
}

function toRecentRun(run: ManagedCloudScheduleRecentRun): RecentScheduleRun {
  return {
    id: run.id,
    scheduleId: run.taskId,
    scheduleName: run.taskName,
    status: run.status,
    startedAt: run.startedAt,
    completedAt: run.completedAt,
    summary: recentRunSummary(run),
    conversationId: run.conversationId ?? null,
  };
}

async function loadRecentRunsPage(
  cursor: string | null,
): Promise<{ runs: RecentScheduleRun[]; nextCursor: string | null }> {
  const value = await api.get<unknown>(
    managedCloudScheduleRecentRunsPath(MANAGED_CLOUD_SCHEDULE_RUNS_DEFAULT_PAGE_SIZE, cursor),
  );
  const parsed = ManagedCloudScheduleRecentRunListResponseSchema.safeParse(value);
  if (!parsed.success) throw new Error('Scheduled runs returned an invalid response.');
  return { runs: parsed.data.runs.map(toRecentRun), nextCursor: parsed.data.nextCursor };
}

export type RecentRunsReadKind = 'refresh' | 'more';

let localChangeSeq = 0;
const localChangeSeqById = new Map<string, number>();
const localChangesInFlight = new Map<string, number>();
const createdLocally = new Set<string>();

function markLocalChange(id: string): void {
  localChangeSeq += 1;
  localChangeSeqById.set(id, localChangeSeq);
}

function beginLocalChange(id: string): () => void {
  markLocalChange(id);
  localChangesInFlight.set(id, (localChangesInFlight.get(id) ?? 0) + 1);
  return () => {
    markLocalChange(id);
    const remaining = (localChangesInFlight.get(id) ?? 1) - 1;
    if (remaining > 0) localChangesInFlight.set(id, remaining);
    else localChangesInFlight.delete(id);
  };
}

function forgetLocalChanges(): void {
  localChangeSeqById.clear();
  localChangesInFlight.clear();
  createdLocally.clear();
}

function mergeFetchedSchedules(
  fetched: Schedule[],
  local: Schedule[],
  readStartedAt: number,
): Schedule[] {
  const changedLocally = (id: string) =>
    localChangesInFlight.has(id) || (localChangeSeqById.get(id) ?? 0) > readStartedAt;
  const localById = new Map(local.map((schedule) => [schedule.id, schedule]));
  const fetchedIds = new Set(fetched.map((schedule) => schedule.id));
  for (const id of fetchedIds) createdLocally.delete(id);
  const added = local.filter(
    (schedule) =>
      createdLocally.has(schedule.id) &&
      changedLocally(schedule.id) &&
      !fetchedIds.has(schedule.id),
  );
  const kept = fetched.flatMap((schedule) => {
    if (!changedLocally(schedule.id)) return [schedule];
    const current = localById.get(schedule.id);
    return current ? [current] : [];
  });
  return [...added, ...kept];
}

function isAlreadyDeleted(error: unknown): boolean {
  return error instanceof ApiHttpError && error.status === 404;
}

interface ScheduleState {
  schedules: Schedule[];
  recentRuns: RecentScheduleRun[];
  recentRunsCursor: string | null;
  recentRunsLoading: boolean;
  recentRunsLoadingMore: boolean;
  recentRunsError: string | null;
  recentRunsErrorSource: RecentRunsReadKind | null;
  runsBySchedule: Record<string, ScheduleRun[]>;
  runsLoadingBySchedule: Record<string, boolean>;
  runsErrorBySchedule: Record<string, string | null>;
  approvalPendingByRun: Record<string, boolean>;
  loading: boolean;
  loadFailed: boolean;
  error: string | null;

  fetchSchedules: () => Promise<void>;
  createSchedule: (data: CreateScheduleInput) => Promise<boolean>;
  updateSchedule: (id: string, data: Partial<CreateScheduleInput>) => Promise<void>;
  deleteSchedule: (id: string) => Promise<boolean>;
  toggleSchedule: (id: string) => Promise<void>;
  fetchRuns: (scheduleId: string) => Promise<void>;
  resolveRunApproval: (
    scheduleId: string,
    runId: string,
    decision: ManagedCloudScheduleRunApproval['decision'],
  ) => Promise<void>;
  getRuns: (scheduleId: string) => ScheduleRun[];
  fetchRecentRuns: () => Promise<void>;
  fetchMoreRecentRuns: () => Promise<void>;
  clearError: () => void;
  clearAccountSchedules: () => void;
}

export const useScheduleStore = create<ScheduleState>()(
  persist(
    (set, get) => ({
      schedules: [],
      recentRuns: [],
      recentRunsCursor: null,
      recentRunsLoading: false,
      recentRunsLoadingMore: false,
      recentRunsError: null,
      recentRunsErrorSource: null,
      runsBySchedule: {},
      runsLoadingBySchedule: {},
      runsErrorBySchedule: {},
      approvalPendingByRun: {},
      loading: false,
      loadFailed: false,
      error: null,

      fetchSchedules: async () => {
        const account = captureCloudAccountEpoch();
        if (!account) return;
        set({ loading: true, loadFailed: false, error: null });
        const readStartedAt = localChangeSeq;
        try {
          const fetched = await apiFetchSchedules();
          if (!isCloudAccountEpochCurrent(account)) return;
          set((state) => ({
            schedules: mergeFetchedSchedules(fetched, state.schedules, readStartedAt),
          }));
        } catch (error) {
          if (!isCloudAccountEpochCurrent(account)) return;
          console.warn('Failed to fetch schedules:', error);
          set({
            loadFailed: true,
            error: 'Could not load scheduled tasks. Check your connection and retry.',
          });
        } finally {
          if (isCloudAccountEpochCurrent(account)) set({ loading: false });
        }
      },

      createSchedule: async (data) => {
        const account = captureCloudAccountEpoch();
        if (!account) return false;
        set({ loading: true, error: null });
        try {
          const schedule = await apiCreateSchedule(data);
          if (!isCloudAccountEpochCurrent(account)) return false;
          markLocalChange(schedule.id);
          createdLocally.add(schedule.id);
          set((state) => ({
            schedules: [schedule, ...state.schedules.filter((s) => s.id !== schedule.id)],
          }));
          return true;
        } catch (error) {
          if (!isCloudAccountEpochCurrent(account)) return false;
          console.warn('Failed to create schedule:', error);
          set({
            error: cloudActionError(
              error,
              'Could not create this task. Check your connection and retry.',
            ),
          });
          throw error;
        } finally {
          if (isCloudAccountEpochCurrent(account)) set({ loading: false });
        }
      },

      updateSchedule: async (id, data) => {
        const account = captureCloudAccountEpoch();
        if (!account) return;
        set({ loading: true, error: null });
        try {
          const updated = await apiUpdateSchedule(id, data);
          if (!isCloudAccountEpochCurrent(account)) return;
          markLocalChange(id);
          set((state) => ({
            schedules: state.schedules.map((s) => (s.id === id ? updated : s)),
          }));
        } catch (error) {
          if (!isCloudAccountEpochCurrent(account)) return;
          console.warn('Failed to update schedule:', error);
          set({
            error: cloudActionError(
              error,
              'Could not save this task. Check your connection and retry.',
            ),
          });
          throw error;
        } finally {
          if (isCloudAccountEpochCurrent(account)) set({ loading: false });
        }
      },

      deleteSchedule: async (id) => {
        const account = captureCloudAccountEpoch();
        if (!account) return false;
        const previousSchedules = get().schedules;
        const removedSchedule = previousSchedules.find((schedule) => schedule.id === id);
        const removedIndex = previousSchedules.findIndex((schedule) => schedule.id === id);
        const removeFromList = () =>
          set((state) => ({
            schedules: state.schedules.filter((s) => s.id !== id),
          }));
        const endLocalChange = beginLocalChange(id);
        removeFromList();

        try {
          await apiDeleteSchedule(id);
          endLocalChange();
          if (!isCloudAccountEpochCurrent(account)) return false;
          removeFromList();
          return true;
        } catch (error) {
          endLocalChange();
          if (!isCloudAccountEpochCurrent(account)) return false;
          if (isAlreadyDeleted(error)) {
            removeFromList();
            return true;
          }
          console.warn('Failed to delete schedule:', error);
          if (removedSchedule) {
            set((state) => {
              if (state.schedules.some((schedule) => schedule.id === id)) return state;
              const schedules = [...state.schedules];
              schedules.splice(Math.min(removedIndex, schedules.length), 0, removedSchedule);
              return { schedules };
            });
          }
          set({ error: 'Could not delete this task. Check your connection and retry.' });
          return false;
        }
      },

      toggleSchedule: async (id) => {
        const account = captureCloudAccountEpoch();
        if (!account) return;
        const schedule = get().schedules.find((s) => s.id === id);
        if (!schedule) return;

        const newActive = !schedule.isActive;
        if (newActive && !isMobileScheduleRecurrenceSupported(schedule.recurrence)) {
          set({
            error: 'Choose Once, Daily, Weekly, or Monthly before activating this legacy schedule.',
          });
          return;
        }

        set((state) => ({
          schedules: state.schedules.map((s) => (s.id === id ? { ...s, isActive: newActive } : s)),
        }));

        const endLocalChange = beginLocalChange(id);
        try {
          const updated = await apiToggleSchedule(id, newActive);
          endLocalChange();
          if (!isCloudAccountEpochCurrent(account)) return;
          set((state) => ({
            schedules: state.schedules.map((item) =>
              item.id === id && item.isActive === newActive ? updated : item,
            ),
          }));
        } catch (error) {
          endLocalChange();
          if (!isCloudAccountEpochCurrent(account)) return;
          console.warn('Failed to toggle schedule:', error);
          set((state) => ({
            schedules: state.schedules.map((s) =>
              s.id === id && s.isActive === newActive ? { ...s, isActive: schedule.isActive } : s,
            ),
          }));
          set({
            error: cloudActionError(
              error,
              'Could not change this task. Check your connection and retry.',
            ),
          });
        }
      },

      fetchRuns: async (scheduleId) => {
        const account = captureCloudAccountEpoch();
        if (!account) return;
        set((state) => ({
          runsLoadingBySchedule: {
            ...state.runsLoadingBySchedule,
            [scheduleId]: true,
          },
          runsErrorBySchedule: {
            ...state.runsErrorBySchedule,
            [scheduleId]: null,
          },
        }));
        try {
          const runs = await apiFetchRuns(scheduleId);
          if (!isCloudAccountEpochCurrent(account)) return;
          set((state) => {
            const updated = { ...state.runsBySchedule, [scheduleId]: runs };
            const activeIds = new Set(state.schedules.map((s) => s.id));
            for (const key of Object.keys(updated)) {
              if (!activeIds.has(key)) delete updated[key];
            }
            return { runsBySchedule: updated };
          });
        } catch (error) {
          if (!isCloudAccountEpochCurrent(account)) return;
          console.warn('Failed to fetch schedule runs:', error);
          set((state) => ({
            runsErrorBySchedule: {
              ...state.runsErrorBySchedule,
              [scheduleId]: 'Could not load run history. Check your connection and retry.',
            },
          }));
        } finally {
          if (isCloudAccountEpochCurrent(account)) {
            set((state) => ({
              runsLoadingBySchedule: {
                ...state.runsLoadingBySchedule,
                [scheduleId]: false,
              },
            }));
          }
        }
      },

      resolveRunApproval: async (scheduleId, runId, decision) => {
        const account = captureCloudAccountEpoch();
        if (!account) return;
        const pending = get().runsBySchedule[scheduleId]?.find(
          (run) => run.id === runId,
        )?.pendingApproval;
        if (!pending) return;
        set((state) => ({
          approvalPendingByRun: { ...state.approvalPendingByRun, [runId]: true },
          runsErrorBySchedule: { ...state.runsErrorBySchedule, [scheduleId]: null },
        }));
        try {
          const resolved = await apiResolveRunApproval(
            scheduleId,
            runId,
            managedCloudScheduleRunApproval(pending, decision),
          );
          if (!isCloudAccountEpochCurrent(account)) return;
          set((state) => ({
            runsBySchedule: {
              ...state.runsBySchedule,
              [scheduleId]: (state.runsBySchedule[scheduleId] ?? []).map((run) =>
                run.id === resolved.id ? resolved : run,
              ),
            },
          }));
          await get().fetchSchedules();
        } catch (error) {
          if (!isCloudAccountEpochCurrent(account)) return;
          set((state) => ({
            runsErrorBySchedule: {
              ...state.runsErrorBySchedule,
              [scheduleId]: cloudActionError(
                error,
                'The approval could not be sent. Check your connection and retry.',
              ),
            },
          }));
        } finally {
          if (isCloudAccountEpochCurrent(account)) {
            set((state) => ({
              approvalPendingByRun: { ...state.approvalPendingByRun, [runId]: false },
            }));
          }
        }
      },

      getRuns: (scheduleId) => {
        return get().runsBySchedule[scheduleId] ?? [];
      },

      fetchRecentRuns: async () => {
        const account = captureCloudAccountEpoch();
        if (!account) return;
        set({ recentRunsLoading: true, recentRunsError: null, recentRunsErrorSource: null });
        try {
          const page = await loadRecentRunsPage(null);
          if (!isCloudAccountEpochCurrent(account)) return;
          set({ recentRuns: page.runs, recentRunsCursor: page.nextCursor });
        } catch (error) {
          if (!isCloudAccountEpochCurrent(account)) return;
          console.warn('Failed to fetch recent schedule runs:', error);
          set({
            recentRunsError: 'Could not load scheduled runs. Check your connection and retry.',
            recentRunsErrorSource: 'refresh',
          });
        } finally {
          if (isCloudAccountEpochCurrent(account)) set({ recentRunsLoading: false });
        }
      },

      fetchMoreRecentRuns: async () => {
        const account = captureCloudAccountEpoch();
        const { recentRunsCursor, recentRunsLoading, recentRunsLoadingMore } = get();
        if (!account || !recentRunsCursor || recentRunsLoading || recentRunsLoadingMore) return;
        set((state) =>
          state.recentRunsErrorSource === 'refresh'
            ? { recentRunsLoadingMore: true }
            : { recentRunsLoadingMore: true, recentRunsError: null, recentRunsErrorSource: null },
        );
        try {
          const page = await loadRecentRunsPage(recentRunsCursor);
          if (!isCloudAccountEpochCurrent(account)) return;
          set((state) => {
            const known = new Set(state.recentRuns.map((run) => run.id));
            return {
              recentRuns: [...state.recentRuns, ...page.runs.filter((run) => !known.has(run.id))],
              recentRunsCursor: page.nextCursor,
            };
          });
        } catch (error) {
          if (!isCloudAccountEpochCurrent(account)) return;
          console.warn('Failed to fetch more schedule runs:', error);
          set((state) =>
            state.recentRunsErrorSource === 'refresh'
              ? state
              : {
                  recentRunsError: 'Could not load more runs. Check your connection and retry.',
                  recentRunsErrorSource: 'more',
                },
          );
        } finally {
          if (isCloudAccountEpochCurrent(account)) set({ recentRunsLoadingMore: false });
        }
      },

      clearError: () => {
        set({ error: null });
      },

      clearAccountSchedules: () => {
        forgetLocalChanges();
        set({
          schedules: [],
          recentRuns: [],
          recentRunsCursor: null,
          recentRunsLoading: false,
          recentRunsLoadingMore: false,
          recentRunsError: null,
          recentRunsErrorSource: null,
          runsBySchedule: {},
          runsLoadingBySchedule: {},
          runsErrorBySchedule: {},
          approvalPendingByRun: {},
          loading: false,
          loadFailed: false,
          error: null,
        });
      },
    }),
    {
      name: 'schedule-store',
      storage: createJSONStorage(() => mmkvStorage),
      skipHydration: true,
      onRehydrateStorage: () => (_state, error) => {
        if (error) console.warn('[scheduleStore] Hydration failed:', error);
      },
      partialize: (state) => ({
        schedules: state.schedules,
      }),
    },
  ),
);

rehydrateWhenMmkvReady(useScheduleStore, 'schedule-store');
