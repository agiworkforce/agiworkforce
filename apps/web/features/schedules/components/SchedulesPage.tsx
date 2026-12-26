'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { toUserMessageWithStatus } from '@agiworkforce/unified-chat';
import {
  ErrorCode,
  getBillingPlanPricing,
  getPlanMaxScheduledTasks,
  scheduledTasksMinimumPlan,
  type BillingPlanTier,
} from '@agiworkforce/types';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  SearchInput,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Skeleton,
  Spinner,
  useConfirmAction,
} from '@agiworkforce/ui';
import {
  CalendarClock,
  ChevronDown,
  Copy,
  LayoutTemplate,
  MessageSquare,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
import { announceInFlightTurnSettled } from '@/lib/hooks/inFlightTurnRecovery';
import { ScheduleCard, scheduleCardElementId, type ScheduleOperation } from './ScheduleCard';
import { ScheduleForm, type ScheduleAgentOption, type ScheduleSubmitError } from './ScheduleForm';
import { RecentScheduleResults } from './RecentScheduleResults';
import {
  SCHEDULE_TEMPLATES,
  scheduleTemplateIcon,
  type ScheduleTemplate,
} from '../lib/schedule-templates';
import { scheduleApprovalPayload } from '../lib/schedule-approval';
import type { ScheduleApprovalDecision, ScheduleHistoryState } from './ScheduleRunHistory';
import {
  deriveScheduleName,
  createInitialScheduleDraft,
  scheduleShareToDraft,
  scheduleToDraft,
  validateAndBuildScheduleRequest,
} from '../lib/schedule-form';
import { ScheduleApiError, scheduleApi, type ScheduleApi } from '../services/schedule-api';
import {
  MANAGED_CLOUD_SCHEDULES_DEFAULT_PAGE_SIZE,
  MANAGED_CLOUD_SCHEDULE_RUNS_DEFAULT_PAGE_SIZE,
  SCHEDULE_RUN_REPLAYED_NOTICE,
  managedCloudScheduleShareUrlPath,
  type ManagedCloudScheduleShare,
} from '@agiworkforce/cloud-contracts';
import { useSettingsModal } from '@/features/settings/components/SettingsModalProvider';
import { toUserMessage } from '@/lib/user-error-message';
import { getScheduleModelOptions } from '@/lib/schedules/schedule-models';
import { SWEEP_INTERVAL_MS } from '@/lib/schedules/schedule-time';
import {
  formatDateTime,
  scheduleResultText,
  type ScheduleDraft,
  type ScheduleFormErrors,
  type ScheduleRun,
  type ScheduleTask,
} from '../types';

/**
 * Kept as prose in the create dialog, where someone is about to rely on an
 * unattended run, rather than as a maturity chip in the header. The warning is
 * the load-bearing half; the alpha framing was branding.
 */
export const SCHEDULE_RELIABILITY_NOTE =
  'An unattended run can fail or be skipped, and behaviour may change.';

const SCHEDULE_PAGE_SIZE = MANAGED_CLOUD_SCHEDULES_DEFAULT_PAGE_SIZE;
const RUN_PAGE_SIZE = MANAGED_CLOUD_SCHEDULE_RUNS_DEFAULT_PAGE_SIZE;

type ScheduleStatusFilter = 'all' | ScheduleTask['status'];

const STATUS_FILTERS: Array<{ id: ScheduleStatusFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'paused', label: 'Paused' },
  { id: 'completed', label: 'Completed' },
  { id: 'failed', label: 'Failed' },
  { id: 'expired', label: 'Expired' },
];

type ScheduleSortOrder = 'next-run' | 'recently-created';

const SORT_OPTIONS: Array<{ id: ScheduleSortOrder; label: string }> = [
  { id: 'next-run', label: 'Next run' },
  { id: 'recently-created', label: 'Recently created' },
];

const TEMPLATE_GRID_ID = 'schedule-templates';

const FINE_POINTER_QUERY = '(pointer: fine)';

function compareByNextRun(left: ScheduleTask, right: ScheduleTask): number {
  if (left.isEnabled !== right.isEnabled) return left.isEnabled ? -1 : 1;
  const leftNext = left.nextExecutionAt ? new Date(left.nextExecutionAt).getTime() : Infinity;
  const rightNext = right.nextExecutionAt ? new Date(right.nextExecutionAt).getTime() : Infinity;
  return leftNext - rightNext || right.createdAt.localeCompare(left.createdAt);
}

function compareByRecentlyCreated(left: ScheduleTask, right: ScheduleTask): number {
  return right.createdAt.localeCompare(left.createdAt);
}

function matchesScheduleSearch(schedule: ScheduleTask, query: string): boolean {
  if (!query) return true;
  return [schedule.name, schedule.description ?? ''].join(' ').toLocaleLowerCase().includes(query);
}

/**
 * How often to re-check whether a "due" schedule is actually mid-run.
 *
 * There is no push channel and no schedule-level 'running' status (the
 * enum only has active/paused/completed/failed/expired, see
 * ManagedCloudScheduleTaskSchema), so this polls the one signal that does
 * carry it: the schedule's own run history.
 */
const RUNNING_POLL_INTERVAL_MS = 6_000;

/**
 * How long a schedule stays a polling candidate after its `nextExecutionAt`
 * passes. Bounds the cost of `RUNNING_POLL_INTERVAL_MS` polling to schedules
 * that could plausibly be executing right now, instead of re-checking every
 * enabled schedule on the page every tick, `nextExecutionAt` does not
 * change again until the next full schedule-list refresh, so without this
 * bound a stale due time would poll forever.
 */
const RUNNING_DUE_WINDOW_MS = 2 * 60_000;

const SCHEDULES_MINIMUM_PLAN = scheduledTasksMinimumPlan();
const SCHEDULES_PLAN_NOTICE = SCHEDULES_MINIMUM_PLAN
  ? `Scheduled tasks are available on ${getBillingPlanPricing(SCHEDULES_MINIMUM_PLAN).label} and higher plans.`
  : 'Scheduled tasks are not available on this plan.';

const EMPTY_HISTORY: ScheduleHistoryState = {
  status: 'idle',
  runs: [],
  error: null,
  hasMore: false,
  nextOffset: 0,
  loadingMore: false,
};

export interface ScheduleProjectOption {
  id: string;
  name: string;
}

export interface ScheduleProjectScope {
  projectId: string;
  projectName: string;
}

