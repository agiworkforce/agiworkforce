import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ListChecks,
  MessageSquare,
  Pause,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  TOOL_APPROVAL_GUIDANCE_MAX_LENGTH,
  type CloudAgentRun,
  type CloudAgentRunSnapshotPage,
  type CloudAgentRunSteer,
  type ManagedCloudAgentRunClient,
} from '@agiworkforce/cloud-contracts';
import { pollWhileWatched } from '@agiworkforce/client-runtime';
import { TOOL_APPROVAL_ACTION_LABELS } from '@agiworkforce/types';
import { AgiMark, ApprovalCard, Button, SegmentedControl, Spinner } from '@agiworkforce/ui';
import { cn } from '../../lib/utils';
import { toUserMessageWithStatus } from '../../lib/network-error';
import { getManagedModelPresentationLabel } from '../../lib/modelInfo';
import { TaskDetailPanel } from './TaskDetailPanel';
import { TasksBoard, type TasksBoardAgent } from './TasksBoard';
import {
  TASK_TONE_BADGE_CLASS,
  type AgentTaskState,
  type AgiWorkRerunGoal,
  formatTaskCost,
  isArchivableState,
  isCancellableState,
  isLiveTaskState,
  isPausableState,
  runWorkState,
  taskStateLabel,
  taskStateTone,
  workModeLabel,
} from './task-display';
import { formatRelativeTime } from '@agiworkforce/utils/format';

type TaskFilter = 'active' | 'needs_you' | 'all' | 'archived';

const ALL_STATES: AgentTaskState[] = [
  'queued',
  'running',
  'awaiting_input',
  'ready_for_review',
  'paused',
  'completed',
  'failed',
  'cancelled',
  'archived',
];

const PAGE_SIZE = 25;

const ARCHIVED_STATES: AgentTaskState[] = ['archived'];

const NEEDS_INPUT_STATES: readonly AgentTaskState[] = [
  'awaiting_input',
  'awaiting_approval',
  'paused',
];

function needsInput(run: CloudAgentRun): boolean {
  return NEEDS_INPUT_STATES.includes(runWorkState(run));
}

const FILTERS: ReadonlyArray<{ value: TaskFilter; label: string }> = [
  { value: 'active', label: 'Active' },
  { value: 'needs_you', label: 'Needs you' },
  { value: 'all', label: 'All' },
  { value: 'archived', label: 'Archived' },
];

type TaskLayout = 'list' | 'board';

const LAYOUTS: ReadonlyArray<{ value: TaskLayout; label: string }> = [
  { value: 'list', label: 'List' },
  { value: 'board', label: 'Board' },
];

const TASK_LAYOUT_STORAGE_KEY = 'agi-tasks-layout';

function loadTaskLayout(): TaskLayout {
  if (typeof window === 'undefined') return 'list';
  try {
    return window.localStorage.getItem(TASK_LAYOUT_STORAGE_KEY) === 'board' ? 'board' : 'list';
  } catch {
    return 'list';
  }
}

function saveTaskLayout(layout: TaskLayout): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TASK_LAYOUT_STORAGE_KEY, layout);
  } catch {
    return;
  }
}

function statesForFilter(filter: TaskFilter): AgentTaskState[] | undefined {
  if (filter === 'all') return ALL_STATES;
  if (filter === 'archived') return ARCHIVED_STATES;
  if (filter === 'needs_you') return [...NEEDS_INPUT_STATES];
  return undefined;
}

interface TaskJournalSnapshot extends CloudAgentRunSnapshotPage {
  truncated: boolean;
}

const TASK_JOURNAL_PAGE_SIZE = 500;
const TASK_JOURNAL_MAX_PAGES = 8;

/**
 * How long to wait before re-reading the journal of a run that is still live.
 *
 * The runs API is a plain paged read with no push channel, so an open detail
 * panel used to freeze at whatever the run had done the moment it was opened.
 * a running task looked stalled. Polling only happens while the selected run is
 * in a state that can still emit events ({@link isLiveTaskState}) and stops the
 * moment it is terminal, so an idle Tasks tab issues no traffic at all.
 */
export const TASK_JOURNAL_POLL_INTERVAL_MS = 4_000;

