import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MCP_BACKGROUND_TASK_STATUS_LABELS,
  backgroundTaskActivityRows,
  isTerminalMcpBackgroundTaskStatus,
  pollWhileWatched,
  type AgentActivityState,
  type McpBackgroundTask,
} from '@agiworkforce/client-runtime';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';
import { cn } from '../lib/utils';

/** How often the rows re-read the hosted status while a task still runs. */
export const BACKGROUND_TASK_REFRESH_MS = 10_000;

export interface BackgroundTaskRowsProps {
  activity: Pick<AgentActivityState, 'entries'> | null | undefined;
  /** The hosted status list for this conversation; the surface supplies the transport. */
  loadTasks: (signal: AbortSignal) => Promise<McpBackgroundTask[]>;
  /** Stops one task; absent where the surface cannot send the request. */
  cancelTask?: (taskId: string) => Promise<McpBackgroundTask>;
  className?: string;
}

const CANCEL_LABEL = 'Cancel';
const CONFIRM_CANCEL_LABEL = 'Cancel task';
const KEEP_RUNNING_LABEL = 'Keep running';
const CANCEL_TITLE = 'Cancel this background task?';
const CANCEL_DESCRIPTION =
  'The connector is asked to stop the work and this chat stops following it, so no result will arrive. Anything the connector already did stays done.';
const UNREAD_STATUS_LABEL = 'Checking status';
const UNLISTED_STATUS_LABEL = 'Status no longer kept';
const CANCEL_FAILED_COPY = 'The task was not cancelled. Try again.';

type StepTone = 'running' | 'done' | 'failed' | 'unlisted';

const TONE_DOT_CLASS: Record<Exclude<StepTone, 'running'>, string> = {
  done: 'bg-success-fill',
  failed: 'bg-danger-fill',
  unlisted: 'bg-muted-foreground',
};

/** The server drops a task some time after it delivered its result, so one missing from a list it did send is over. */
function toneOf(task: McpBackgroundTask | undefined, listed: boolean): StepTone {
  if (!task) return listed ? 'unlisted' : 'running';
  if (!isTerminalMcpBackgroundTaskStatus(task.status)) return 'running';
  return task.status === 'completed' ? 'done' : 'failed';
}

/**
 * The background tasks a turn started, each with the state the host reads for
 * it now: running, finished, failed, cancelled or expired, and Cancel while it
 * runs. The server's status message is shown as the connector's words.
 */
export function BackgroundTaskRows({
  activity,
  loadTasks,
  cancelTask,
  className,
}: BackgroundTaskRowsProps) {
  const rows = useMemo(() => backgroundTaskActivityRows(activity), [activity]);
  const [tasks, setTasks] = useState<ReadonlyMap<string, McpBackgroundTask>>(new Map());
  const [listedIds, setListedIds] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const { confirm, dialog } = useConfirmAction();
  const loadRef = useRef(loadTasks);
  loadRef.current = loadTasks;

  const ids = rows.map((row) => row.taskId).join(',');
  const listed = listedIds === ids;
  const settled =
    rows.length > 0 && rows.every((row) => toneOf(tasks.get(row.taskId), listed) !== 'running');

  useEffect(() => {
    if (!ids || settled) return;
    const controller = new AbortController();
    const read = async () => {
      try {
        const current = await loadRef.current(controller.signal);
        if (controller.signal.aborted) return;
        setTasks(new Map(current.map((task) => [task.id, task])));
        setListedIds(ids);
      } catch {
        // A failed read keeps the last known state; the next refresh tries again.
      }
    };
    void read();
    const stop = pollWhileWatched(read, { intervalMs: BACKGROUND_TASK_REFRESH_MS });
    return () => {
      controller.abort();
      stop();
    };
  }, [ids, settled, refreshKey]);

  const requestCancel = useCallback(
    (taskId: string) => {
      if (!cancelTask) return;
      confirm({
        title: CANCEL_TITLE,
        description: CANCEL_DESCRIPTION,
        confirmLabel: CONFIRM_CANCEL_LABEL,
        cancelLabel: KEEP_RUNNING_LABEL,
        destructive: true,
        onConfirm: async () => {
          setCancelError(null);
          try {
            const task = await cancelTask(taskId);
            setTasks((current) => new Map(current).set(task.id, task));
            setRefreshKey((key) => key + 1);
          } catch {
            setCancelError(CANCEL_FAILED_COPY);
          }
        },
      });
    },
    [cancelTask, confirm],
  );

  if (rows.length === 0) return null;
  return (
    <div className={cn('mt-2 space-y-1.5', className)} aria-label="Background tasks">
      {rows.map((row) => {
        const task = tasks.get(row.taskId);
        const tone = toneOf(task, listed);
        const running = task !== undefined && !isTerminalMcpBackgroundTaskStatus(task.status);
        return (
          <div
            key={row.taskId}
            className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm"
          >
            <div className="flex min-w-0 items-center gap-2">
              {tone === 'running' ? (
                <Spinner size="sm" aria-hidden="true" />
              ) : (
                <span
                  aria-hidden="true"
                  className={cn('h-2 w-2 shrink-0 rounded-full', TONE_DOT_CLASS[tone])}
                />
              )}
              <div className="min-w-0">
                <p className="truncate text-foreground">{row.summary}</p>
                <p
                  className="truncate text-xs text-muted-foreground"
                  data-testid="background-task-status"
                >
                  {task
                    ? MCP_BACKGROUND_TASK_STATUS_LABELS[task.status]
                    : tone === 'unlisted'
                      ? UNLISTED_STATUS_LABEL
                      : UNREAD_STATUS_LABEL}
                  {task?.statusMessage ? (
                    <span title="Written by the connector">{` · ${task.statusMessage}`}</span>
                  ) : null}
                </p>
              </div>
            </div>
            {running && cancelTask ? (
              <button
                type="button"
                onClick={() => requestCancel(row.taskId)}
                className="shrink-0 rounded-md border border-border px-2 py-1 text-xs font-medium text-foreground hover:bg-muted"
              >
                {CANCEL_LABEL}
              </button>
            ) : null}
          </div>
        );
      })}
      {cancelError ? (
        <p role="alert" className="text-xs text-danger-text">
          {cancelError}
        </p>
      ) : null}
      {dialog}
    </div>
  );
}
