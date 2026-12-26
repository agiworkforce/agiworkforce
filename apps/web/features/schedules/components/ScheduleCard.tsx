'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  Switch,
  useMenuKeyboard,
  translateUiPlural,
} from '@agiworkforce/ui';
import {
  Bell,
  CalendarClock,
  FolderOpen,
  History,
  Info,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { formatCredits } from '@agiworkforce/types';
import {
  SCHEDULE_APPROVAL_WITH_TRIGGERS_NOTE,
  SCHEDULE_PAUSED_CHAT_REMOVED_NOTICE,
  SCHEDULE_PAUSED_EVENT_APPROVAL_NOTICE,
  getScheduleActionAvailability,
} from '@agiworkforce/cloud-contracts';
import { describeCronCadence } from '@agiworkforce/utils/cron';
import { describeRecurrenceRule } from '@/lib/schedules/recurrence-rule';
import ScheduleTriggersPanel from './ScheduleTriggersPanel';
import { cn } from '@shared/lib/utils';
import { formatRelativeTime } from '@shared/utils/format';
import type { ScheduleRun, ScheduleTask } from '../types';
import {
  DAYS_OF_WEEK,
  formatDateTime,
  recurrenceLabel,
  scheduleModelLabel,
  taskRecurrence,
} from '../types';
import {
  ScheduleRunHistory,
  type ScheduleApprovalDecision,
  type ScheduleHistoryState,
} from './ScheduleRunHistory';
import { scheduleErrorMessage } from '../lib/schedule-error-message';
import { formatUpcomingRun, upcomingRuns } from '../lib/upcoming-runs';

export type ScheduleOperation = 'toggle' | 'run' | 'delete' | 'approval' | null;

export function scheduleCardElementId(scheduleId: string): string {
  return `schedule-${scheduleId}`;
}

interface ScheduleCardProps {
  schedule: ScheduleTask;
  readOnly: boolean;
  operation: ScheduleOperation;
  error: string | null;
  projectName?: string | null;
  /**
   * True while a run for this schedule is actually in flight, either a
   * manual "Run Now" the user just triggered, or a cron-triggered run the
   * page detected by polling. Drives the row's transient status dot; it has
   * nothing to do with `schedule.status`, whose enum has no 'running' value.
   */
  isRunningNow: boolean;
  historyExpanded: boolean;
  history: ScheduleHistoryState;
  onToggleEnabled: (schedule: ScheduleTask) => void;
  onRunNow: (schedule: ScheduleTask) => void;
  onEdit: (schedule: ScheduleTask) => void;
  onDelete: (schedule: ScheduleTask) => void;
  onShare: (schedule: ScheduleTask) => void;
  onOpenNotificationSettings: (schedule: ScheduleTask) => void;
  onViewResult: (schedule: ScheduleTask) => void;
  onToggleHistory: (schedule: ScheduleTask) => void;
  onRetryHistory: (schedule: ScheduleTask) => void;
  onLoadMoreHistory: (schedule: ScheduleTask) => void;
  onResolveApproval: (
    schedule: ScheduleTask,
    run: ScheduleRun,
    decision: ScheduleApprovalDecision,
  ) => void;
}

const VISIBLE_UPCOMING_RUNS = 4;

export function scheduleTiming(schedule: ScheduleTask): string {
  const recurrence = taskRecurrence(schedule);
  const metadata = schedule.metadata ?? {};
  const time = typeof metadata['timeOfDay'] === 'string' ? metadata['timeOfDay'] : null;
  if (recurrence === 'event') return 'When a trigger fires it';
  if (recurrence === 'rrule') {
    return schedule.recurrenceRule
      ? describeRecurrenceRule(schedule.recurrenceRule, schedule.timezone)
      : 'Custom rule';
  }
  if (recurrence === 'once') return formatDateTime(schedule.executeAt, schedule.timezone);
  if (recurrence === 'interval' && schedule.intervalMs) {
    const minutes = schedule.intervalMs / 60_000;
    if (minutes % 1_440 === 0) {
      return translateUiPlural('common', 'counts.everyDays', minutes / 1_440, {
        one: 'Every {{count}} day',
        other: 'Every {{count}} days',
      });
    }
    if (minutes % 60 === 0) {
      return translateUiPlural('common', 'counts.everyHours', minutes / 60, {
        one: 'Every {{count}} hour',
        other: 'Every {{count}} hours',
      });
    }
    return translateUiPlural('common', 'counts.everyMinutes', minutes, {
      one: 'Every {{count}} minute',
      other: 'Every {{count}} minutes',
    });
  }
  if (recurrence === 'custom') {
    return schedule.cronExpression ? describeCronCadence(schedule.cronExpression) : 'Invalid cron';
  }
  if (recurrence === 'weekly') {
    const days = Array.isArray(metadata['daysOfWeek'])
      ? metadata['daysOfWeek']
          .filter((day): day is number => typeof day === 'number')
          .map((day) => DAYS_OF_WEEK.find((candidate) => candidate.value === day)?.label)
          .filter(Boolean)
          .join(', ')
      : '';
    return `${days || 'Weekly'} at ${time ?? 'unknown time'}`;
  }
  if (recurrence === 'monthly') {
    return `Day ${String(metadata['dayOfMonth'] ?? '?')} at ${time ?? 'unknown time'}`;
  }
  return `Every day at ${time ?? 'unknown time'}`;
}

function statusVariant(status: ScheduleTask['status']) {
  if (status === 'failed' || status === 'expired') return 'destructive' as const;
  if (status === 'active') return 'default' as const;
  return 'secondary' as const;
}

function scheduleDaysOfWeek(schedule: ScheduleTask): number[] | undefined {
  const days = schedule.metadata?.['daysOfWeek'];
  return Array.isArray(days)
    ? days.filter((day): day is number => typeof day === 'number')
    : undefined;
}

export function ScheduleCard({
  schedule,
  readOnly,
  operation,
  error,
  projectName,
  isRunningNow,
  historyExpanded,
  history,
  onToggleEnabled,
  onRunNow,
  onEdit,
  onDelete,
  onShare,
  onOpenNotificationSettings,
  onViewResult,
  onToggleHistory,
  onRetryHistory,
  onLoadMoreHistory,
  onResolveApproval,
}: ScheduleCardProps) {
  const supported = schedule.actionType === 'agent';
  const actions = getScheduleActionAvailability(schedule);
  const canRun = !readOnly && actions.canRun && !operation;
  const canEdit = !readOnly && actions.canEdit && !operation;
  const canToggle = !readOnly && actions.canToggle && !operation;
  const headingId = `schedule-title-${schedule.id}`;
  const upcoming = useMemo(() => upcomingRuns(schedule), [schedule]);
  const rawCron =
    taskRecurrence(schedule) === 'custom' && schedule.cronExpression
      ? schedule.cronExpression
      : null;

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuPanelRef = useRef<HTMLDivElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  useMenuKeyboard({
    open: menuOpen,
    onClose: closeMenu,
    panelRef: menuPanelRef,
    triggerRef: menuTriggerRef,
  });

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) closeMenu();
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen, closeMenu]);

  const menuItemCls =
    'flex w-full items-center gap-2 px-3 py-1.5 text-sm text-start text-foreground hover:bg-accent transition-colors disabled:pointer-events-none disabled:opacity-50';

  return (
    <Card
      as="article"
      id={scheduleCardElementId(schedule.id)}
      aria-labelledby={headingId}
      className="border-border/80 bg-card shadow-sm"
    >
      <CardContent className="p-0">
        <div className="flex flex-col gap-5 p-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <CalendarClock className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <h2
                id={headingId}
                className="min-w-0 break-words text-base font-semibold text-foreground"
              >
                {schedule.name}
              </h2>
              {isRunningNow && (
                <span className="relative flex h-2.5 w-2.5 shrink-0" title="Running now">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-info-fill opacity-75 motion-reduce:animate-none" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-info-fill" />
                  <span className="sr-only">Running now</span>
                </span>
              )}
              <Badge variant={statusVariant(schedule.status)} className="capitalize">
                {schedule.status}
              </Badge>
              <Badge variant="outline">
                {recurrenceLabel(taskRecurrence(schedule), scheduleDaysOfWeek(schedule))}
              </Badge>
              {projectName && (
                <Badge variant="outline" className="gap-1">
                  <FolderOpen className="h-3 w-3" aria-hidden="true" />
                  {projectName}
                </Badge>
              )}
              {!supported && <Badge variant="destructive">Unsupported action type</Badge>}
            </div>

            {schedule.isEnabled ? (
              upcoming.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="inline-flex items-center gap-1 text-muted-foreground">
                    Next:
                    <span title={`Times are shown in ${schedule.timezone}`}>
                      <Info className="h-4 w-4" aria-hidden="true" />
                      <span className="sr-only">{`Times are shown in ${schedule.timezone}`}</span>
                    </span>
                  </span>
                  <ul
                    className="flex flex-wrap items-center gap-2"
                    aria-label={`Next runs for ${schedule.name}`}
                    title={`Next run ${formatRelativeTime(upcoming[0]!.toISOString())}`}
                  >
                    {upcoming.slice(0, VISIBLE_UPCOMING_RUNS).map((run) => (
                      <li
                        key={run.toISOString()}
                        className="rounded-full border border-border px-2.5 py-0.5 text-foreground"
                      >
                        {formatUpcomingRun(run, schedule.timezone)}
                      </li>
                    ))}
                    {upcoming.length > VISIBLE_UPCOMING_RUNS ? (
                      <li
                        className="rounded-full border border-border px-2.5 py-0.5 text-muted-foreground"
                        aria-label={`${upcoming.length - VISIBLE_UPCOMING_RUNS} more upcoming runs`}
                      >
                        +{upcoming.length - VISIBLE_UPCOMING_RUNS}
                      </li>
                    ) : null}
                  </ul>
                </div>
              ) : null
            ) : schedule.status !== 'completed' && schedule.status !== 'paused' ? (
              // The status badge already says Paused for a paused schedule.
              <p className="text-sm text-muted-foreground">Paused</p>
            ) : null}

            {schedule.description && (
              <p className="break-words text-sm text-muted-foreground">{schedule.description}</p>
            )}
            <p className="line-clamp-3 break-words text-sm leading-relaxed text-muted-foreground">
              {schedule.prompt || 'No task instructions are stored.'}
            </p>

            <dl className="grid gap-x-6 gap-y-2 text-xs text-muted-foreground sm:grid-cols-2 xl:grid-cols-3">
              <div className="min-w-0">
                <dt className="font-medium text-muted-foreground">Timing</dt>
                <dd
                  className={cn('break-words', rawCron && 'font-mono')}
                  title={rawCron ?? undefined}
                >
                  {scheduleTiming(schedule)}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="font-medium text-muted-foreground">Time zone</dt>
                <dd className="break-words" translate="no">
                  {schedule.timezone}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="font-medium text-muted-foreground">Next run</dt>
                <dd>
                  {schedule.isEnabled
                    ? formatDateTime(schedule.nextExecutionAt, schedule.timezone)
                    : schedule.status === 'completed'
                      ? 'None'
                      : 'Paused'}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="font-medium text-muted-foreground">Last run</dt>
                <dd>{formatDateTime(schedule.lastExecutedAt, schedule.timezone)}</dd>
              </div>
              <div className="min-w-0">
                <dt className="font-medium text-muted-foreground">Runs</dt>
                <dd className="tabular-nums">
                  {new Intl.NumberFormat().format(schedule.executionCount)}
                  {schedule.maxExecutions === null
                    ? ''
                    : ` of ${new Intl.NumberFormat().format(schedule.maxExecutions)}`}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="font-medium text-muted-foreground">Credits</dt>
                <dd className="tabular-nums">
                  {formatCredits(schedule.creditsUsed ?? 0)}
                  {schedule.creditCap === null || schedule.creditCap === undefined
                    ? ''
                    : ` of ${formatCredits(schedule.creditCap)}`}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="font-medium text-muted-foreground">Model</dt>
                <dd className="break-words">{scheduleModelLabel(schedule.model)}</dd>
              </div>
            </dl>

            {schedule.pausedReason === 'credit_cap_reached' &&
            schedule.creditCap !== null &&
            schedule.creditCap !== undefined ? (
              <p role="status" className="break-words rounded-lg bg-muted px-3 py-2 text-xs">
                Paused: it used its {formatCredits(schedule.creditCap)} cap. Raise the cap in Edit
                to run it again.
              </p>
            ) : null}

            {schedule.pausedReason === 'chat_removed' ? (
              <p role="status" className="break-words rounded-lg bg-muted px-3 py-2 text-xs">
                {SCHEDULE_PAUSED_CHAT_REMOVED_NOTICE}
              </p>
            ) : null}

            {schedule.pausedReason === 'approval_required' ? (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2 text-xs"
              >
                <span className="min-w-0 break-words">
                  {schedule.scheduleType === 'event'
                    ? SCHEDULE_PAUSED_EVENT_APPROVAL_NOTICE
                    : `Paused: a run needed your approval. Approve or deny it in Run History; if the request expired, resume the schedule to run it again. ${SCHEDULE_APPROVAL_WITH_TRIGGERS_NOTE}`}
                </span>
                {historyExpanded ? null : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onToggleHistory(schedule)}
                  >
                    Review
                  </Button>
                )}
              </div>
            ) : null}

            {schedule.lastError && (
              <p className="break-words rounded-lg bg-destructive/10 px-3 py-2 text-xs text-danger">
                Last run: {scheduleErrorMessage(schedule.lastError)}
              </p>
            )}
            {error && (
              <p
                role="alert"
                className="break-words rounded-lg bg-destructive/10 px-3 py-2 text-sm text-danger"
              >
                {error} Retry the action when ready.
              </p>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Switch
              checked={schedule.isEnabled}
              onCheckedChange={() => onToggleEnabled(schedule)}
              disabled={!canToggle}
              aria-label={`${schedule.isEnabled ? 'Pause' : 'Resume'} ${schedule.name}`}
              aria-busy={operation === 'toggle'}
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => onToggleHistory(schedule)}
              aria-expanded={historyExpanded}
              aria-controls={`schedule-history-${schedule.id}`}
              aria-label={`${historyExpanded ? 'Hide' : 'View'} History for ${schedule.name}`}
              title="Run History"
            >
              <History className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => onEdit(schedule)}
              disabled={!canEdit}
              aria-label={`Edit ${schedule.name}`}
              title="Edit schedule"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onViewResult(schedule)}
              disabled={schedule.executionCount === 0}
              aria-label={`View latest result for ${schedule.name}`}
            >
              Latest result
            </Button>
            <div ref={menuRef} className="relative">
              <Button
                ref={menuTriggerRef}
                type="button"
                variant="outline"
                size="icon"
                aria-label={`More actions for ${schedule.name}`}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                onClick={() => setMenuOpen((open) => !open)}
              >
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
              </Button>
              {menuOpen && (
                <div
                  ref={menuPanelRef}
                  role="menu"
                  aria-label={`Actions for ${schedule.name}`}
                  className="absolute end-0 top-full z-[var(--z-dropdown)] mt-1 min-w-[190px] rounded-lg border border-border bg-popover py-1 shadow-lg"
                >
                  <button
                    type="button"
                    role="menuitem"
                    className={menuItemCls}
                    disabled={!canRun}
                    onClick={() => {
                      closeMenu();
                      onRunNow(schedule);
                    }}
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    Run now
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className={menuItemCls}
                    onClick={() => {
                      closeMenu();
                      onShare(schedule);
                    }}
                  >
                    <Share2 className="h-4 w-4" aria-hidden="true" />
                    Share
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className={menuItemCls}
                    disabled={!canToggle}
                    onClick={() => {
                      closeMenu();
                      onToggleEnabled(schedule);
                    }}
                  >
                    <Pause className="h-4 w-4" aria-hidden="true" />
                    {schedule.isEnabled ? 'Pause' : 'Resume'}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className={menuItemCls}
                    disabled={!canEdit}
                    onClick={() => {
                      closeMenu();
                      onOpenNotificationSettings(schedule);
                    }}
                  >
                    <Bell className="h-4 w-4" aria-hidden="true" />
                    Notification settings
                  </button>
                  <div role="separator" className="my-1 h-px bg-border" />
                  <button
                    type="button"
                    role="menuitem"
                    className={cn(menuItemCls, 'text-danger hover:text-danger')}
                    disabled={readOnly || operation !== null}
                    onClick={() => {
                      closeMenu();
                      onDelete(schedule);
                    }}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Delete
                  </button>
                </div>
              )}
            </div>
            {operation && <span className="sr-only">Schedule action in progress…</span>}
          </div>
        </div>

        {historyExpanded && (
          <section
            id={`schedule-history-${schedule.id}`}
            aria-label={`Run History for ${schedule.name}`}
            className="rounded-b-lg border-t border-border/70 bg-muted/20 p-5"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">Run History</h3>
              {/* Non-destructive dismiss, distinct from the destructive Delete
                  Schedule action below: this only collapses the panel, it
                  never touches the schedule or its history (sched-gap-11). */}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onToggleHistory(schedule)}
                aria-label={`Close Run History for ${schedule.name}`}
              >
                <X className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                Close
              </Button>
            </div>
            <ScheduleRunHistory
              state={history}
              timezone={schedule.timezone}
              onRetry={() => onRetryHistory(schedule)}
              onLoadMore={() => onLoadMoreHistory(schedule)}
              onResolveApproval={(run, decision) => onResolveApproval(schedule, run, decision)}
              approvalPending={operation === 'approval'}
            />
            <ScheduleTriggersPanel scheduleId={schedule.id} scheduleName={schedule.name} />
          </section>
        )}
      </CardContent>
    </Card>
  );
}

export default ScheduleCard;