export async function readTaskJournal(
  client: ManagedCloudAgentRunClient,
  runId: string,
  signal?: AbortSignal,
  options?: { afterSequence?: number },
): Promise<TaskJournalSnapshot> {
  let afterSequence =
    typeof options?.afterSequence === 'number' && Number.isFinite(options.afterSequence)
      ? Math.max(-1, Math.trunc(options.afterSequence))
      : -1;
  let latest: CloudAgentRunSnapshotPage | null = null;
  const events: CloudAgentRunSnapshotPage['events'] = [];

  for (let pageIndex = 0; pageIndex < TASK_JOURNAL_MAX_PAGES; pageIndex += 1) {
    const page = await client.getRun(runId, {
      afterSequence,
      limit: TASK_JOURNAL_PAGE_SIZE,
      signal,
    });
    latest = page;
    events.push(...page.events);
    afterSequence = page.nextAfterSequence;
    if (afterSequence >= page.run.lastEventSequence || page.events.length === 0) {
      return { ...page, events, truncated: false };
    }
  }

  if (!latest) {
    throw new Error('Task journal is unavailable');
  }
  return { ...latest, events, truncated: afterSequence < latest.run.lastEventSequence };
}

/**
 * Replace a run in the list without losing its name.
 *
 * Only the list endpoint joins `conversationTitle`; the journal read and the
 * cancel response do not. Merging one of those in raw would blank the row's
 * headline back to its work-mode label the moment a task was opened or
 * cancelled.
 */
function mergeRun(previous: CloudAgentRun, next: CloudAgentRun): CloudAgentRun {
  if (next.conversationTitle || !previous.conversationTitle) return next;
  return { ...next, conversationTitle: previous.conversationTitle };
}

function approvalFailureMessage(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  if (name === 'ManagedCloudAgentRunAlreadyResumingError') {
    return 'Another device already answered this approval.';
  }
  if (name === 'ManagedCloudAgentRunApprovalExpiredError') {
    return 'This approval expired and the task can no longer continue from it.';
  }
  return 'Could not send your decision. Check the task activity before retrying.';
}

export interface TasksTransport {
  client: ManagedCloudAgentRunClient;
  openConversation(conversationId: string): void;
  /**
   * Fallback name for a run whose own `conversationTitle` is absent, resolved
   * by the host from whatever it already holds. The list endpoint joins the
   * title server-side, so this only covers a run read through another path.
   * Returning nothing is fine; the row falls back to its work-mode label.
   */
  conversationTitle?(conversationId: string): string | null | undefined;
  notifyError(message: string): void;
  newChat?: () => void;
  rerunWork?(goal: AgiWorkRerunGoal): void;
  saveAsRoutine?(goal: AgiWorkRerunGoal): void;
  shareConversation?(conversationId: string): void;
  /**
   * Shelve a finished run, or bring one back. Optional because a surface that
   * cannot reach the archive route must not paint the control: an Archive
   * button that does nothing is worse than no button.
   */
  setRunArchived?(runId: string, archived: boolean): Promise<CloudAgentRun>;
  sendAsNewMessage?(conversationId: string, text: string): void;
}

export interface TasksPageProps {
  transport: TasksTransport;
  initialRunId?: string | null;
  /** The person's agents, for the board's agent filter. No filter shows without them. */
  agents?: readonly TasksBoardAgent[];
  /** The agent the board opens filtered to, as from an agent's Activity. */
  initialAgentId?: string | null;
}