interface SchedulesPageProps {
  focusScheduleId?: string | null;
  sharedScheduleToken?: string | null;
  draftPrompt?: string | null;
  /** The handed-over prompt is in the form; whoever held it can let it go. */
  onDraftPromptSeeded?: () => void;
  draftAgentId?: string | null;
  /** The shared schedule is now one of the person's own; its link can leave the address. */
  onSharedScheduleAdded?: () => void;
  agents?: readonly ScheduleAgentOption[];
  api?: ScheduleApi;
  now?: () => Date;
  createIdempotencyKey?: () => string;
  scope?: ScheduleProjectScope | null;
  projects?: ScheduleProjectOption[];
  subscriptionTier: BillingPlanTier;
  onOpenChat: (conversationId: string) => void;
}

const NO_AGENTS: readonly ScheduleAgentOption[] = [];

function errorMessage(error: unknown, fallback: string): string {
  return toUserMessageWithStatus(error, fallback);
}

function uniqueSchedules(current: ScheduleTask[], incoming: ScheduleTask[]): ScheduleTask[] {
  const byId = new Map(current.map((schedule) => [schedule.id, schedule]));
  for (const schedule of incoming) byId.set(schedule.id, schedule);
  return [...byId.values()];
}

function uniqueRuns(current: ScheduleRun[], incoming: ScheduleRun[]): ScheduleRun[] {
  const byId = new Map(current.map((run) => [run.id, run]));
  for (const run of incoming) byId.set(run.id, run);
  return [...byId.values()].sort(
    (left, right) => new Date(right.startedAt).getTime() - new Date(left.startedAt).getTime(),
  );
}

function defaultIdempotencyKey(): string {
  return globalThis.crypto.randomUUID();
}

function ScheduleTemplateGrid({
  className,
  onPick,
}: {
  className?: string;
  onPick: (template: ScheduleTemplate) => void;
}) {
  return (
    <ul
      id={TEMPLATE_GRID_ID}
      aria-label="Schedule templates"
      className={`grid gap-3 sm:grid-cols-2 ${className ?? ''}`}
    >
      {SCHEDULE_TEMPLATES.map((template) => {
        const Icon = scheduleTemplateIcon(template.id);
        return (
          <li key={template.id}>
            <button
              type="button"
              onClick={() => onPick(template)}
              className="flex h-full w-full items-start gap-3 rounded-xl border border-border bg-background p-4 text-start transition-colors hover:border-foreground/30 hover:bg-muted/40"
            >
              <Icon
                data-testid="schedule-template-icon"
                className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span className="flex min-w-0 flex-col gap-1">
                <span className="text-sm font-medium text-foreground">{template.name}</span>
                <span className="text-xs text-muted-foreground">{template.description}</span>
                <span className="mt-1 text-caption text-muted-foreground">
                  {template.cadenceLabel}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function SchedulesPage({
  api = scheduleApi,
  now = () => new Date(),
  createIdempotencyKey = defaultIdempotencyKey,
  scope = null,
  projects = [],
  subscriptionTier,
  onOpenChat,
  focusScheduleId = null,
  sharedScheduleToken = null,
  draftPrompt = null,
  onDraftPromptSeeded,
  draftAgentId = null,
  onSharedScheduleAdded,
  agents = NO_AGENTS,
}: SchedulesPageProps) {
  const [schedules, setSchedules] = useState<ScheduleTask[]>([]);
  const [listStatus, setListStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [sweepIntervalMs, setSweepIntervalMs] = useState(SWEEP_INTERVAL_MS);
  const [listError, setListError] = useState<string | null>(null);
  const [hasMoreSchedules, setHasMoreSchedules] = useState(false);
  const [nextScheduleOffset, setNextScheduleOffset] = useState(0);
  const [loadingMoreSchedules, setLoadingMoreSchedules] = useState(false);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [editing, setEditing] = useState<ScheduleTask | null>(null);
  const [draft, setDraft] = useState<ScheduleDraft>(() => createInitialScheduleDraft());
  const initialDraftRef = useRef('');
  const [formErrors, setFormErrors] = useState<ScheduleFormErrors>({});
  const [submitError, setSubmitError] = useState<ScheduleSubmitError | null>(null);
  const [saving, setSaving] = useState(false);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);

  const [operations, setOperations] = useState<Record<string, ScheduleOperation>>({});
  const [rowErrors, setRowErrors] = useState<Record<string, string | null>>({});
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [historyById, setHistoryById] = useState<Record<string, ScheduleHistoryState>>({});
  const [deleteTarget, setDeleteTarget] = useState<ScheduleTask | null>(null);
  const [shareTarget, setShareTarget] = useState<ScheduleTask | null>(null);
  const [shareStatus, setShareStatus] = useState<'idle' | 'checking' | 'saving'>('idle');
  const shareRequestRef = useRef(0);
  const [share, setShare] = useState<ManagedCloudScheduleShare | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);
  const { confirm: confirmAction, dialog: confirmDialog } = useConfirmAction();
  const [actionMessage, setActionMessage] = useState('');
  const manualRunKeys = useRef<Record<string, string>>({});
  const deletedScheduleIds = useRef<Set<string>>(new Set());
  const [statusFilter, setStatusFilter] = useState<ScheduleStatusFilter>('all');
  const [projectFilter, setProjectFilter] = useState<'all' | string>('all');
  const [sortOrder, setSortOrder] = useState<ScheduleSortOrder>('next-run');
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const templateFocusPendingRef = useRef(false);
  const modelOptions = useMemo(
    () => getScheduleModelOptions(subscriptionTier, editing?.model),
    [subscriptionTier, editing?.model],
  );
  const canCreateSchedules = getPlanMaxScheduledTasks(subscriptionTier) !== 0;
  const [runningScheduleIds, setRunningScheduleIds] = useState<Set<string>>(new Set());

  const { openSettings } = useSettingsModal();
  const [resultTarget, setResultTarget] = useState<ScheduleTask | null>(null);
  const [resultRun, setResultRun] = useState<ScheduleRun | null>(null);
  const [resultStatus, setResultStatus] = useState<'idle' | 'loading' | 'success' | 'error'>(
    'idle',
  );
  const [resultError, setResultError] = useState<string | null>(null);

  const projectNameById = useMemo(
    () => new Map(projects.map((project) => [project.id, project.name])),
    [projects],
  );

  const draftDirty = dialogOpen && JSON.stringify(draft) !== initialDraftRef.current;

  const loadSchedules = useCallback(
    async (options: { append?: boolean; offset?: number; signal?: AbortSignal } = {}) => {
      const append = options.append ?? false;
      setListError(null);
      if (append) setLoadingMoreSchedules(true);
      else {
        setListStatus('loading');
      }
      const offset = append ? (options.offset ?? 0) : 0;
      try {
        const result = await api.listSchedules({
          limit: SCHEDULE_PAGE_SIZE,
          offset,
          projectId: scope?.projectId,
          signal: options.signal,
        });
        const listed = result.schedules.filter(
          (schedule) => !deletedScheduleIds.current.has(schedule.id),
        );
        setSchedules((current) => (append ? uniqueSchedules(current, listed) : listed));
        setHasMoreSchedules(result.hasMore);
        if (typeof result.sweepIntervalMs === 'number') setSweepIntervalMs(result.sweepIntervalMs);
        setNextScheduleOffset(result.pagination.offset + result.pagination.limit);
        setListStatus('success');
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        if (!append) {
          setListStatus('error');
          setListError(errorMessage(error, 'Schedules could not be loaded.'));
        } else {
          setListError(errorMessage(error, 'More schedules could not be loaded.'));
        }
      } finally {
        if (append) setLoadingMoreSchedules(false);
      }
    },
    [api, scope?.projectId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadSchedules({ signal: controller.signal });
    return () => controller.abort();
  }, [loadSchedules]);

  useEffect(() => {
    if (!draftDirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [draftDirty]);

  // Transient "running now" indicator for schedule rows (sched-gap-07). Only
  // schedules whose next execution is due, recently passed and still inside
  // RUNNING_DUE_WINDOW_MS, are checked, so an idle list with nothing due
  // issues no requests at all.
  useEffect(() => {
    const computeDueSchedules = () => {
      const now = Date.now();
      return schedules.filter((schedule) => {
        if (!schedule.isEnabled || schedule.status !== 'active' || !schedule.nextExecutionAt) {
          return false;
        }
        const dueAt = new Date(schedule.nextExecutionAt).getTime();
        return Number.isFinite(dueAt) && dueAt <= now && now - dueAt <= RUNNING_DUE_WINDOW_MS;
      });
    };

    let cancelled = false;
    const controller = new AbortController();

    const poll = async () => {
      if (document.visibilityState !== 'visible') return;
      const due = computeDueSchedules();
      if (due.length === 0) {
        setRunningScheduleIds((current) => (current.size === 0 ? current : new Set()));
        return;
      }
      const results = await Promise.allSettled(
        due.map((schedule) =>
          api.listRuns(schedule.id, { limit: 1, offset: 0, signal: controller.signal }),
        ),
      );
      if (cancelled) return;
      const next = new Set<string>();
      results.forEach((result, index) => {
        if (result.status === 'fulfilled' && result.value.runs[0]?.status === 'running') {
          next.add(due[index]!.id);
        }
      });
      setRunningScheduleIds(next);
    };

    void poll();
    const timer = setInterval(() => void poll(), RUNNING_POLL_INTERVAL_MS);
    const resume = () => void poll();
    document.addEventListener('visibilitychange', resume);
    return () => {
      cancelled = true;
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [schedules, api]);

  const setOperation = (scheduleId: string, operation: ScheduleOperation) => {
    setOperations((current) => ({ ...current, [scheduleId]: operation }));
  };
  const setRowError = (scheduleId: string, message: string | null) => {
    setRowErrors((current) => ({ ...current, [scheduleId]: message }));
  };
  const replaceSchedule = (next: ScheduleTask) => {
    setSchedules((current) =>
      current.map((schedule) => (schedule.id === next.id ? next : schedule)),
    );
  };

  /** True while the form holds the shared schedule the address names. */
  const fromShareRef = useRef(false);

  const openCreateFromTemplate = (template: ScheduleTemplate) => {
    fromShareRef.current = false;
    // Templates seed the draft and nothing else: no schedule exists until the
    // user submits the dialog, so a mis-tapped card costs a dismissal.
    const nextDraft = {
      ...createInitialScheduleDraft(),
      ...template.draft,
      projectId: scope?.projectId ?? null,
    };
    setEditing(null);
    setDraft(nextDraft);
    initialDraftRef.current = JSON.stringify(nextDraft);
    setFormErrors({});
    setSubmitError(null);
    setDialogOpen(true);
  };

  const openCreate = () => {
    fromShareRef.current = false;
    const nextDraft = { ...createInitialScheduleDraft(), projectId: scope?.projectId ?? null };
    setEditing(null);
    setDraft(nextDraft);
    initialDraftRef.current = JSON.stringify(nextDraft);
    setFormErrors({});
    setSubmitError(null);
    setDialogOpen(true);
  };

  const openEdit = (schedule: ScheduleTask) => {
    fromShareRef.current = false;
    const nextDraft = scheduleToDraft(schedule);
    setEditing(schedule);
    setDraft(nextDraft);
    initialDraftRef.current = JSON.stringify(nextDraft);
    setFormErrors({});
    setSubmitError(null);
    setDialogOpen(true);
  };

  const closeEditor = (force = false) => {
    if (saving) return;
    if (!force && draftDirty) {
      setDiscardConfirmOpen(true);
      return;
    }
    setDialogOpen(false);
    setEditing(null);
    setFormErrors({});
    setSubmitError(null);
  };

  const confirmDiscard = () => {
    setDiscardConfirmOpen(false);
    closeEditor(true);
  };

  const saveSchedule = async () => {
    const validation = validateAndBuildScheduleRequest(draft, now(), {
      existingIntervalMs: editing?.intervalMs,
      sweepIntervalMs,
    });
    if (!validation.ok) {
      setFormErrors(validation.errors);
      setSubmitError(null);
      return;
    }
    setFormErrors({});
    setSubmitError(null);
    setSaving(true);
    try {
      const saved = editing
        ? await api.updateSchedule(editing.id, validation.payload)
        : await api.createSchedule(validation.payload);
      setSchedules((current) =>
        editing
          ? current.map((schedule) => (schedule.id === saved.id ? saved : schedule))
          : [saved, ...current],
      );
      setActionMessage(editing ? 'Schedule updated.' : 'Schedule created.');
      if (fromShareRef.current) {
        fromShareRef.current = false;
        onSharedScheduleAdded?.();
      }
      initialDraftRef.current = JSON.stringify(draft);
      setDialogOpen(false);
      setEditing(null);
    } catch (error) {
      setSubmitError({
        text: errorMessage(error, 'Schedule could not be saved.'),
        rejectedInput:
          error instanceof ScheduleApiError && error.code === ErrorCode.VALIDATION_ERROR,
      });
    } finally {
      setSaving(false);
    }
  };

  const toggleEnabled = async (schedule: ScheduleTask) => {
    setOperation(schedule.id, 'toggle');
    setRowError(schedule.id, null);
    try {
      const updated = await api.setScheduleEnabled(schedule.id, !schedule.isEnabled);
      replaceSchedule(updated);
      setActionMessage(updated.isEnabled ? 'Schedule resumed.' : 'Schedule paused.');
    } catch (error) {
      setRowError(schedule.id, errorMessage(error, 'Schedule status could not be changed.'));
    } finally {
      setOperation(schedule.id, null);
    }
  };

  const loadHistory = async (schedule: ScheduleTask, append = false) => {
    const current = historyById[schedule.id] ?? EMPTY_HISTORY;
    setHistoryById((all) => ({
      ...all,
      [schedule.id]: {
        ...current,
        status: append ? current.status : 'loading',
        loadingMore: append,
        error: null,
      },
    }));
    try {
      const result = await api.listRuns(schedule.id, {
        limit: RUN_PAGE_SIZE,
        offset: append ? current.nextOffset : 0,
      });
      setHistoryById((all) => ({
        ...all,
        [schedule.id]: {
          status: 'success',
          runs: append ? uniqueRuns(current.runs, result.runs) : result.runs,
          error: null,
          hasMore: result.hasMore,
          nextOffset: result.pagination.offset + result.pagination.limit,
          loadingMore: false,
        },
      }));
    } catch (error) {
      setHistoryById((all) => ({
        ...all,
        [schedule.id]: {
          ...current,
          status: append ? current.status : 'error',
          error: errorMessage(error, 'Run history could not be loaded.'),
          loadingMore: false,
        },
      }));
    }
  };

  const toggleHistory = (schedule: ScheduleTask) => {
    if (expandedHistoryId === schedule.id) {
      setExpandedHistoryId(null);
      return;
    }
    setExpandedHistoryId(schedule.id);
    const current = historyById[schedule.id];
    if (!current || current.status === 'idle') void loadHistory(schedule);
  };

  const focusedScheduleRef = useRef<string | null>(null);
  const focusScheduleListed = schedules.some((schedule) => schedule.id === focusScheduleId);
  useEffect(() => {
    focusedScheduleRef.current = null;
    if (!focusScheduleId) return;
    setStatusFilter('all');
    setProjectFilter('all');
    setSearchQuery('');
  }, [focusScheduleId]);

  useEffect(() => {
    if (!focusScheduleId || listStatus !== 'success' || focusScheduleListed || scope) return;
    if (deletedScheduleIds.current.has(focusScheduleId)) return;
    const controller = new AbortController();
    void api
      .getSchedule(focusScheduleId, controller.signal)
      .then((schedule) => {
        if (controller.signal.aborted || deletedScheduleIds.current.has(schedule.id)) return;
        setSchedules((current) => uniqueSchedules(current, [schedule]));
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          toast.error(errorMessage(error, 'That schedule could not be opened.'));
        }
      });
    return () => controller.abort();
  }, [api, focusScheduleId, focusScheduleListed, listStatus, scope]);

  useEffect(() => {
    if (!focusScheduleId || listStatus !== 'success') return;
    if (focusedScheduleRef.current === focusScheduleId) return;
    const target = schedules.find((schedule) => schedule.id === focusScheduleId);
    const card = document.getElementById(scheduleCardElementId(focusScheduleId));
    if (!target || !card) return;
    focusedScheduleRef.current = focusScheduleId;
    setExpandedHistoryId(target.id);
    void loadHistory(target);
    card.scrollIntoView({ block: 'start', behavior: 'auto' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loadHistory is rebuilt every render; the ref makes this run once per focused id
  }, [focusScheduleId, listStatus, schedules, statusFilter, projectFilter, searchQuery]);

  const runNow = async (schedule: ScheduleTask) => {
    setOperation(schedule.id, 'run');
    setRowError(schedule.id, null);
    const key = manualRunKeys.current[schedule.id] ?? createIdempotencyKey();
    manualRunKeys.current[schedule.id] = key;
    try {
      const result = await api.runNow(schedule.id, key);
      delete manualRunKeys.current[schedule.id];
      if (result.run.conversationId) announceInFlightTurnSettled(result.run.conversationId);
      setHistoryById((all) => {
        const current = all[schedule.id] ?? EMPTY_HISTORY;
        return {
          ...all,
          [schedule.id]: {
            ...current,
            status: 'success',
            runs: uniqueRuns(current.runs, [result.run]),
          },
        };
      });
      try {
        replaceSchedule(await api.getSchedule(schedule.id));
      } catch {
        setRowError(
          schedule.id,
          'The run finished, but the schedule summary could not be refreshed.',
        );
      }
      setActionMessage(
        result.replay
          ? SCHEDULE_RUN_REPLAYED_NOTICE
          : result.run.status === 'success'
            ? 'Schedule finished successfully.'
            : `Schedule finished with status ${result.run.status}.`,
      );
    } catch (error) {
      setRowError(schedule.id, errorMessage(error, 'Schedule could not be run.'));
    } finally {
      setOperation(schedule.id, null);
    }
  };

  const resolveApproval = async (
    schedule: ScheduleTask,
    run: ScheduleRun,
    decision: ScheduleApprovalDecision,
  ) => {
    const answer = scheduleApprovalPayload(run, decision);
    if (!answer) return;
    setOperation(schedule.id, 'approval');
    setRowError(schedule.id, null);
    try {
      const resolved = await api.resolveRunApproval(schedule.id, run.id, answer);
      setHistoryById((all) => {
        const current = all[schedule.id] ?? EMPTY_HISTORY;
        return {
          ...all,
          [schedule.id]: {
            ...current,
            status: 'success',
            runs: uniqueRuns(current.runs, [resolved]),
          },
        };
      });
      try {
        replaceSchedule(await api.getSchedule(schedule.id));
      } catch {
        setRowError(
          schedule.id,
          'The run continued, but the schedule summary could not be refreshed.',
        );
      }
      const outcome =
        resolved.status === 'awaiting_approval'
          ? 'The run is waiting for approval on another step.'
          : resolved.status === 'success'
            ? 'The run finished.'
            : `The run ended with status ${resolved.status}.`;
      setActionMessage(`${decision === 'approved' ? 'Approved' : 'Denied'}. ${outcome}`);
    } catch (error) {
      setRowError(schedule.id, errorMessage(error, 'The approval could not be sent.'));
      void loadHistory(schedule);
    } finally {
      setOperation(schedule.id, null);
    }
  };

  const deleteSchedule = async () => {
    const target = deleteTarget;
    if (!target) return;
    setOperation(target.id, 'delete');
    setRowError(target.id, null);
    try {
      try {
        await api.deleteSchedule(target.id);
      } catch (error) {
        if (!(error instanceof ScheduleApiError && error.status === 404)) throw error;
      }
      deletedScheduleIds.current.add(target.id);
      setSchedules((current) => current.filter((schedule) => schedule.id !== target.id));
      setHistoryById((current) => {
        const next = { ...current };
        delete next[target.id];
        return next;
      });
      if (expandedHistoryId === target.id) setExpandedHistoryId(null);
      setDeleteTarget(null);
      setActionMessage('Schedule deleted.');
    } catch (error) {
      setRowError(target.id, errorMessage(error, 'Schedule could not be deleted.'));
      setDeleteTarget(null);
    } finally {
      setOperation(target.id, null);
    }
  };

  const shareSchedule = async (schedule: ScheduleTask) => {
    const request = ++shareRequestRef.current;
    setShareTarget(schedule);
    setShare(null);
    setShareError(null);
    setShareStatus('checking');
    try {
      const existing = await api.getScheduleShare(schedule.id);
      if (request !== shareRequestRef.current) return;
      setShare(existing);
    } catch (error) {
      if (request !== shareRequestRef.current) return;
      setShareError(errorMessage(error, 'Could not check whether this schedule is shared.'));
    }
    setShareStatus('idle');
  };

  const shareUrl = share
    ? `${window.location.origin}${managedCloudScheduleShareUrlPath(share.token)}`
    : null;

  const createShareLink = async (schedule: ScheduleTask) => {
    const request = ++shareRequestRef.current;
    const updating = share !== null;
    setShareStatus('saving');
    setShareError(null);
    try {
      const saved = await api.shareSchedule(schedule.id);
      if (request !== shareRequestRef.current) return;
      setShare(saved);
      if (updating) toast.success('Link updated');
    } catch (error) {
      if (request !== shareRequestRef.current) return;
      setShareError(
        errorMessage(
          error,
          updating
            ? 'The share link could not be updated.'
            : 'The share link could not be created.',
        ),
      );
    }
    setShareStatus('idle');
  };

  const copyShareLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success('Link copied');
    } catch (error) {
      toast.error(toUserMessage(error, 'Could not copy the link'));
    }
  };

  const stopSharing = (schedule: ScheduleTask) => {
    confirmAction({
      title: 'Stop sharing this schedule?',
      description:
        'The link stops working for everyone who has it. Copies people already made stay theirs. Sharing again creates a new link.',
      confirmLabel: 'Stop sharing',
      onConfirm: async () => {
        try {
          await api.unshareSchedule(schedule.id);
          setShare(null);
          setShareError(null);
          toast.success('Sharing stopped');
        } catch (error) {
          toast.error(errorMessage(error, 'Sharing could not be stopped.'));
        }
      },
    });
  };

  const sharedTokenRef = useRef<string | null>(null);
  useEffect(() => {
    if (!sharedScheduleToken || !canCreateSchedules || listStatus !== 'success') return;
    if (sharedTokenRef.current === sharedScheduleToken) return;
    sharedTokenRef.current = sharedScheduleToken;
    void api
      .getSharedSchedule(sharedScheduleToken)
      .then((shared) => {
        const nextDraft = {
          ...scheduleShareToDraft(shared.snapshot),
          projectId: scope?.projectId ?? null,
        };
        setEditing(null);
        setDraft(nextDraft);
        initialDraftRef.current = JSON.stringify(nextDraft);
        fromShareRef.current = true;
        setFormErrors({});
        setSubmitError(null);
        setDialogOpen(true);
      })
      .catch((error: unknown) => {
        toast.error(errorMessage(error, 'That shared schedule is no longer available.'));
      });
  }, [api, canCreateSchedules, listStatus, scope?.projectId, sharedScheduleToken]);

  const draftPromptRef = useRef<string | null>(null);
  useEffect(() => {
    const prompt = draftPrompt?.trim() ?? '';
    const seedAgent = draftAgentId ? agents.find((agent) => agent.id === draftAgentId) : undefined;
    if ((!prompt && !seedAgent) || !canCreateSchedules || listStatus !== 'success') return;
    const seedKey = `${seedAgent?.id ?? ''}:${prompt}`;
    if (draftPromptRef.current === seedKey) return;
    draftPromptRef.current = seedKey;
    const nextDraft = {
      ...createInitialScheduleDraft(),
      name: prompt ? deriveScheduleName(prompt) : (seedAgent?.name ?? ''),
      prompt,
      projectId: scope?.projectId ?? null,
      agentId: seedAgent?.id ?? null,
    };
    setEditing(null);
    setDraft(nextDraft);
    initialDraftRef.current = JSON.stringify(nextDraft);
    setFormErrors({});
    setSubmitError(null);
    setDialogOpen(true);
    if (prompt) onDraftPromptSeeded?.();
  }, [
    agents,
    canCreateSchedules,
    draftAgentId,
    draftPrompt,
    listStatus,
    onDraftPromptSeeded,
    scope?.projectId,
  ]);

  const openNotificationSettings = (schedule: ScheduleTask) => {
    openEdit(schedule);
  };

  const openResultPanel = useCallback(
    async (schedule: ScheduleTask) => {
      setResultTarget(schedule);
      setResultRun(null);
      setResultError(null);
      setResultStatus('loading');
      try {
        const result = await api.listRuns(schedule.id, { limit: 1, offset: 0 });
        setResultRun(result.runs[0] ?? null);
        setResultStatus('success');
      } catch (error) {
        setResultStatus('error');
        setResultError(errorMessage(error, 'The latest result could not be loaded.'));
      }
    },
    [api],
  );

  const sortedSchedules = useMemo(
    () =>
      [...schedules].sort(
        sortOrder === 'recently-created' ? compareByRecentlyCreated : compareByNextRun,
      ),
    [schedules, sortOrder],
  );

  const statusCounts = useMemo(() => {
    const counts: Record<ScheduleStatusFilter, number> = {
      all: sortedSchedules.length,
      active: 0,
      paused: 0,
      completed: 0,
      failed: 0,
      expired: 0,
    };
    for (const schedule of sortedSchedules) counts[schedule.status] += 1;
    return counts;
  }, [sortedSchedules]);

  const projectFilters = useMemo(() => {
    if (scope) return [];
    const seen = new Set<string>();
    const filters: Array<{ id: string; label: string }> = [];
    for (const schedule of sortedSchedules) {
      const projectId = schedule.projectId;
      if (!projectId || seen.has(projectId)) continue;
      seen.add(projectId);
      filters.push({ id: projectId, label: projectNameById.get(projectId) ?? 'Unknown project' });
    }
    return filters;
  }, [sortedSchedules, scope, projectNameById]);

  const normalizedSearch = searchQuery.trim().toLocaleLowerCase();

  const filteredSchedules = useMemo(
    () =>
      sortedSchedules
        .filter((schedule) => statusFilter === 'all' || schedule.status === statusFilter)
        .filter((schedule) => projectFilter === 'all' || schedule.projectId === projectFilter)
        .filter((schedule) => matchesScheduleSearch(schedule, normalizedSearch)),
    [sortedSchedules, statusFilter, projectFilter, normalizedSearch],
  );

  const autofocusSearch = !scope && !focusScheduleId;
  useEffect(() => {
    if (!autofocusSearch) return;
    if (typeof window.matchMedia !== 'function') return;
    if (!window.matchMedia(FINE_POINTER_QUERY).matches) return;
    searchInputRef.current?.focus({ preventScroll: true });
  }, [autofocusSearch]);

  const focusFirstTemplate = () => {
    document.getElementById(TEMPLATE_GRID_ID)?.querySelector<HTMLButtonElement>('button')?.focus();
  };

  const startFromTemplate = () => {
    templateFocusPendingRef.current = true;
    if (sortedSchedules.length > 0) setGalleryOpen(true);
  };

  const sortLabel = SORT_OPTIONS.find((option) => option.id === sortOrder)?.label ?? 'Next run';

  const statusFilterLabel =
    STATUS_FILTERS.find((filter) => filter.id === statusFilter)?.label ?? 'All';
  const projectFilterLabel =
    projectFilter === 'all'
      ? 'All'
      : (projectFilters.find((filter) => filter.id === projectFilter)?.label ?? 'All');

  return (
    <section>
      <div className={scope ? 'flex w-full flex-col gap-6' : 'flex w-full flex-col gap-8'}>
        <header
          className={
            scope
              ? 'flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'
              : 'flex flex-col gap-5 border-b border-border/70 pb-7 sm:flex-row sm:items-end sm:justify-between'
          }
        >
          {scope ? (
            <div className="space-y-1">
              <h2 className="text-lg font-medium text-foreground">Scheduled</h2>
              <p className="text-sm text-muted-foreground">
                Recurring tasks that run with {scope.projectName}&rsquo;s instructions and files in
                scope.
              </p>
            </div>
          ) : (
            <div className="max-w-3xl space-y-1">
              <h1 className="text-[28px] font-medium max-md:leading-[1.2]">Scheduled</h1>
              <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                Run a task once at a future time or on a recurring schedule.
              </p>
            </div>
          )}
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {listStatus === 'success' ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    aria-label={`Sort by ${sortLabel}`}
                    className="gap-1.5 whitespace-nowrap rounded-full pointer-coarse:min-h-11"
                  >
                    <span className="text-muted-foreground">Sort by</span>
                    <span className="text-foreground">{sortLabel}</span>
                    <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-44">
                  <DropdownMenuRadioGroup
                    value={sortOrder}
                    onValueChange={(value) => {
                      const next = SORT_OPTIONS.find((option) => option.id === value);
                      if (next) setSortOrder(next.id);
                    }}
                  >
                    {SORT_OPTIONS.map((option) => (
                      <DropdownMenuRadioItem key={option.id} value={option.id}>
                        {option.label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
            {canCreateSchedules ? (
              <div
                role="group"
                aria-label="Create a task"
                className="inline-flex overflow-hidden rounded-full"
              >
                <Button
                  type="button"
                  className="rounded-none ps-5 pointer-coarse:min-h-11 focus-visible:ring-inset focus-visible:ring-offset-0"
                  onClick={openCreate}
                >
                  {scope ? 'New task in this project' : 'New task'}
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      aria-label="More ways to create a task"
                      className="rounded-none pointer-coarse:min-h-11 border-s border-primary-foreground/20 pe-4 ps-3 focus-visible:ring-inset focus-visible:ring-offset-0"
                    >
                      <ChevronDown className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    className="min-w-52"
                    onCloseAutoFocus={(event) => {
                      if (!templateFocusPendingRef.current) return;
                      templateFocusPendingRef.current = false;
                      event.preventDefault();
                      focusFirstTemplate();
                    }}
                  >
                    <DropdownMenuItem onSelect={openCreate}>
                      <Plus className="me-2 h-4 w-4" aria-hidden="true" />
                      Create from scratch
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={listStatus !== 'success'}
                      onSelect={startFromTemplate}
                    >
                      <LayoutTemplate className="me-2 h-4 w-4" aria-hidden="true" />
                      Start from a template
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            ) : (
              <Button type="button" variant="outline" onClick={() => openSettings('billing')}>
                Upgrade plan
              </Button>
            )}
          </div>
        </header>

        {listStatus !== 'error' && (
          <SearchInput
            ref={searchInputRef}
            aria-label="Search scheduled tasks"
            placeholder="Search scheduled tasks..."
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            containerClassName="w-full"
            className="h-11 rounded-xl bg-[var(--chat-input-bg)] placeholder:text-[var(--chat-text-placeholder)]"
          />
        )}

        {!canCreateSchedules && (
          <p className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
            {sharedScheduleToken ? 'The shared schedule was not added. ' : null}
            {SCHEDULES_PLAN_NOTICE}
          </p>
        )}

        <div
          role="status"
          aria-label="Schedule action result"
          aria-live="polite"
          className={actionMessage ? 'text-sm text-success-text' : 'sr-only'}
        >
          {actionMessage || 'No schedule action completed.'}
        </div>

        {listStatus === 'loading' && (
          <section role="status" aria-label="Loading schedules" className="space-y-4">
            {[0, 1, 2].map((item) => (
              <Skeleton key={item} className="h-52 w-full rounded-2xl" />
            ))}
            <span className="sr-only">Loading schedules…</span>
          </section>
        )}

        {listStatus === 'error' && (
          <section className="rounded-2xl border border-destructive/30 bg-destructive/10 p-6 text-center">
            <p role="alert" className="text-sm text-danger">
              {listError ?? 'Schedules could not be loaded.'}
              {/check your connection/i.test(listError ?? '')
                ? null
                : ' Check your connection, then retry.'}
            </p>
            <Button
              type="button"
              variant="outline"
              className="mt-4"
              onClick={() => void loadSchedules()}
            >
              <RotateCcw className="me-2 h-4 w-4" aria-hidden="true" />
              Retry Loading Schedules
            </Button>
          </section>
        )}

        {listStatus === 'success' && sortedSchedules.length === 0 && (
          <section className="rounded-2xl border border-dashed border-border bg-muted/20 px-6 py-16 text-center max-md:px-4 max-md:py-10">
            <CalendarClock className="mx-auto h-9 w-9 text-muted-foreground" aria-hidden="true" />
            <h2 className="mt-4 text-xl font-semibold">
              {scope ? 'No scheduled tasks in this project yet' : 'No schedules yet'}
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-sm text-muted-foreground">
              {canCreateSchedules
                ? 'Create a self-contained Cloud task and choose exactly when it can run.'
                : 'Upgrade to automate unattended work from this account.'}
            </p>
            {canCreateSchedules && (
              <Button type="button" className="mt-5" onClick={openCreate}>
                {scope ? 'Create your first scheduled task' : 'Create your first schedule'}
              </Button>
            )}

            {/*
              Starting from a blank prompt is the reason most people never make
              a second schedule. Each card opens the SAME create dialog with the
              draft pre-filled, so it is a starting point the user still reviews
              and edits, never a schedule created behind their back.
            */}
            {canCreateSchedules && (
              <div className="mt-10 text-start">
                <h3 className="text-center text-xs font-semibold text-muted-foreground max-md:text-sm max-md:font-medium max-md:normal-case max-md:tracking-normal">
                  Or start from one of these
                </h3>
                <ScheduleTemplateGrid
                  className="mx-auto mt-4 max-w-3xl"
                  onPick={openCreateFromTemplate}
                />
              </div>
            )}
          </section>
        )}

        {galleryOpen &&
          canCreateSchedules &&
          listStatus === 'success' &&
          sortedSchedules.length > 0 && (
            <section
              id="schedule-template-gallery"
              aria-labelledby="schedule-template-gallery-heading"
              className="rounded-2xl border border-border bg-muted/20 p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <h2
                  id="schedule-template-gallery-heading"
                  className="text-sm font-medium text-foreground"
                >
                  Start from a template
                </h2>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Close templates"
                  className="-mt-2 -me-2 h-9 w-9"
                  onClick={() => setGalleryOpen(false)}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Opens a filled-in form to review before saving.
              </p>
              <ScheduleTemplateGrid
                className="mt-4"
                onPick={(template) => {
                  setGalleryOpen(false);
                  openCreateFromTemplate(template);
                }}
              />
            </section>
          )}

        {listStatus === 'success' && sortedSchedules.length > 0 ? (
          <RecentScheduleResults
            api={api}
            schedules={sortedSchedules}
            fallbackTimezone={Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'}
            onResolveApproval={(schedule, run, decision) =>
              void resolveApproval(schedule, run, decision)
            }
          />
        ) : null}

        {listStatus === 'success' && sortedSchedules.length > 0 && (
          <div
            role="group"
            aria-label="Filter schedules by status"
            className="flex flex-wrap items-center gap-2"
          >
            {STATUS_FILTERS.map((filter) => {
              const count = statusCounts[filter.id];
              if (filter.id !== 'all' && count === 0) return null;
              const selected = statusFilter === filter.id;
              return (
                <button
                  key={filter.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setStatusFilter(filter.id)}
                  className={`whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition-colors pointer-coarse:min-h-9 ${
                    selected
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border text-muted-foreground hover:bg-accent'
                  }`}
                >
                  {filter.label} <span className="tabular-nums opacity-70">{count}</span>
                </button>
              );
            })}
          </div>
        )}

        {listStatus === 'success' && projectFilters.length > 0 && (
          <div
            role="group"
            aria-label="Filter schedules by project"
            className="flex flex-wrap items-center gap-2"
          >
            <button
              type="button"
              aria-pressed={projectFilter === 'all'}
              onClick={() => setProjectFilter('all')}
              className={`whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition-colors pointer-coarse:min-h-9 ${
                projectFilter === 'all'
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-border text-muted-foreground hover:bg-accent'
              }`}
            >
              All Projects
            </button>
            {projectFilters.map((filter) => (
              <button
                key={filter.id}
                type="button"
                aria-pressed={projectFilter === filter.id}
                onClick={() => setProjectFilter(filter.id)}
                className={`whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition-colors pointer-coarse:min-h-9 ${
                  projectFilter === filter.id
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-border text-muted-foreground hover:bg-accent'
                }`}
              >
                {filter.label}
              </button>
            ))}
          </div>
        )}

        {listStatus === 'success' && sortedSchedules.length > 0 && (
          <section aria-label="Your schedules" className="space-y-4">
            {listError && (
              <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-danger">
                {listError} Retry loading more schedules.
              </p>
            )}
            {filteredSchedules.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-muted/20 px-6 py-10 text-center">
                <p className="text-sm text-muted-foreground">
                  No {statusFilter === 'all' ? '' : `${statusFilterLabel.toLowerCase()} `}
                  schedules{projectFilter === 'all' ? '' : ` in ${projectFilterLabel}`}
                  {normalizedSearch ? ` matching "${searchQuery.trim()}"` : ''}.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-4"
                  onClick={() => {
                    setStatusFilter('all');
                    setProjectFilter('all');
                    setSearchQuery('');
                  }}
                >
                  Show All Schedules
                </Button>
              </div>
            ) : (
              filteredSchedules.map((schedule) => (
                <ScheduleCard
                  key={schedule.id}
                  projectName={
                    scope || !schedule.projectId
                      ? null
                      : (projectNameById.get(schedule.projectId) ?? null)
                  }
                  schedule={schedule}
                  readOnly={!canCreateSchedules}
                  operation={operations[schedule.id] ?? null}
                  error={rowErrors[schedule.id] ?? null}
                  isRunningNow={
                    operations[schedule.id] === 'run' || runningScheduleIds.has(schedule.id)
                  }
                  historyExpanded={expandedHistoryId === schedule.id}
                  history={historyById[schedule.id] ?? EMPTY_HISTORY}
                  onToggleEnabled={(selected) => void toggleEnabled(selected)}
                  onRunNow={(selected) => void runNow(selected)}
                  onEdit={openEdit}
                  onShare={(selected) => void shareSchedule(selected)}
                  onOpenNotificationSettings={openNotificationSettings}
                  onViewResult={(selected) => void openResultPanel(selected)}
                  onDelete={setDeleteTarget}
                  onToggleHistory={toggleHistory}
                  onRetryHistory={(selected) => void loadHistory(selected)}
                  onLoadMoreHistory={(selected) => void loadHistory(selected, true)}
                  onResolveApproval={(selected, run, decision) =>
                    void resolveApproval(selected, run, decision)
                  }
                />
              ))
            )}
            {hasMoreSchedules && filteredSchedules.length > 0 && (
              <div className="flex justify-center pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void loadSchedules({ append: true, offset: nextScheduleOffset })}
                  disabled={loadingMoreSchedules}
                  aria-busy={loadingMoreSchedules}
                >
                  {loadingMoreSchedules && (
                    <Spinner size="sm" className="me-2" aria-hidden="true" />
                  )}
                  {loadingMoreSchedules
                    ? 'Loading More…'
                    : listError
                      ? 'Retry loading more schedules'
                      : 'Load more schedules'}
                </Button>
              </div>
            )}
          </section>
        )}
      </div>

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          if (!open) closeEditor();
        }}
      >
        <DialogContent
          className="flex h-[min(92dvh,54rem)] max-h-[calc(100dvh-1rem)] flex-col sm:max-w-2xl"
          closeLabel="Close schedule editor"
        >
          <DialogHeader className="shrink-0">
            <DialogTitle>{editing ? 'Edit schedule' : 'Create schedule'}</DialogTitle>
            <DialogDescription>{SCHEDULE_RELIABILITY_NOTE}</DialogDescription>
          </DialogHeader>
          <ScheduleForm
            draft={draft}
            errors={formErrors}
            submitError={submitError}
            saving={saving}
            isEdit={Boolean(editing)}
            creditsUsed={editing?.creditsUsed ?? null}
            sweepIntervalMs={sweepIntervalMs}
            modelOptions={modelOptions}
            agentOptions={agents}
            onChange={(patch) => {
              setDraft((current) => ({ ...current, ...patch }));
              setFormErrors((current) => {
                const next = { ...current };
                for (const field of Object.keys(patch) as (keyof ScheduleDraft)[])
                  delete next[field];
                return next;
              });
              setSubmitError(null);
            }}
            onSubmit={() => void saveSchedule()}
            onCancel={() => closeEditor()}
          />
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && deleteTarget && operations[deleteTarget.id] !== 'delete')
            setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete schedule?</AlertDialogTitle>
            <AlertDialogDescription>
              Delete “{deleteTarget?.name}”, its run history and event triggers. This action cannot
              be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={Boolean(deleteTarget && operations[deleteTarget.id] === 'delete')}
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={Boolean(deleteTarget && operations[deleteTarget.id] === 'delete')}
              onClick={(event) => {
                event.preventDefault();
                void deleteSchedule();
              }}
            >
              {deleteTarget && operations[deleteTarget.id] === 'delete'
                ? 'Deleting…'
                : 'Delete schedule'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={discardConfirmOpen} onOpenChange={setDiscardConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard Unsaved Changes?</AlertDialogTitle>
            <AlertDialogDescription>
              Your schedule edits have not been saved. Closing the editor now discards them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(event) => {
                event.preventDefault();
                confirmDiscard();
              }}
            >
              Discard Changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Sheet
        open={resultTarget !== null}
        onOpenChange={(open) => {
          if (!open) setResultTarget(null);
        }}
      >
        <SheetContent side="right" className="flex w-full flex-col gap-4 sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{resultTarget?.name}</SheetTitle>
            <SheetDescription>Latest result</SheetDescription>
          </SheetHeader>

          {resultStatus === 'loading' && (
            <div role="status" className="space-y-3">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-24 w-full" />
            </div>
          )}

          {resultStatus === 'error' && (
            <div>
              <p role="alert" className="text-sm text-danger">
                {resultError}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => resultTarget && void openResultPanel(resultTarget)}
              >
                <RotateCcw className="me-2 h-4 w-4" aria-hidden="true" />
                Retry
              </Button>
            </div>
          )}

          {resultStatus === 'success' &&
            (resultRun ? (
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
                <p className="text-xs text-muted-foreground">
                  {formatDateTime(resultRun.startedAt, resultTarget?.timezone)} · {resultRun.status}
                </p>
                <p className="whitespace-pre-wrap text-sm text-foreground">
                  {scheduleResultText(resultRun) ?? resultRun.error ?? 'No output was recorded.'}
                </p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">This schedule has not run yet.</p>
            ))}

          {resultStatus === 'success' && resultRun?.conversationId ? (
            <Button
              type="button"
              className="mt-auto"
              onClick={() => resultRun.conversationId && onOpenChat(resultRun.conversationId)}
            >
              <MessageSquare className="me-2 h-4 w-4" aria-hidden="true" />
              Open chat
            </Button>
          ) : null}
        </SheetContent>
      </Sheet>

      <Dialog
        open={Boolean(shareTarget)}
        onOpenChange={(open) => {
          if (!open) setShareTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Share “{shareTarget?.name}”</DialogTitle>
            <DialogDescription>
              Anyone with the link can see this schedule&apos;s name, instructions and timing as
              they are now, and add a copy to their own schedules. Run history, results and
              connectors stay private, and later edits stay private until you share again.
            </DialogDescription>
          </DialogHeader>
          {shareUrl ? (
            <div className="flex items-center gap-2">
              <input
                readOnly
                value={shareUrl}
                aria-label="Share link"
                onFocus={(event) => event.currentTarget.select()}
                className="min-w-0 flex-1 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-foreground"
              />
              <Button type="button" onClick={() => void copyShareLink()}>
                <Copy className="me-2 h-4 w-4" aria-hidden="true" />
                Copy link
              </Button>
            </div>
          ) : null}
          {shareError ? (
            <p role="alert" className="text-sm text-danger">
              {shareError}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {shareStatus === 'checking' ? (
              <Spinner size="sm" aria-label="Checking the link" />
            ) : shareTarget && share ? (
              <>
                <Button type="button" variant="outline" onClick={() => stopSharing(shareTarget)}>
                  Stop sharing
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={shareStatus === 'saving'}
                  onClick={() => void createShareLink(shareTarget)}
                >
                  {shareStatus === 'saving' ? (
                    <Spinner size="sm" className="me-2" aria-label="Updating the link" />
                  ) : null}
                  Update link
                </Button>
              </>
            ) : shareTarget ? (
              <Button
                type="button"
                disabled={shareStatus === 'saving'}
                onClick={() => void createShareLink(shareTarget)}
              >
                {shareStatus === 'saving' ? (
                  <Spinner size="sm" className="me-2" aria-label="Creating the link" />
                ) : null}
                Create link
              </Button>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </section>
  );
}

export default SchedulesPage;