export function TasksPage({
  transport,
  initialRunId = null,
  agents,
  initialAgentId = null,
}: TasksPageProps) {
  const [agentFilter, setAgentFilter] = useState<string | null>(initialAgentId);
  const [filter, setFilter] = useState<TaskFilter>('active');
  const [layout, setLayout] = useState<TaskLayout>('list');
  const [runs, setRuns] = useState<CloudAgentRun[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [pausingId, setPausingId] = useState<string | null>(null);
  const [archivingId, setArchivingId] = useState<string | null>(null);
  const [resolvingApprovalId, setResolvingApprovalId] = useState<string | null>(null);
  const [guidanceByRunId, setGuidanceByRunId] = useState<Record<string, string>>({});
  const [selectedRunId, setSelectedRunId] = useState<string | null>(initialRunId);
  const [journal, setJournal] = useState<TaskJournalSnapshot | null>(null);
  const [journalLoading, setJournalLoading] = useState(false);
  const [journalError, setJournalError] = useState<string | null>(null);
  const journalRef = useRef<TaskJournalSnapshot | null>(null);
  const openTaskRef = useRef<{ runId: string; signal: AbortSignal } | null>(null);
  const journalReadRef = useRef(0);
  const openTaskChangesRef = useRef(0);

  const getClient = useCallback(() => transport.client, [transport.client]);
  const orderedRuns = useMemo(
    () => [...runs.filter(needsInput), ...runs.filter((run) => !needsInput(run))],
    [runs],
  );

  const load = useCallback(
    async (nextFilter: TaskFilter, cursor: string | null) => {
      const isInitial = cursor === null;
      if (isInitial) setLoading(true);
      else setLoadingMore(true);
      setError(null);
      try {
        const page = await getClient().listRuns({
          states: statesForFilter(nextFilter),
          cursor: cursor ?? undefined,
          limit: PAGE_SIZE,
        });
        setRuns((prev) => (isInitial ? page.runs : [...prev, ...page.runs]));
        setNextCursor(page.nextCursor);
      } catch (err) {
        console.error('[Tasks] Failed to load tasks:', err);
        setError(toUserMessageWithStatus(err, 'Could not load your tasks. Retry in a moment.'));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [getClient],
  );

  useEffect(() => {
    void load(filter, null);
  }, [filter, load]);

  useEffect(() => {
    setLayout(loadTaskLayout());
  }, []);

  const changeLayout = useCallback((next: TaskLayout) => {
    setLayout(next);
    saveTaskLayout(next);
  }, []);

  const loadJournal = useCallback(
    async (runId: string, options?: { background: true; signal: AbortSignal }) => {
      const openTask = openTaskRef.current;
      if (openTask?.runId !== runId) return;
      const background = options !== undefined;
      const signal = options?.signal ?? openTask.signal;
      if (!background) {
        journalReadRef.current += 1;
        setJournalLoading(true);
      }
      setJournalError(null);
      const read = journalReadRef.current;
      const superseded = () => signal.aborted || journalReadRef.current !== read;
      const previous = journalRef.current;
      const resumable =
        background && previous !== null && previous.run.id === runId && !previous.truncated
          ? previous
          : null;
      let changes = openTaskChangesRef.current;
      try {
        for (;;) {
          const page = await readTaskJournal(
            getClient(),
            runId,
            signal,
            resumable ? { afterSequence: resumable.nextAfterSequence } : undefined,
          );
          if (superseded()) return;
          // A change made here, such as a message just sent, is newer than a read already on its way.
          if (openTaskChangesRef.current !== changes) {
            if (background) return;
            changes = openTaskChangesRef.current;
            continue;
          }
          const next: TaskJournalSnapshot = resumable
            ? { ...page, events: [...resumable.events, ...page.events] }
            : page;
          journalRef.current = next;
          setJournal(next);
          setRuns((prev) => prev.map((r) => (r.id === next.run.id ? mergeRun(r, next.run) : r)));
          return;
        }
      } catch (err) {
        if (superseded() || (err instanceof Error && err.name === 'AbortError')) return;
        if (background && openTaskChangesRef.current !== changes) return;
        console.error('[Tasks] Failed to load task journal:', err);
        setJournalError(
          background
            ? 'Live updates stopped: this task journal could not be re-read. Refresh to retry.'
            : 'Could not load this task journal. Retry or open the source chat.',
        );
      } finally {
        if (!background && !superseded()) setJournalLoading(false);
      }
    },
    [getClient],
  );

  useEffect(() => {
    if (initialRunId) setSelectedRunId(initialRunId);
  }, [initialRunId]);

  useEffect(() => {
    if (!selectedRunId) {
      journalRef.current = null;
      setJournal(null);
      setJournalError(null);
      setJournalLoading(false);
      return;
    }
    journalRef.current = null;
    setJournal(null);
    const controller = new AbortController();
    openTaskRef.current = { runId: selectedRunId, signal: controller.signal };
    void loadJournal(selectedRunId);
    return () => {
      openTaskRef.current = null;
      controller.abort();
    };
  }, [loadJournal, selectedRunId]);

  const replaceRun = useCallback((updated: CloudAgentRun) => {
    setRuns((prev) => prev.map((r) => (r.id === updated.id ? mergeRun(r, updated) : r)));
    if (openTaskRef.current?.runId === updated.id) openTaskChangesRef.current += 1;
    const openJournal = journalRef.current;
    if (openJournal?.run.id === updated.id) {
      const next = { ...openJournal, run: updated };
      journalRef.current = next;
      setJournal(next);
    }
  }, []);

  const handleCancel = useCallback(
    async (runId: string) => {
      setCancellingId(runId);
      try {
        replaceRun(await getClient().cancelRun(runId));
      } catch (err) {
        console.error('[Tasks] Failed to cancel task:', err);
        transport.notifyError('Could not stop the task. Check its activity before retrying.');
      } finally {
        setCancellingId(null);
      }
    },
    [getClient, replaceRun, transport],
  );

  const handlePause = useCallback(
    async (runId: string) => {
      setPausingId(runId);
      try {
        replaceRun(await getClient().pauseRun(runId));
      } catch (err) {
        console.error('[Tasks] Failed to pause task:', err);
        transport.notifyError(
          toUserMessageWithStatus(err, 'Could not pause the task. It is still working.'),
        );
      } finally {
        setPausingId(null);
      }
    },
    [getClient, replaceRun, transport],
  );

  const handleSteer = useCallback(
    async (runId: string, message: string) => {
      const { run } = await getClient().steerRun(runId, message);
      replaceRun(run);
    },
    [getClient, replaceRun],
  );

  const sendSteerAsMessage = useCallback(
    (run: CloudAgentRun | null) => {
      const conversationId = run?.conversationId;
      const send = transport.sendAsNewMessage;
      if (!run || !conversationId || !send) return undefined;
      return async (steer: CloudAgentRunSteer) => {
        replaceRun(await getClient().withdrawSteer(run.id, steer.id));
        send(conversationId, steer.text);
      };
    },
    [getClient, replaceRun, transport.sendAsNewMessage],
  );

  const handleResume = useCallback(
    async (runId: string) => {
      const guidance = guidanceByRunId[runId]?.trim();
      setPausingId(runId);
      try {
        await getClient().resumePausedRun(runId, guidance ? { guidance } : {});
        setGuidanceByRunId((current) => {
          const next = { ...current };
          delete next[runId];
          return next;
        });
        await load(filter, null);
        await loadJournal(runId);
      } catch (err) {
        console.error('[Tasks] Failed to resume task:', err);
        transport.notifyError(
          err instanceof Error && err.name === 'ManagedCloudAgentRunAlreadyResumingError'
            ? 'Another device already resumed this task.'
            : toUserMessageWithStatus(err, 'Could not resume the task. It is still paused.'),
        );
      } finally {
        setPausingId(null);
      }
    },
    [filter, getClient, guidanceByRunId, load, loadJournal, transport],
  );

  const handleArchive = useCallback(
    async (run: CloudAgentRun, archived: boolean) => {
      const setArchived = transport.setRunArchived;
      if (!setArchived) return;
      setArchivingId(run.id);
      try {
        const updated = await setArchived(run.id, archived);
        // The row leaves the list it is filtered out of, so reconcile against
        // the filter rather than patching a row that no longer belongs here.
        setRuns((prev) =>
          prev
            .map((r) => (r.id === run.id ? mergeRun(r, updated) : r))
            .filter((r) => {
              if (filter === 'archived') return r.state === 'archived';
              if (filter === 'active') return r.state !== 'archived';
              if (filter === 'needs_you') return needsInput(r);
              return true;
            }),
        );
        setSelectedRunId((current) => (current === run.id ? null : current));
      } catch (err) {
        console.error('[Tasks] Failed to change task archive state:', err);
        transport.notifyError(
          toUserMessageWithStatus(
            err,
            archived
              ? 'Could not archive that task. Nothing changed.'
              : 'Could not restore that task. It is still archived.',
          ),
        );
      } finally {
        setArchivingId(null);
      }
    },
    [filter, transport],
  );

  const handleApproval = useCallback(
    async (run: CloudAgentRun, decision: 'approved' | 'rejected') => {
      const pending = run.pendingApproval;
      if (!pending) return;
      const guidance = guidanceByRunId[run.id]?.trim();
      setResolvingApprovalId(run.id);
      try {
        await getClient().resumeRun(
          run.id,
          pending.toolCalls.map((call) => ({
            toolCallId: call.toolCallId,
            decision,
            ...(decision === 'approved' && call.actionHash ? { actionHash: call.actionHash } : {}),
          })),
          guidance ? { guidance } : {},
        );
        setGuidanceByRunId((current) => {
          const next = { ...current };
          delete next[run.id];
          return next;
        });
        await load(filter, null);
        await loadJournal(run.id);
      } catch (err) {
        console.error('[Tasks] Failed to resolve task approval:', err);
        transport.notifyError(approvalFailureMessage(err));
        await load(filter, null);
      } finally {
        setResolvingApprovalId(null);
      }
    },
    [filter, getClient, guidanceByRunId, load, loadJournal, transport],
  );

  const runTitle = useCallback(
    (run: CloudAgentRun): { title: string; isFallback: boolean } => {
      const resolved =
        run.conversationTitle?.trim() ||
        (run.conversationId ? transport.conversationTitle?.(run.conversationId)?.trim() : null);
      return resolved
        ? { title: resolved, isFallback: false }
        : { title: workModeLabel(run.workMode), isFallback: true };
    },
    [transport],
  );

  const openConversation = useCallback(
    (run: CloudAgentRun) => {
      if (run.conversationId) transport.openConversation(run.conversationId);
    },
    [transport],
  );

  const selectedRun =
    journal?.run ?? runs.find((candidate) => candidate.id === selectedRunId) ?? null;
  const autoRefreshing = selectedRun !== null && isLiveTaskState(runWorkState(selectedRun));
  const selfAdvancing = selectedRun !== null && isPausableState(runWorkState(selectedRun));

  useEffect(() => {
    if (!selectedRunId || !autoRefreshing || journalError || journalLoading) return;
    const controller = new AbortController();
    const stop = pollWhileWatched(
      () => loadJournal(selectedRunId, { background: true, signal: controller.signal }),
      { intervalMs: TASK_JOURNAL_POLL_INTERVAL_MS, selfAdvancing },
    );
    return () => {
      stop();
      controller.abort();
    };
  }, [autoRefreshing, journalError, journalLoading, loadJournal, selectedRunId, selfAdvancing]);

  return (
    <div
      data-testid="tasks-view"
      className={cn(
        'mx-auto flex h-full w-full flex-col px-4 py-6',
        layout === 'board' ? 'max-w-7xl' : 'max-w-5xl',
      )}
    >
      <header className="mb-4 flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <ListChecks className="h-5 w-5 text-primary max-md:hidden" />
          <h1 className="font-[var(--chat-font-sans)] text-display max-md:font-medium">Tasks</h1>
        </div>
        <p className="text-sm text-muted-foreground">
          The multi-step tasks your chats ran in the cloud
        </p>
      </header>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          aria-label="Filter tasks"
          options={FILTERS}
          value={filter}
          onValueChange={(next) => {
            setFilter(next);
            setSelectedRunId(null);
          }}
        />
        <SegmentedControl
          aria-label="Task layout"
          options={LAYOUTS}
          value={layout}
          onValueChange={changeLayout}
        />
      </div>

      {loading ? (
        <div className="flex flex-1 items-center justify-center py-16">
          <Spinner
            size="sm"
            aria-label="Loading your work history…"
            className="text-[var(--chat-loading-indicator)]"
          />
        </div>
      ) : error ? (
        <div
          role="alert"
          className="flex flex-1 flex-col items-center justify-center gap-3 py-16 text-center"
        >
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button variant="outline" size="sm" onClick={() => void load(filter, null)}>
            <RotateCcw className="me-1.5 h-3.5 w-3.5" /> Retry
          </Button>
        </div>
      ) : runs.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-16 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--chat-accent-primary)]/15">
            <ListChecks className="h-7 w-7 text-[var(--chat-accent-primary-text)]" />
          </div>
          <p className="text-base font-semibold text-foreground">
            {filter === 'needs_you'
              ? 'Nothing needs you right now'
              : `No ${filter === 'all' ? '' : `${filter} `}tasks yet`}
          </p>
          <p className="max-w-sm text-sm text-muted-foreground">
            {filter === 'archived'
              ? 'Archived tasks stay here until you restore them.'
              : filter === 'needs_you'
                ? 'Sessions waiting for your approval, an answer or a resume show up here.'
                : 'Ask for something with several steps in a chat, and its task shows up here. So do research and long tool sessions.'}
          </p>
          {transport.newChat && filter !== 'archived' && filter !== 'needs_you' ? (
            <Button size="sm" onClick={transport.newChat}>
              New chat
            </Button>
          ) : null}
        </div>
      ) : layout === 'board' ? (
        <div
          className={cn('grid min-h-0 gap-4', selectedRun && 'lg:grid-cols-[minmax(0,1fr)_360px]')}
        >
          <div className="flex min-w-0 flex-col gap-3">
            <TasksBoard
              runs={runs}
              agents={agents}
              agentFilter={agentFilter}
              onAgentFilterChange={setAgentFilter}
              showEmptyStages={filter !== 'archived'}
              selectedRunId={selectedRunId}
              runTitle={runTitle}
              cancellingId={cancellingId}
              pausingId={pausingId}
              archivingId={archivingId}
              resolvingApprovalId={resolvingApprovalId}
              canArchive={Boolean(transport.setRunArchived)}
              onSelect={setSelectedRunId}
              onOpenConversation={openConversation}
              onApprove={(run) => void handleApproval(run, 'approved')}
              onDeny={(run) => void handleApproval(run, 'rejected')}
              onPause={(runId) => void handlePause(runId)}
              onResume={(runId) => void handleResume(runId)}
              onCancel={(runId) => void handleCancel(runId)}
              onArchive={(run, archived) => void handleArchive(run, archived)}
            />
            {nextCursor ? (
              <div className="flex justify-center">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={loadingMore}
                  onClick={() => void load(filter, nextCursor)}
                >
                  {loadingMore ? <Spinner size="sm" aria-label="Loading more tasks" /> : null}
                  Show more
                </Button>
              </div>
            ) : null}
          </div>
          {selectedRun ? (
            <TaskDetailPanel
              run={selectedRun}
              events={journal?.events ?? []}
              loading={journalLoading}
              error={journalError}
              truncated={journal?.truncated}
              autoRefreshing={autoRefreshing && !journalError}
              onRefresh={() => {
                if (selectedRunId) void loadJournal(selectedRunId);
              }}
              onClose={() => setSelectedRunId(null)}
              onOpenConversation={(conversationId) => transport.openConversation(conversationId)}
              onRerun={
                transport.rerunWork && selectedRun?.workMode === 'agiwork'
                  ? (goal) => transport.rerunWork?.(goal)
                  : undefined
              }
              onSaveAsRoutine={
                transport.saveAsRoutine && selectedRun?.workMode === 'agiwork'
                  ? (goal) => transport.saveAsRoutine?.(goal)
                  : undefined
              }
              onSteer={(message) => handleSteer(selectedRun.id, message)}
              onSendSteerAsMessage={sendSteerAsMessage(selectedRun)}
            />
          ) : null}
        </div>
      ) : (
        <div className="grid min-h-0 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="flex min-w-0 flex-col gap-2">
            {orderedRuns.map((run) => {
              const workState = runWorkState(run);
              const tone = taskStateTone(workState);
              const cancellable = isCancellableState(workState);
              const pausable = isPausableState(workState);
              const pauseRequested = pausable && Boolean(run.pauseRequestedAt);
              const selected = selectedRunId === run.id;
              const { title, isFallback } = runTitle(run);
              return (
                <div
                  key={run.id}
                  // The card hover-highlights and takes a selected border, so it
                  // reads as one row, but only the title button answered a
                  // click: a press anywhere else, which on an approval card is
                  // most of its height, did nothing at all. The button stays the
                  // keyboard and screen-reader control; this only widens the
                  // pointer target to the row the reader already sees.
                  onClick={(event) => {
                    if (
                      (event.target as HTMLElement).closest(
                        'button, a, input, textarea, select, [role="button"]',
                      )
                    ) {
                      return;
                    }
                    setSelectedRunId(run.id);
                  }}
                  className={cn(
                    'cursor-pointer rounded-lg border p-3 transition-colors',
                    selected ? 'border-primary bg-primary/5' : 'hover:bg-accent',
                  )}
                >
                  {/*
                    The action group is shrink-0, so on a phone it held its
                    width and left the details button 146px: the task title got
                    31px of "Work" and the model label 9px of its display
                    name. The actions drop to their own line instead.
                  */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <button
                      type="button"
                      aria-label={`View details for ${title}, ${taskStateLabel(workState)}`}
                      aria-pressed={selected}
                      className="min-w-0 flex-1 basis-full text-start sm:basis-auto"
                      onClick={() => setSelectedRunId(run.id)}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-sm font-medium">{title}</span>
                        <span
                          className={cn(
                            'shrink-0 rounded-full border px-2 py-0.5 text-caption font-medium',
                            TASK_TONE_BADGE_CLASS[tone],
                          )}
                        >
                          {pauseRequested ? 'Pausing' : taskStateLabel(workState)}
                        </span>
                      </span>
                      <span className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                        {isFallback ? null : (
                          <>
                            <span className="shrink-0">{workModeLabel(run.workMode)}</span>
                            <span aria-hidden>·</span>
                          </>
                        )}
                        <span className="truncate">
                          {getManagedModelPresentationLabel(run.model)}
                        </span>
                        <span aria-hidden>·</span>
                        <span className="shrink-0">{formatRelativeTime(run.createdAt)}</span>
                        {run.usage && run.usage.costCents !== null ? (
                          <>
                            <span aria-hidden>·</span>
                            <span data-testid={`task-cost-${run.id}`} className="shrink-0">
                              {formatTaskCost(run.usage.costCents)}
                            </span>
                          </>
                        ) : null}
                      </span>
                    </button>
                    <div className="flex shrink-0 items-center gap-1">
                      {run.conversationId ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 whitespace-nowrap px-2 text-xs text-muted-foreground max-md:pointer-coarse:h-11"
                          onClick={() => openConversation(run)}
                        >
                          <MessageSquare className="me-1 h-3 w-3" />
                          Open chat
                        </Button>
                      ) : null}
                      {pausable ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 whitespace-nowrap px-2 text-xs text-muted-foreground max-md:pointer-coarse:h-11"
                          disabled={pausingId === run.id}
                          onClick={() =>
                            void (pauseRequested ? handleResume(run.id) : handlePause(run.id))
                          }
                        >
                          {pausingId === run.id ? (
                            <Spinner size="sm" aria-label="Updating task" />
                          ) : pauseRequested ? (
                            <>
                              <Play className="me-1 h-3.5 w-3.5" /> Keep working
                            </>
                          ) : (
                            <>
                              <Pause className="me-1 h-3.5 w-3.5" /> Pause
                            </>
                          )}
                        </Button>
                      ) : null}
                      {workState === 'paused' ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 whitespace-nowrap px-2 text-xs text-muted-foreground max-md:pointer-coarse:h-11"
                          disabled={pausingId === run.id}
                          onClick={() => void handleResume(run.id)}
                        >
                          {pausingId === run.id ? (
                            <Spinner size="sm" aria-label="Resuming task" />
                          ) : (
                            <>
                              <Play className="me-1 h-3.5 w-3.5" /> Resume
                            </>
                          )}
                        </Button>
                      ) : null}
                      {cancellable ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 whitespace-nowrap px-2 text-xs text-muted-foreground max-md:pointer-coarse:h-11"
                          disabled={cancellingId === run.id}
                          onClick={() => void handleCancel(run.id)}
                        >
                          {cancellingId === run.id ? (
                            <AgiMark spinning className="h-3.5 w-3.5" />
                          ) : (
                            <>
                              <X className="me-1 h-3.5 w-3.5" /> Stop
                            </>
                          )}
                        </Button>
                      ) : null}
                      {transport.setRunArchived && run.state === 'archived' ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 whitespace-nowrap px-2 text-xs text-muted-foreground max-md:pointer-coarse:h-11"
                          disabled={archivingId === run.id}
                          onClick={() => void handleArchive(run, false)}
                        >
                          {archivingId === run.id ? (
                            <AgiMark spinning className="h-3.5 w-3.5" />
                          ) : (
                            <>
                              <ArchiveRestore className="me-1 h-3.5 w-3.5" /> Restore
                            </>
                          )}
                        </Button>
                      ) : null}
                      {transport.setRunArchived && isArchivableState(workState) ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 whitespace-nowrap px-2 text-xs text-muted-foreground max-md:pointer-coarse:h-11"
                          disabled={archivingId === run.id}
                          onClick={() => void handleArchive(run, true)}
                        >
                          {archivingId === run.id ? (
                            <AgiMark spinning className="h-3.5 w-3.5" />
                          ) : (
                            <>
                              <Archive className="me-1 h-3.5 w-3.5" /> Archive
                            </>
                          )}
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  {workState === 'paused' ? (
                    <textarea
                      data-testid={`task-pause-guidance-${run.id}`}
                      value={guidanceByRunId[run.id] ?? ''}
                      onChange={(event) =>
                        setGuidanceByRunId((current) => ({
                          ...current,
                          [run.id]: event.target.value,
                        }))
                      }
                      disabled={pausingId === run.id}
                      rows={2}
                      maxLength={TOOL_APPROVAL_GUIDANCE_MAX_LENGTH}
                      placeholder="Tell the agent what to change when it resumes (optional)"
                      aria-label="Guidance for when this task resumes"
                      className="mt-3 w-full resize-none rounded-md border bg-background px-2 py-1.5 text-xs text-foreground placeholder:text-muted-foreground"
                    />
                  ) : null}

                  {run.state === 'awaiting_input' && run.pendingApproval ? (
                    <ApprovalCard
                      data-testid={`task-pending-approval-${run.id}`}
                      className="mt-3"
                      title="Waiting for your approval"
                      requests={run.pendingApproval.toolCalls.map((call) => ({
                        id: call.toolCallId,
                        name: call.name,
                        detail: call.argsPreview,
                      }))}
                      approveLabel={TOOL_APPROVAL_ACTION_LABELS.approve}
                      denyLabel={TOOL_APPROVAL_ACTION_LABELS.deny}
                      onApprove={() => void handleApproval(run, 'approved')}
                      onDeny={() => void handleApproval(run, 'rejected')}
                      pending={resolvingApprovalId === run.id}
                      meta={`asked ${formatRelativeTime(run.pendingApproval.requestedAt)}`}
                    >
                      <textarea
                        data-testid={`task-approval-guidance-${run.id}`}
                        value={guidanceByRunId[run.id] ?? ''}
                        onChange={(event) =>
                          setGuidanceByRunId((current) => ({
                            ...current,
                            [run.id]: event.target.value,
                          }))
                        }
                        disabled={resolvingApprovalId === run.id}
                        rows={2}
                        maxLength={TOOL_APPROVAL_GUIDANCE_MAX_LENGTH}
                        placeholder="Add guidance to steer this run (optional)"
                        aria-label="Guidance for this task"
                        className="mt-2.5 w-full resize-none rounded-md border bg-background px-2 py-1.5 text-xs text-foreground placeholder:text-muted-foreground"
                      />
                    </ApprovalCard>
                  ) : null}
                </div>
              );
            })}

            {nextCursor ? (
              <div className="flex justify-center py-3">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={loadingMore}
                  onClick={() => void load(filter, nextCursor)}
                >
                  {loadingMore ? <AgiMark spinning className="me-1.5 h-3.5 w-3.5" /> : null}
                  Show more
                </Button>
              </div>
            ) : null}
          </div>

          <TaskDetailPanel
            run={selectedRun}
            events={journal?.events ?? []}
            loading={journalLoading}
            error={journalError}
            truncated={journal?.truncated}
            autoRefreshing={autoRefreshing && !journalError}
            onRefresh={() => {
              if (selectedRunId) void loadJournal(selectedRunId);
            }}
            onClose={() => setSelectedRunId(null)}
            onOpenConversation={(conversationId) => transport.openConversation(conversationId)}
            onRerun={
              transport.rerunWork && selectedRun?.workMode === 'agiwork'
                ? (goal) => transport.rerunWork?.(goal)
                : undefined
            }
            onSaveAsRoutine={
              transport.saveAsRoutine && selectedRun?.workMode === 'agiwork'
                ? (goal) => transport.saveAsRoutine?.(goal)
                : undefined
            }
            onSteer={selectedRun ? (message) => handleSteer(selectedRun.id, message) : undefined}
            onSendSteerAsMessage={sendSteerAsMessage(selectedRun)}
            {...(transport.shareConversation
              ? {
                  onShare: (conversationId: string) =>
                    transport.shareConversation?.(conversationId),
                }
              : {})}
          />
        </div>
      )}
    </div>
  );
}
