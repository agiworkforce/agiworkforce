import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronRight, ExternalLink } from 'lucide-react';
import type { ToolApprovalSay } from '@agiworkforce/cloud-contracts';
import { safeLinkTarget, type CloudWorkMode } from '@agiworkforce/types';
import {
  isBackgroundTaskActivityEntry,
  isGenerationProgressEntry,
  isLocalPlaceholderActivityEntry,
  isToolDraftActivityEntry,
  REASONING_PROGRESS_SUMMARY,
  WRITING_RESPONSE_PROGRESS_SUMMARY,
  type AgentActivityEntry,
  type AgentActivityState,
  type AgentActivityToolEntry,
} from '@agiworkforce/client-runtime';
import { cn } from '../lib/utils';
import { SourceFaviconStack, sourceSiteHosts } from './SourceFaviconStack';
import {
  LAPSED_STEP_LABEL,
  ToolCallCard,
  deviceWaitOverText,
  type DeviceWaitOver,
  type ToolCallStatus,
} from './ToolCallCard';
import {
  connectRequestFor,
  connectorFailureReason,
  connectorSentence,
  isConnectorStep,
  missingPermissionSummary,
  permissionRequestFor,
  settledActivityStatus,
} from '../lib/activity-status';
import { SCREEN_STEP_ACTIONS, categoryToKind } from '../lib/activity-kinds';
import {
  agiWorkPlanSentence,
  isAgiWorkGoalEntry,
  isAgiWorkPlanOverviewEntry,
  isAgiWorkPlanEntry,
} from '../lib/agi-work-progress';
import { ConnectorConnectCard } from './ConnectorConnectCard';
import { safeExternalHref } from './markdown/citationMarkers';
import { TextWithCode, withoutCodeMarks } from './markdown/InlineCode';
import { connectorNameFromSummary, parseQualifiedConnectorTool } from './connector-step-sentence';
import { stepLabelForPhase } from '../lib/step-label-tense';
import {
  formatElapsedDuration,
  formatWaitingLabel,
  LIVE_COUNTER_AFTER_MS,
  WAITING_ACTIVITY_LABEL,
} from '../lib/thinking-duration';
import { RunningRing, translateUi, translateUiPlural } from '@agiworkforce/ui';
import {
  codeRunDescription,
  fileTaskSummary,
  isNarrationEntry,
  latestStepImages,
  type StepImagesFor,
  STEP_THUMBNAIL_LIMIT,
  stepLabelObject,
  type StepImage,
} from '../lib/activity-step-display';

export { hasOpenApprovalDecision, settledActivityStatus } from '../lib/activity-status';

const ACTIVITY_PAGE_SIZE = 40;
const TOKEN_NUMBER_FORMAT = new Intl.NumberFormat('en-US');
const THINKING_LABEL = WAITING_ACTIVITY_LABEL;
const GENERIC_START_LABEL = THINKING_LABEL;
const STOPPED_RUN_LABEL = 'Stopped';
const GENERIC_START_WINDOW_MS = 1_000;
const LABEL_MIN_DWELL_MS = 1_000;
const THINKING_SETTLE_MS = 1_500;
const RUN_TICK_INTERVAL_MS = 1_000;
const AGI_WORK_MODE: CloudWorkMode = 'agiwork';
const AGI_WORK_RUNNING_PREFIX = 'Working for';
const AGI_WORK_COMPLETED_PREFIX = 'Worked for';
const NO_NOTES: readonly string[] = [];
const NO_REASONING: readonly AgentActivityReasoning[] = [];
const THOUGHT_PREFIX = 'Thought for';
const THOUGHT_FALLBACK_LABEL = 'Thought process';
const LIVE_REASONING_TICKER_CHARS = 120;
const LIVE_REASONING_ELLIPSIS = '…';
const REASONING_PARAGRAPH_BREAK = /\n\s*\n/u;
const REASONING_MARKDOWN_MARKERS = /\*\*|__|`|^#{1,6}\s+/gmu;
const REASONING_WHITESPACE = /\s+/gu;
const REASONING_HEADING = /^(?:#{1,6}\s+\S.*|(\*\*|__)[^\n]+\1)$/u;
const REASONING_SENTENCE = /(?:[^.!?]|[.!?](?=\S))+[.!?]+(?=\s|$)/gu;
const INPUT_WAIT_LABEL = 'Waiting for your input';
const DEVICE_QUESTION_LABEL = 'Waiting for your answer on this computer';
const DEVICE_WORK_LABEL = 'Working on this computer';
const STEP_FAVICON_MAX = 3;
const WRITING_ANNOUNCEMENT = 'Agent working: writing the answer';

export interface AgentActivityTimelineProps {
  activity: AgentActivityState;
  /**
   * The mode the turn was sent in. In Work the collapsed line names the
   * running step beside a live elapsed counter, which is what both leaders show
   * for an autonomous run.
   */
  workMode?: CloudWorkMode;
  className?: string;
  /**
   * False when the surface already tells a screen reader that the user stopped
   * the turn, so the stop is announced once rather than by both.
   */
  announceStopped?: boolean;
  defaultExpanded?: boolean;
  onApprove?: (toolCallId: string) => void;
  onApproveForChat?: (toolCallId: string) => void;
  onReject?: (toolCallId: string) => void;
  onCancel?: (toolCallId: string) => void;
  onResend?: (toolCallId: string) => void;
  isApprovalExpired?: (toolCallId: string) => boolean;
  onRetryTurn?: () => void;
  /**
   * Why this turn failed, in the user's terms. Rendered on the run's own
   * summary line rather than as a second row underneath it, so one failure
   * reads as one row.
   */
  failureReason?: string;
  /** Actions for that failure, rendered beside the summary line. */
  failureActions?: ReactNode;
  /**
   * How many sources the finished answer cites. A search retrieves more than
   * the answer uses, so only the cited count is ever printed as sources; with
   * none given the row names the search without a count.
   */
  sourceCount?: number;
  /** The URLs the finished answer cites, so their favicons come first in a search row. */
  citedSourceUrls?: readonly string[];
  /**
   * The picture a screen step returned, as a data URL, looked up by tool call
   * id. Only the machine that took the shot has one, so every other surface
   * renders the same step without an image rather than a broken one.
   */
  screenshotFor?: (toolCallId: string) => string | undefined;
  onOpenStepImage?: (images: readonly StepImage[], index: number) => void;
  stepImagesFor?: StepImagesFor;
  renderInputRequest?: (entry: AgentActivityToolEntry) => ReactNode;
  /**
   * How the surface asks for a step. A surface that asks in its own way also says below the turn
   * that a request expired, so the step then names its state and offers Resend, and no more.
   */
  renderApprovalRequest?: (toolCallId: string) => ReactNode;
  /** The open request is asked outside this timeline, which then keeps one line. */
  approvalAskedElsewhere?: boolean;
  /** Sits beside that line, for a request the person set aside. */
  approvalAction?: ReactNode;
  /**
   * The connector's own logo for a step, by its server id. Brand assets and the
   * connector catalogue belong to one surface, so they arrive here; a surface
   * that returns nothing keeps the letter badge.
   */
  renderConnectorMark?: (serverId: string) => ReactNode;
  /**
   * What the model said about the work before its tool steps, such as "I'll
   * check your calendar and Gmail for November 23-29". The latest shows under
   * the live status while the run works; all of them head the expanded steps.
   */
  notes?: readonly string[];
  /**
   * The reasoning the model showed for this turn, in order. It folds into this
   * one row: a turn that only reasoned reads "Thought for Ns", and each block
   * opens in place among the steps. Hidden reasoning never arrives here.
   */
  reasoning?: readonly AgentActivityReasoning[];
  answerStarted?: boolean;
  /**
   * The device step this very device is on, from the surface that carries it
   * out. Without it a waiting step is another device's, and is named so.
   */
  deviceStepHere?: DeviceStepHere | null;
  /** Set when nothing waits for the device any more, though the run recorded no end. */
  deviceWaitOver?: DeviceWaitOver | null;
}

export interface DeviceStepHere {
  toolCallId: string;
  /** A question of the operating system is open for the step. */
  asking: boolean;
}

export interface AgentActivityReasoning {
  id: string;
  content: string;
  isStreaming: boolean;
  startedAtMs: number;
  durationSeconds?: number;
}

export function hasCanonicalToolActivity(
  activity: Pick<AgentActivityState, 'entries'> | undefined,
): boolean {
  return activity?.entries.some((entry) => entry.kind === 'tool') ?? false;
}

function isWaitingForInput(activity: Pick<AgentActivityState, 'entries' | 'status'>): boolean {
  return (
    (activity.status === 'paused' || activity.status === 'awaiting-approval') &&
    activity.entries.some((entry) => entry.kind === 'tool' && entry.inputRequest !== undefined)
  );
}

const sayInChat: ToolApprovalSay = (key, english, values) =>
  translateUi('chat', key, english, values);

function stepSummary(entry: Extract<AgentActivityEntry, { summary: string }>): string {
  return connectorSentence(entry, sayInChat) ?? entry.summary;
}

function latestActiveSummary(activity: AgentActivityState): string | undefined {
  for (let index = activity.entries.length - 1; index >= 0; index -= 1) {
    const entry = activity.entries[index];
    if (!entry) continue;
    if (
      (entry.kind === 'tool' || entry.kind === 'progress') &&
      (entry.status === 'running' || entry.status === 'awaiting-approval')
    ) {
      return stepSummary(entry);
    }
  }
  return undefined;
}

/** What a turn waits for while one of its steps is with a device. */
function deviceWaitLabel(
  activity: AgentActivityState,
  here: DeviceStepHere | null | undefined,
  over: DeviceWaitOver | null | undefined,
): string {
  const waiting = activity.entries.filter(
    (entry): entry is AgentActivityToolEntry =>
      entry.kind === 'tool' && entry.status === 'awaiting-device',
  );
  const step = waiting.find((entry) => entry.toolCallId === here?.toolCallId) ?? waiting[0];
  if (over) return deviceWaitOverText(step?.deviceStep?.deviceName, over);
  const summary = step ? stepSummary(step) : '';
  const wait = here
    ? here.asking
      ? DEVICE_QUESTION_LABEL
      : DEVICE_WORK_LABEL
    : `Waiting for ${step?.deviceStep?.deviceName ?? 'your desktop'}`;
  return summary ? `${wait}: ${summary}` : wait;
}

const WEB_SEARCH_COMPLETED_SUMMARY = 'Searched the web';
const WEB_SEARCH_CANCELLED_SUMMARY = 'Search stopped';
const WEB_SEARCH_IN_PROGRESS_PREFIX = 'Searching';
const WEB_SEARCH_RUNNING_SUMMARY = 'Searching the web';

function sourceCountLabel(sourceCount: number): string {
  return translateUiPlural('chat', 'counts.sources', sourceCount, {
    one: '{{count}} source',
    other: '{{count}} sources',
  });
}

function resultCountLabel(resultCount: number): string {
  return translateUiPlural('chat', 'counts.results', resultCount, {
    one: '{{count}} result',
    other: '{{count}} results',
  });
}

function citedFirst<T extends { url: string }>(
  sources: readonly T[],
  citedUrls: ReadonlySet<string>,
): readonly T[] {
  if (citedUrls.size === 0) return sources;
  return [
    ...sources.filter((source) => citedUrls.has(source.url)),
    ...sources.filter((source) => !citedUrls.has(source.url)),
  ];
}

function webSearchCompletedLabel(sourceCount: number): string {
  return sourceCount > 0
    ? `${WEB_SEARCH_COMPLETED_SUMMARY}, ${sourceCountLabel(sourceCount)}`
    : WEB_SEARCH_COMPLETED_SUMMARY;
}

function entrySummary(entry: AgentActivityEntry): string | undefined {
  if (!('summary' in entry) || !entry.summary) return undefined;
  if (entry.kind === 'tool' && entry.category === 'web-search') {
    if (entry.status === 'cancelled') return WEB_SEARCH_CANCELLED_SUMMARY;
    if (entry.status !== 'failed') {
      if (!entry.summary.startsWith(WEB_SEARCH_IN_PROGRESS_PREFIX)) return entry.summary;
      return WEB_SEARCH_COMPLETED_SUMMARY;
    }
  }
  const summary = stepSummary(entry);
  return entry.kind === 'tool' && entry.status === 'completed'
    ? stepLabelForPhase(summary, 'done')
    : summary;
}

function lastSummary(
  activity: AgentActivityState,
  accepts: (entry: AgentActivityEntry) => boolean,
): string | undefined {
  for (let index = activity.entries.length - 1; index >= 0; index -= 1) {
    const entry = activity.entries[index];
    if (!entry || !accepts(entry)) continue;
    const summary = entrySummary(entry);
    if (summary) return summary;
  }
  return undefined;
}

/** What a run that failed says of itself: a step that only waits for a permission is not why. */
function finalSummary(activity: AgentActivityState): string | undefined {
  return lastSummary(
    activity,
    (entry) => entry.kind !== 'tool' || permissionRequestFor(entry) === null,
  );
}

function labelForActivity(
  activity: AgentActivityState,
  answerStarted: boolean,
): string | undefined {
  for (let index = activity.entries.length - 1; index >= 0; index -= 1) {
    const entry = activity.entries[index];
    if (!entry) continue;
    if (
      (entry.kind === 'tool' || entry.kind === 'progress') &&
      (entry.status === 'running' || entry.status === 'awaiting-approval')
    ) {
      if (isLocalPlaceholderActivityEntry(entry)) return undefined;
      if (isNarrationEntry(entry)) continue;
      if (isAnswerEntry(entry, answerStarted)) continue;
      if (entry.kind === 'tool' && entry.category === 'web-search') {
        return entry.summary || WEB_SEARCH_RUNNING_SUMMARY;
      }
      if (isGenerationProgressEntry(entry) && entry.summary === REASONING_PROGRESS_SUMMARY) {
        return THINKING_LABEL;
      }
      return stepLabelForPhase(stepSummary(entry), 'live');
    }
  }
  return undefined;
}

function runningGenerationStartedAtMs(activity: AgentActivityState): number | undefined {
  for (let index = activity.entries.length - 1; index >= 0; index -= 1) {
    const entry = activity.entries[index];
    if (entry && isGenerationProgressEntry(entry) && entry.status === 'running') {
      return entry.startedAtMs;
    }
  }
  return undefined;
}

function lastSettledAtMs(activity: AgentActivityState): number {
  let latest = activity.startedAtMs;
  for (const entry of activity.entries) {
    if ((entry.kind === 'tool' || entry.kind === 'progress') && entry.completedAtMs !== undefined) {
      latest = Math.max(latest, entry.completedAtMs);
    }
  }
  return latest;
}

function liveStepStartedAtMs(
  activity: AgentActivityState,
  answerStarted: boolean,
): number | undefined {
  for (let index = activity.entries.length - 1; index >= 0; index -= 1) {
    const entry = activity.entries[index];
    if (!entry || (entry.kind !== 'tool' && entry.kind !== 'progress')) continue;
    if (entry.status !== 'running') continue;
    if (isLocalPlaceholderActivityEntry(entry) || isAnswerEntry(entry, answerStarted)) {
      return undefined;
    }
    return entry.startedAtMs;
  }
  return undefined;
}

function isWritingResponseEntry(entry: AgentActivityEntry): boolean {
  return isGenerationProgressEntry(entry) && entry.summary !== REASONING_PROGRESS_SUMMARY;
}

function isAnswerEntry(entry: AgentActivityEntry, answerStarted: boolean): boolean {
  return isWritingResponseEntry(entry) || (answerStarted && isGenerationProgressEntry(entry));
}

/** The answer itself is streaming: the steps are over and the text is the progress. */
function isWritingResponse(activity: AgentActivityState, answerStarted: boolean): boolean {
  for (let index = activity.entries.length - 1; index >= 0; index -= 1) {
    const entry = activity.entries[index];
    if (!entry || (entry.kind !== 'tool' && entry.kind !== 'progress')) continue;
    if (entry.status !== 'running' && entry.status !== 'awaiting-approval') continue;
    return isAnswerEntry(entry, answerStarted);
  }
  return false;
}

function hasOnlyAnswerProgress(entries: readonly AgentActivityEntry[]): boolean {
  return (
    entries.some(isWritingResponseEntry) &&
    entries.every(
      (entry) => isLocalPlaceholderActivityEntry(entry) || isWritingResponseEntry(entry),
    )
  );
}

function didAnyStepSucceed(activity: AgentActivityState): boolean {
  return activity.entries.some((entry) => entry.kind === 'tool' && entry.status === 'completed');
}

function isWebOnlyRun(entries: readonly AgentActivityEntry[]): boolean {
  const toolEntries = entries.filter(
    (entry): entry is AgentActivityToolEntry => entry.kind === 'tool',
  );
  return (
    toolEntries.length > 0 &&
    toolEntries.every((entry) => entry.category === 'web-search' || isWebFetchStep(entry))
  );
}

function isSearchOnlyRun(entries: readonly AgentActivityEntry[]): boolean {
  const toolEntries = entries.filter(
    (entry): entry is AgentActivityToolEntry => entry.kind === 'tool',
  );
  return toolEntries.length > 0 && toolEntries.every((entry) => entry.category === 'web-search');
}

export { formatWaitingLabel };

export function WaitingActivityLabel({
  label,
  startedAtMs,
}: {
  label: string;
  startedAtMs: number;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <>{formatWaitingLabel(label, startedAtMs, nowMs)}</>;
}

function formatRunDuration(activity: AgentActivityState): string {
  return formatElapsedDuration(
    activity.startedAtMs,
    activity.completedAtMs ?? activity.updatedAtMs,
  );
}

/**
 * True when this entry adds nothing the collapsed line has not already said.
 * Only applies to a lone progress entry: with more than one row the sequence
 * itself is information, and a tool row always carries its own detail.
 */
function restatesSummary(entry: AgentActivityEntry, totalRows: number, summary: string): boolean {
  if (totalRows > 1) return false;
  if (entry.kind !== 'progress') return false;
  return entry.summary === summary;
}

/**
 * A step that asks for three execution tools at once gets three identical "not
 * available" results, and three rows saying the same sentence is noise, not
 * information. One notice per distinct sentence per run; the tools that ran are
 * untouched.
 */
function dedupeUnavailableNotices(entries: AgentActivityEntry[]): AgentActivityEntry[] {
  const seen = new Set<string>();
  return entries.filter((entry) => {
    if (entry.kind !== 'tool' || !entry.unavailable) return true;
    if (seen.has(entry.summary)) return false;
    seen.add(entry.summary);
    return true;
  });
}

/** Two calls that miss the same app's permission ask for one thing, so one of them is shown. */
function withoutRepeatedPermissionRequests(entries: AgentActivityEntry[]): AgentActivityEntry[] {
  const seen = new Set<string>();
  return entries.filter((entry) => {
    const request = entry.kind === 'tool' ? permissionRequestFor(entry) : null;
    if (!request) return true;
    if (seen.has(request.connectorId)) return false;
    seen.add(request.connectorId);
    return true;
  });
}

function recoveredFailures(entries: readonly AgentActivityEntry[]): ReadonlySet<string> {
  const recovered = new Set<string>();
  const succeededLater = new Set<string>();
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index];
    if (entry?.kind !== 'tool') continue;
    if (entry.status === 'completed') succeededLater.add(entry.name);
    else if (entry.status === 'failed' && !entry.unavailable && succeededLater.has(entry.name)) {
      recovered.add(entry.id);
    }
  }
  return recovered;
}

function liveNarration(activity: AgentActivityState): string | undefined {
  const last = activity.entries[activity.entries.length - 1];
  return last?.kind === 'progress' &&
    (last.status === 'running' || last.status === 'completed') &&
    isNarrationEntry(last)
    ? last.summary
    : undefined;
}

/**
 * With a failure reason on the run's own line, the placeholder that only says
 * the response failed and the error row that repeats the reason are the same
 * failure printed again under it.
 */
function restatesFailure(entry: AgentActivityEntry, failureReason: string | undefined): boolean {
  if (!failureReason) return false;
  if (entry.kind === 'error') {
    const message = entry.message.trim();
    return message.length > 0 && failureReason.includes(message);
  }
  return isLocalPlaceholderActivityEntry(entry);
}

function hasReportableWork(entries: readonly AgentActivityEntry[]): boolean {
  return entries.some(
    (entry) => !isLocalPlaceholderActivityEntry(entry) && !isWritingResponseEntry(entry),
  );
}

function distinctCompletedToolSummary(activity: AgentActivityState): string | undefined {
  for (let index = activity.entries.length - 1; index >= 0; index -= 1) {
    const entry = activity.entries[index];
    if (!entry || entry.kind !== 'tool' || !entry.summary) continue;
    if (
      entry.category === 'web-search' &&
      entry.summary.startsWith(WEB_SEARCH_IN_PROGRESS_PREFIX)
    ) {
      return undefined;
    }
    return entry.status === 'completed' ? stepLabelForPhase(entry.summary, 'done') : entry.summary;
  }
  return undefined;
}

/**
 * A run the user stopped is described by the work it actually did, never by the
 * placeholder that stood in while it was starting. `finishAgentActivityLocally`
 * marks that placeholder cancelled rather than removing it, so the last entry
 * with a summary is "Preparing", and reading it back said a stopped turn was
 * still getting ready.
 */
function cancelledSummary(activity: AgentActivityState): string | undefined {
  return lastSummary(activity, (entry) => !isLocalPlaceholderActivityEntry(entry));
}

function collapsedCompletionSummary(
  activity: AgentActivityState,
  turnSourceCount?: number,
): string {
  if (isSearchOnlyRun(activity.entries)) {
    return distinctCompletedToolSummary(activity) ?? webSearchCompletedLabel(turnSourceCount ?? 0);
  }
  return fileTaskSummary(activity) ?? `${AGI_WORK_COMPLETED_PREFIX} ${formatRunDuration(activity)}`;
}

export function buildAgentActivitySummary(
  activity: AgentActivityState,
  nowMs: number,
  workMode?: CloudWorkMode,
  turnSourceCount?: number,
  answerStarted = false,
  deviceStepHere?: DeviceStepHere | null,
  deviceWaitOver?: DeviceWaitOver | null,
): string {
  const isAgiWork = workMode === AGI_WORK_MODE;
  const active = latestActiveSummary(activity);
  const status = settledActivityStatus(activity);
  if (isWaitingForInput(activity)) {
    return active ? `${INPUT_WAIT_LABEL}: ${active}` : INPUT_WAIT_LABEL;
  }
  if (status === 'awaiting-approval') {
    return translateUi('chat', 'question.waiting', 'Waiting for your answer');
  }
  if (status === 'awaiting-device') {
    return deviceWaitLabel(activity, deviceStepHere, deviceWaitOver);
  }
  if (status === 'paused') return active ?? 'Paused';
  if (status === 'failed') return finalSummary(activity) ?? 'Failed';
  if (status === 'partial') {
    if (answerStarted && didAnyStepSucceed(activity)) {
      return isWebOnlyRun(activity.entries)
        ? webSearchCompletedLabel(turnSourceCount ?? 0)
        : `${AGI_WORK_COMPLETED_PREFIX} ${formatRunDuration(activity)}`;
    }
    return finalSummary(activity) ?? 'Finished with errors';
  }
  if (status === 'cancelled') {
    const stoppedAt = cancelledSummary(activity);
    if (!stoppedAt) return STOPPED_RUN_LABEL;
    return /\bstopped\b/i.test(stoppedAt)
      ? stoppedAt
      : `${STOPPED_RUN_LABEL}${TRACE_QUERY_SEPARATOR}${stoppedAt}`;
  }
  if (status === 'completed') {
    const missingPermission = missingPermissionSummary(activity, sayInChat);
    if (missingPermission) return missingPermission;
    return isAgiWork
      ? `${AGI_WORK_COMPLETED_PREFIX} ${formatRunDuration(activity)}`
      : collapsedCompletionSummary(activity, turnSourceCount);
  }
  if (isAgiWork) {
    const currentStep = labelForActivity(activity, answerStarted);
    if (currentStep) {
      return `${currentStep}, ${formatElapsedDuration(activity.startedAtMs, nowMs)}`;
    }
    return `${AGI_WORK_RUNNING_PREFIX} ${formatElapsedDuration(activity.startedAtMs, nowMs)}`;
  }
  const narrating = liveNarration(activity);
  if (narrating) return narrating;
  const liveLabel = labelForActivity(activity, answerStarted);
  const withinGenericWindow = nowMs - activity.startedAtMs < GENERIC_START_WINDOW_MS;
  if ((answerStarted || !withinGenericWindow) && isWritingResponse(activity, answerStarted)) {
    return isSearchOnlyRun(activity.entries)
      ? collapsedCompletionSummary(activity, turnSourceCount)
      : WRITING_RESPONSE_PROGRESS_SUMMARY;
  }
  if (withinGenericWindow || liveLabel === undefined) return GENERIC_START_LABEL;
  return liveLabel;
}

function buildAgentActivityAnnouncement(
  activity: AgentActivityState,
  summary: string,
  announceStopped: boolean,
  answerStarted: boolean,
  deviceStepHere: DeviceStepHere | null | undefined,
  deviceWaitOver: DeviceWaitOver | null | undefined,
): string {
  const active = latestActiveSummary(activity);
  const status = settledActivityStatus(activity);
  if (isWaitingForInput(activity)) {
    return active ? `${INPUT_WAIT_LABEL}: ${active}` : INPUT_WAIT_LABEL;
  }
  if (status === 'awaiting-approval') {
    return active ? `Approval needed: ${active}` : 'Approval needed';
  }
  if (status === 'awaiting-device') {
    return deviceWaitLabel(activity, deviceStepHere, deviceWaitOver);
  }
  if (status === 'paused') return 'Agent activity paused';
  if (status === 'failed') return 'Agent activity failed';
  if (status === 'partial') return 'Agent activity finished with errors';
  if (status === 'cancelled') return announceStopped ? 'Agent activity stopped' : '';
  if (status === 'completed') {
    return missingPermissionSummary(activity, sayInChat) ?? 'Agent activity completed';
  }
  return isWritingResponse(activity, answerStarted)
    ? WRITING_ANNOUNCEMENT
    : `Agent working: ${summary}`;
}

function toToolStatus(entry: AgentActivityToolEntry): ToolCallStatus {
  switch (entry.status) {
    case 'completed':
      return 'complete';
    case 'failed':
      return 'error';
    case 'awaiting-approval':
      return 'awaiting_approval';
    case 'awaiting-device':
      return 'awaiting_device';
    case 'cancelled':
      return 'cancelled';
    case 'running':
      return 'running';
    case 'pending':
      return 'pending';
  }
}

function connectorInitial(entry: AgentActivityToolEntry): string | undefined {
  const fromSummary = connectorNameFromSummary(entry.summary)
    ?.match(/[\p{L}\p{N}]/u)?.[0]
    ?.toUpperCase();
  if (fromSummary) return fromSummary;
  if (!/^mcp__/i.test(entry.name)) return undefined;
  const serverId = entry.name.slice('mcp__'.length).split('__')[0];
  if (!serverId || /^custom-/i.test(serverId)) return undefined;
  return serverId[0]?.toUpperCase();
}

/**
 * What a computer-use step did, in the words a person watching it would use.
 * Built from the step's own arguments rather than its result text, because the
 * arguments are what the user is being asked to trust.
 */
function screenStepAction(entry: AgentActivityToolEntry): string | null {
  const describe = SCREEN_STEP_ACTIONS[entry.name];
  if (!describe) return null;
  const input = asRecord(entry.input) ?? {};
  return describe(input);
}

function ComputerUseStepCard({
  action,
  screenshot,
  deviceName,
}: {
  action: string | null;
  screenshot: string | undefined;
  deviceName: string | undefined;
}) {
  return (
    <div
      className="mt-1.5 overflow-hidden rounded-lg border border-border bg-card"
      data-testid="computer-use-step"
    >
      {action ? (
        <p className="flex flex-wrap items-center gap-x-2 px-3 py-1.5 text-xs text-muted-foreground">
          <span className="min-w-0 break-words text-foreground">{action}</span>
          {deviceName ? <span>on {deviceName}</span> : null}
        </p>
      ) : null}
      {screenshot ? (
        <img
          src={screenshot}
          alt={action ? `Screen after: ${action}` : 'Screen capture from this step'}
          data-testid="computer-use-screenshot"
          className="block max-h-80 w-full border-t border-border object-contain"
        />
      ) : null}
    </div>
  );
}

function StepThumbnails({
  images,
  onOpen,
  className,
}: {
  images: readonly StepImage[];
  onOpen?: (images: readonly StepImage[], index: number) => void;
  className?: string;
}) {
  return (
    <span
      data-testid="step-thumbnails"
      className={cn('flex shrink-0 items-center gap-1', className)}
    >
      {images.map((image, index) => {
        const picture = (
          <img
            src={image.src}
            alt={image.alt}
            className="block h-6 w-9 rounded-sm border border-[var(--chat-border)] object-cover"
          />
        );
        return onOpen ? (
          <button
            key={`${image.src}-${index}`}
            type="button"
            aria-label={`Open ${image.alt}`}
            onClick={() => onOpen(images, index)}
            className="touch-manipulation rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
          >
            {picture}
          </button>
        ) : (
          <span key={`${image.src}-${index}`}>{picture}</span>
        );
      })}
    </span>
  );
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (value == null) return undefined;
  if (typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return { input: value };
}

function asResult(value: unknown): string | undefined {
  if (value == null) return undefined;
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

const TRACE_QUERY_SEPARATOR = ', ';

/**
 * A row names the step in the tense of its state; what it searched or read
 * stays in the step's own details, so the trace reads as a list of actions.
 */
function traceRowName(entry: AgentActivityToolEntry, finished: boolean): string {
  if (codeRunDescription(entry) && entry.status !== 'failed') return stepSummary(entry);
  const fetchedHost = webFetchHost(entry);
  const summary = fetchedHost ? `${WEB_FETCH_LIVE_VERB} ${fetchedHost}` : stepSummary(entry);
  if (entry.status === 'failed' || entry.status === 'cancelled') return stepSummary(entry);
  if (!finished) return stepLabelForPhase(summary, 'live');
  if (entry.category === 'web-search' && summary.startsWith(WEB_SEARCH_RUNNING_SUMMARY)) {
    return WEB_SEARCH_COMPLETED_SUMMARY;
  }
  return stepLabelForPhase(summary, 'done');
}

const WEB_FETCH_TOOL_NAMES = new Set(['web_fetch', 'url_fetch', 'fetch_url']);
const WEB_FETCH_LIVE_VERB = 'Reading';

function isWebFetchStep(entry: AgentActivityToolEntry): boolean {
  return entry.category === 'web-fetch' || WEB_FETCH_TOOL_NAMES.has(entry.name);
}

function webFetchUrl(entry: AgentActivityToolEntry): string | undefined {
  if (!isWebFetchStep(entry)) return undefined;
  const input = asRecord(entry.input);
  for (const candidate of [input?.['url'], entry.query]) {
    if (typeof candidate !== 'string') continue;
    const href = safeExternalHref(candidate);
    if (href) return href;
  }
  return undefined;
}

function webFetchHost(entry: AgentActivityToolEntry): string | undefined {
  const url = webFetchUrl(entry);
  return url ? sourceSiteHosts([{ url }], 1)[0] : undefined;
}

function webStepSources(entry: AgentActivityToolEntry): readonly { url: string }[] | undefined {
  if (entry.category === 'web-search') {
    return entry.sources && entry.sources.length > 0 ? entry.sources : undefined;
  }
  const url = webFetchUrl(entry);
  return url ? [{ url }] : undefined;
}

function traceRowArgs(entry: AgentActivityToolEntry): Record<string, unknown> | undefined {
  const input = asRecord(entry.input);
  if (input) return input;
  const query = entry.query?.trim();
  return query ? { query } : undefined;
}

const QUIET_ROW = 'py-0.5 text-muted-foreground';

function SourcesRow({ entry }: { entry: Extract<AgentActivityEntry, { kind: 'sources' }> }) {
  const [open, setOpen] = useState(false);
  const label = `Found ${resultCountLabel(entry.sources.length)}`;
  const query = entry.query?.trim();
  if (!query) return <p className={QUIET_ROW}>{label}</p>;
  const bodyId = `sources-${entry.id}`;
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? bodyId : undefined}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex min-w-0 max-w-full touch-manipulation items-center gap-1 rounded-md py-0.5 text-start text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
      >
        <span className="min-w-0 truncate">{label}</span>
        <ChevronRight
          className={cn(
            'h-4 w-4 shrink-0 transition-transform duration-quick motion-reduce:transition-none',
            open && 'rotate-90',
          )}
          aria-hidden="true"
        />
      </button>
      {open ? (
        <p id={bodyId} className="mt-1 break-words text-sm text-muted-foreground">
          {query}
        </p>
      ) : null}
    </div>
  );
}

function ProgressRow({ entry }: { entry: Extract<AgentActivityEntry, { kind: 'progress' }> }) {
  const failed = entry.status === 'failed';
  const label =
    entry.status === 'completed' ? stepLabelForPhase(entry.summary, 'done') : entry.summary;
  return (
    <div className={QUIET_ROW}>
      <p
        className={cn(
          'break-words',
          failed && 'text-danger-text',
          entry.status === 'running' && 'chat-activity-shimmer',
        )}
      >
        {label}
      </p>
      {entry.detail && (
        <details className="mt-1 text-sm">
          <summary className="cursor-pointer select-none rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11">
            Show more
          </summary>
          <p className="mt-1 whitespace-pre-wrap break-words leading-relaxed">{entry.detail}</p>
        </details>
      )}
    </div>
  );
}

function StaticRow({
  entry,
  images,
  onOpenImage,
}: {
  entry: Exclude<AgentActivityEntry, { kind: 'tool' | 'progress' }>;
  images?: readonly StepImage[];
  onOpenImage?: (images: readonly StepImage[], index: number) => void;
}) {
  if (entry.kind === 'sources') {
    return <SourcesRow entry={entry} />;
  }

  if (entry.kind === 'artifact') {
    const href = safeLinkTarget(entry.uri);
    const label = (
      <>
        <span className="truncate">{entry.name}</span>
        {href && <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />}
      </>
    );
    return (
      <p className={cn(QUIET_ROW, 'flex min-w-0 items-center gap-1')}>
        <span className="shrink-0">Shared</span>
        {href ? (
          <a
            href={href}
            className="flex min-w-0 touch-manipulation items-center gap-1 rounded-sm text-[color:var(--chat-text-primary)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {label}
          </a>
        ) : (
          <span className="flex min-w-0 items-center gap-1 text-[color:var(--chat-text-primary)]">
            {label}
          </span>
        )}
        {images && images.length > 0 ? (
          <StepThumbnails
            images={images.slice(0, STEP_THUMBNAIL_LIMIT)}
            onOpen={onOpenImage}
            className="ms-auto"
          />
        ) : null}
      </p>
    );
  }

  if (entry.kind === 'context') {
    return (
      <div className={QUIET_ROW}>
        <p>{entry.summary}</p>
        {entry.beforeTokens !== undefined && entry.afterTokens !== undefined && (
          <p className="mt-0.5 text-caption">
            {TOKEN_NUMBER_FORMAT.format(entry.beforeTokens)} to{' '}
            {TOKEN_NUMBER_FORMAT.format(entry.afterTokens)} tokens
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={QUIET_ROW}>
      <p className="break-words text-danger-text">{entry.message}</p>
      {entry.retryable && <p className="mt-0.5 text-caption">Retry available</p>}
    </div>
  );
}

function thoughtLabel(blocks: readonly AgentActivityReasoning[]): string {
  let seconds = 0;
  for (const block of blocks) {
    if (block.durationSeconds === undefined) return THOUGHT_FALLBACK_LABEL;
    seconds += block.durationSeconds;
  }
  return `${THOUGHT_PREFIX} ${formatElapsedDuration(0, seconds * 1000)}`;
}

function entryStartedAtMs(entry: AgentActivityEntry): number | undefined {
  if ('startedAtMs' in entry && typeof entry.startedAtMs === 'number') return entry.startedAtMs;
  if ('emittedAtMs' in entry && typeof entry.emittedAtMs === 'number') return entry.emittedAtMs;
  return undefined;
}

function joinReasoning(
  first: AgentActivityReasoning,
  next: AgentActivityReasoning,
): AgentActivityReasoning {
  const durationSeconds =
    first.durationSeconds !== undefined && next.durationSeconds !== undefined
      ? first.durationSeconds + next.durationSeconds
      : undefined;
  return {
    id: first.id,
    content: `${first.content}\n\n${next.content}`,
    isStreaming: next.isStreaming,
    startedAtMs: first.startedAtMs,
    ...(durationSeconds === undefined ? {} : { durationSeconds }),
  };
}

/**
 * Puts each reasoning block before the first step that started after it, so
 * thinking and steps read in the order they happened. Blocks with no step
 * between them read as one.
 */
function placeReasoning(
  blocks: readonly AgentActivityReasoning[],
  entries: readonly AgentActivityEntry[],
): Map<number, AgentActivityReasoning> {
  const slots = new Map<number, AgentActivityReasoning>();
  for (const block of blocks) {
    let slot = entries.findIndex((entry) => {
      const startedAt = entryStartedAtMs(entry);
      return startedAt !== undefined && startedAt >= block.startedAtMs;
    });
    if (slot < 0) slot = entries.length;
    const held = slots.get(slot);
    slots.set(slot, held ? joinReasoning(held, block) : block);
  }
  return slots;
}

function plainReasoning(text: string): string {
  return text.replace(REASONING_MARKDOWN_MARKERS, '').replace(REASONING_WHITESPACE, ' ').trim();
}

/**
 * The one line shown under "Thinking" while the model thinks, as Claude shows
 * a short ticker rather than the thought itself: the latest heading the model
 * gave its thinking, or else the latest finished sentence. The full text opens
 * only when the reader asks for it.
 */
export function liveReasoningExcerpt(content: string): string {
  const paragraphs = content
    .split(REASONING_PARAGRAPH_BREAK)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  const heading = [...paragraphs].reverse().find((paragraph) => REASONING_HEADING.test(paragraph));
  const latest = plainReasoning(paragraphs[paragraphs.length - 1] ?? '');
  const sentences = latest.match(REASONING_SENTENCE);
  const line = heading
    ? plainReasoning(heading)
    : (sentences?.[sentences.length - 1]?.trim() ?? latest);
  if (line.length <= LIVE_REASONING_TICKER_CHARS) return line;
  const cut = line.slice(0, LIVE_REASONING_TICKER_CHARS);
  const wordEnd = cut.lastIndexOf(' ');
  return `${(wordEnd > 0 ? cut.slice(0, wordEnd) : cut).trimEnd()}${LIVE_REASONING_ELLIPSIS}`;
}

function LiveReasoning({ content }: { content: string }) {
  const excerpt = liveReasoningExcerpt(content);
  if (!excerpt) return null;
  return (
    <p
      data-testid="activity-live-reasoning"
      className="mb-1 truncate text-sm text-muted-foreground"
    >
      {excerpt}
    </p>
  );
}

function ReasoningRow({ block }: { block: AgentActivityReasoning }) {
  const [open, setOpen] = useState(false);
  const label = block.isStreaming ? THINKING_LABEL : thoughtLabel([block]);
  const bodyId = `reasoning-${block.id}`;
  return (
    <div data-testid="activity-reasoning">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? bodyId : undefined}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex min-w-0 max-w-full touch-manipulation items-center gap-1 rounded-md py-0.5 text-start text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
      >
        <span className={cn('min-w-0 truncate', block.isStreaming && 'chat-activity-shimmer')}>
          {label}
        </span>
        <ChevronRight
          className={cn(
            'h-4 w-4 shrink-0 transition-transform duration-quick motion-reduce:transition-none',
            open && 'rotate-90',
          )}
          aria-hidden="true"
        />
      </button>
      {open ? (
        <p
          id={bodyId}
          className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground"
        >
          {block.content}
        </p>
      ) : block.isStreaming ? (
        <LiveReasoning content={block.content} />
      ) : null}
    </div>
  );
}

function useGenericStartWindowExpiry(
  startedAtMs: number,
  status: AgentActivityState['status'],
  setNowMs: (nowMs: number) => void,
): void {
  useEffect(() => {
    if (status !== 'running') return;
    const remaining = GENERIC_START_WINDOW_MS - (Date.now() - startedAtMs);
    if (remaining <= 0) return;
    const timer = setTimeout(() => setNowMs(Date.now()), remaining);
    return () => clearTimeout(timer);
  }, [startedAtMs, status, setNowMs]);
}

function useHeldRunningSummary(
  turnId: string,
  isRunningPhase: boolean,
  bypassHold: boolean,
  rawSummary: string,
): string {
  const [committed, setCommitted] = useState(rawSummary);
  const committedRef = useRef(rawSummary);
  const committedAtRef = useRef(Date.now());
  const turnIdRef = useRef(turnId);

  useEffect(() => {
    const commit = () => {
      if (committedRef.current !== rawSummary) committedAtRef.current = Date.now();
      committedRef.current = rawSummary;
      setCommitted(rawSummary);
    };
    const turnChanged = turnIdRef.current !== turnId;
    turnIdRef.current = turnId;
    if (turnChanged || !isRunningPhase || bypassHold) {
      commit();
      return;
    }
    if (rawSummary === committedRef.current) return;
    const dwellRemaining = LABEL_MIN_DWELL_MS - (Date.now() - committedAtRef.current);
    const remaining =
      rawSummary === THINKING_LABEL && committedRef.current !== THINKING_LABEL
        ? Math.max(dwellRemaining, THINKING_SETTLE_MS)
        : dwellRemaining;
    if (remaining <= 0) {
      commit();
      return;
    }
    const timer = setTimeout(commit, remaining);
    return () => clearTimeout(timer);
  }, [turnId, rawSummary, isRunningPhase, bypassHold]);

  return isRunningPhase && !bypassHold ? committed : rawSummary;
}

export function AgentActivityTimeline({
  activity: activityWithBackgroundTasks,
  workMode,
  className,
  announceStopped = true,
  defaultExpanded = false,
  onApprove,
  onApproveForChat,
  onReject,
  onCancel,
  onResend,
  isApprovalExpired,
  onRetryTurn,
  failureReason,
  failureActions,
  screenshotFor,
  onOpenStepImage,
  stepImagesFor,
  renderInputRequest,
  renderApprovalRequest,
  approvalAskedElsewhere = false,
  approvalAction,
  renderConnectorMark,
  sourceCount,
  citedSourceUrls,
  notes = NO_NOTES,
  reasoning = NO_REASONING,
  answerStarted = false,
  deviceStepHere,
  deviceWaitOver,
}: AgentActivityTimelineProps) {
  // A background task's row only says what the turn saw; BackgroundTaskRows
  // shows its real state, so the turn's own steps and summary leave it out.
  const activity = useMemo(
    () =>
      activityWithBackgroundTasks.entries.some(isBackgroundTaskActivityEntry)
        ? {
            ...activityWithBackgroundTasks,
            entries: activityWithBackgroundTasks.entries.filter(
              (entry) => !isBackgroundTaskActivityEntry(entry),
            ),
          }
        : activityWithBackgroundTasks,
    [activityWithBackgroundTasks],
  );
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [userForcedClosed, setUserForcedClosed] = useState(false);
  const [entryVisibility, setEntryVisibility] = useState(() => ({
    turnId: activity.turnId,
    count: ACTIVITY_PAGE_SIZE,
  }));

  const isAgiWork = workMode === AGI_WORK_MODE;
  const settledStatus = settledActivityStatus(activity);
  const waitingForInput = isWaitingForInput(activity);
  const lapsedStep = isApprovalExpired
    ? activity.entries.find(
        (entry): entry is AgentActivityToolEntry =>
          entry.kind === 'tool' &&
          entry.status === 'awaiting-approval' &&
          entry.inputRequest === undefined &&
          isApprovalExpired(entry.toolCallId),
      )
    : undefined;
  const approvalLapsed = settledStatus === 'awaiting-approval' && lapsedStep !== undefined;
  const isActive =
    settledStatus === 'running' ||
    settledStatus === 'awaiting-approval' ||
    (settledStatus === 'awaiting-device' && !deviceWaitOver) ||
    waitingForInput;
  const hasConnectRequest = useMemo(
    () => activity.entries.some((e) => e.kind === 'tool' && connectRequestFor(e) !== null),
    [activity.entries],
  );
  const isStreamingCollapsed =
    !isAgiWork &&
    settledStatus === 'running' &&
    isSearchOnlyRun(activity.entries) &&
    !hasConnectRequest;
  const isOpen = userForcedClosed
    ? false
    : !isStreamingCollapsed &&
      ((settledStatus === 'awaiting-approval' && !approvalAskedElsewhere) ||
        waitingForInput ||
        hasConnectRequest ||
        expanded);

  const prevActive = useRef(isActive);
  useEffect(() => {
    if (prevActive.current && !isActive) {
      setUserForcedClosed(false);
      setExpanded(false);
    }
    prevActive.current = isActive;
  }, [isActive]);

  // A streaming trace folds and replaces rows as events arrive, and every time
  // it got shorter the turn above it moved. The container keeps the tallest
  // height it has reached for as long as the run is live, so rows can arrive
  // and fold without the message above them shifting. Measured after every
  // render and only ever raised, which converges: once the floor matches the
  // content, the measurement stops changing.
  // A lapsed request is the end of the run: nothing arrives any more, and a held
  // height would stay as a hole under a step the person folds.
  const holdsHeight = isActive && !approvalLapsed && isOpen;
  const rowsRef = useRef<HTMLDivElement>(null);
  const reservedTurnRef = useRef(activity.turnId);
  const [reservedRowsHeight, setReservedRowsHeight] = useState(0);
  useEffect(() => {
    if (reservedTurnRef.current !== activity.turnId) {
      reservedTurnRef.current = activity.turnId;
      setReservedRowsHeight(0);
    }
  }, [activity.turnId]);
  useEffect(() => {
    if (!holdsHeight) {
      setReservedRowsHeight((current) => (current === 0 ? current : 0));
      return;
    }
    const node = rowsRef.current;
    if (!node) return;
    const raiseFloor = () => {
      const measured = node.offsetHeight;
      setReservedRowsHeight((current) => (measured > current ? measured : current));
    };
    raiseFloor();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(raiseFloor);
    observer.observe(node);
    return () => observer.disconnect();
  }, [activity.turnId, holdsHeight]);

  const handleToggle = () => {
    if (isStreamingCollapsed) return;
    if (isOpen) {
      if (isActive) setUserForcedClosed(true);
      else setExpanded(false);
    } else {
      setUserForcedClosed(false);
      setExpanded(true);
    }
  };

  const isReasoning =
    !answerStarted &&
    activity.entries.some(
      (entry) =>
        isGenerationProgressEntry(entry) &&
        entry.status === 'running' &&
        entry.summary === REASONING_PROGRESS_SUMMARY,
    );
  // The Work counter has to advance every second on its own; a run that
  // emits no events for a minute would otherwise freeze at the last render.
  const writingResponse =
    activity.status === 'running' && isWritingResponse(activity, answerStarted);
  const ticksLive = activity.status === 'running';
  const narrating =
    activity.status === 'running' && !isAgiWork && liveNarration(activity) !== undefined;
  const summaryCountsItself =
    writingResponse || narrating || (isAgiWork && activity.status === 'running');
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!ticksLive) return;
    const id = setInterval(() => setNowMs(Date.now()), RUN_TICK_INTERVAL_MS);
    return () => clearInterval(id);
  }, [ticksLive]);
  useGenericStartWindowExpiry(activity.startedAtMs, activity.status, setNowMs);

  const citedUrlSet = useMemo(() => new Set(citedSourceUrls ?? []), [citedSourceUrls]);
  const recoveredFailureIds = useMemo(
    () => recoveredFailures(activity.entries),
    [activity.entries],
  );
  const headerImages = useMemo(
    () => latestStepImages(activity.entries, stepImagesFor),
    [activity.entries, stepImagesFor],
  );
  const rawSummary = useMemo(
    () =>
      buildAgentActivitySummary(
        activity,
        nowMs,
        workMode,
        sourceCount,
        answerStarted,
        deviceStepHere,
        deviceWaitOver,
      ),
    [activity, nowMs, workMode, sourceCount, answerStarted, deviceStepHere, deviceWaitOver],
  );
  const shownReasoning = useMemo(
    () => reasoning.filter((block) => block.content.trim().length > 0),
    [reasoning],
  );
  const liveReasoningBlock =
    !answerStarted && settledStatus === 'running'
      ? shownReasoning.filter((block) => block.isStreaming).pop()
      : undefined;
  const carriedOutHere = Boolean(deviceStepHere && !deviceStepHere.asking);
  const thoughtOnly =
    !isAgiWork &&
    !isReasoning &&
    shownReasoning.length > 0 &&
    !hasReportableWork(activity.entries) &&
    (settledStatus === 'completed' || settledStatus === 'running' || settledStatus === 'cancelled');
  const thoughtSummary = thoughtOnly
    ? settledStatus === 'cancelled'
      ? `${STOPPED_RUN_LABEL}${TRACE_QUERY_SEPARATOR}${thoughtLabel(shownReasoning)}`
      : thoughtLabel(shownReasoning)
    : undefined;
  const heldSummary = useHeldRunningSummary(
    activity.turnId,
    activity.status === 'running',
    summaryCountsItself,
    rawSummary,
  );
  const summary =
    thoughtSummary ??
    (approvalLapsed && lapsedStep ? `${LAPSED_STEP_LABEL}: ${lapsedStep.summary}` : heldSummary);
  const planSentence = useMemo(
    () => (isAgiWork ? agiWorkPlanSentence(activity.entries) : undefined),
    [isAgiWork, activity.entries],
  );
  // A failure gets ONE row. The reason rides on the run's own summary line and
  // the actions sit beside it, so the transcript never carries a status row and
  // a separate reason line saying the same thing twice.
  const unavailableToolExplainsFailure = activity.entries.some(
    (entry) =>
      entry.kind === 'tool' &&
      entry.status === 'failed' &&
      entry.unavailable === true &&
      entry.summary === summary,
  );
  const failedToolStepNamesSummary = activity.entries.some(
    (entry) => entry.kind === 'tool' && entry.status === 'failed' && entry.summary === summary,
  );
  const failureLead =
    failureReason && !unavailableToolExplainsFailure
      ? failedToolStepNamesSummary
        ? `${summary}: ${failureReason}`
        : failureReason
      : summary;
  const spokenLead = narrating ? withoutCodeMarks(failureLead) : failureLead;
  const announcement = approvalLapsed
    ? summary
    : buildAgentActivityAnnouncement(
        activity,
        spokenLead,
        announceStopped,
        answerStarted,
        deviceStepHere,
        deviceWaitOver,
      );
  // The first plan step renders as the plan line above the rows, so the row it
  // would otherwise occupy is dropped rather than printed twice. The goal
  // entry's summary is the run's own restatement of the user's prompt, shown
  // in the collapsed summary and the transcript above; a row here would only
  // echo it back.
  const planLineEntryIndex = planSentence ? activity.entries.findIndex(isAgiWorkPlanEntry) : -1;
  const rowEntries = activity.entries.filter(
    (entry, index) =>
      index !== planLineEntryIndex &&
      !restatesFailure(entry, failureReason) &&
      !recoveredFailureIds.has(entry.id) &&
      !isAgiWorkGoalEntry(entry) &&
      !isAgiWorkPlanOverviewEntry(entry) &&
      !isToolDraftActivityEntry(entry) &&
      !isWritingResponseEntry(entry),
  );
  const visibleEntryCount =
    entryVisibility.turnId === activity.turnId ? entryVisibility.count : ACTIVITY_PAGE_SIZE;
  const hiddenEntryCount = Math.max(0, rowEntries.length - visibleEntryCount);
  // A child row that only restates the summary above it is not a step. The
  // collapsed line is derived from the latest entry, so a run with one entry
  // printed the same sentence twice, once as the header and once beneath it.
  const visibleEntries = withoutRepeatedPermissionRequests(
    dedupeUnavailableNotices(
      rowEntries
        .slice(hiddenEntryCount)
        .filter((entry) => !restatesSummary(entry, rowEntries.length, summary)),
    ),
  );
  const expandable =
    visibleEntries.length > 0 ||
    hiddenEntryCount > 0 ||
    notes.length > 0 ||
    shownReasoning.length > 0;
  const reasoningSlots = placeReasoning(shownReasoning, visibleEntries);
  const liveNote =
    settledStatus === 'running' || (settledStatus === 'awaiting-approval' && approvalAskedElsewhere)
      ? notes[notes.length - 1]
      : undefined;
  const canExpand = expandable && !isStreamingCollapsed;
  const completedSearchOnly = settledStatus === 'completed' && isSearchOnlyRun(rowEntries);
  const lastVisibleSearchId = completedSearchOnly
    ? visibleEntries.reduce<string | undefined>(
        (last, entry) =>
          entry.kind === 'tool' &&
          entry.category === 'web-search' &&
          entry.status !== 'failed' &&
          entry.status !== 'cancelled'
            ? entry.id
            : last,
        undefined,
      )
    : undefined;

  if (
    !thoughtOnly &&
    (settledStatus === 'completed' || settledStatus === 'cancelled') &&
    !hasReportableWork(activity.entries)
  ) {
    return null;
  }
  if (
    !thoughtOnly &&
    !isAgiWork &&
    settledStatus === 'running' &&
    hasOnlyAnswerProgress(activity.entries)
  ) {
    return null;
  }
  const sweeping =
    (settledStatus === 'running' || (settledStatus === 'awaiting-device' && carriedOutHere)) &&
    !waitingForInput &&
    !writingResponse &&
    !thoughtOnly &&
    !narrating;
  const stepStartedAtMs =
    sweeping && !isAgiWork ? liveStepStartedAtMs(activity, answerStarted) : undefined;
  const countsFromRunStart =
    !isAgiWork &&
    settledStatus === 'running' &&
    !waitingForInput &&
    ((sweeping && summary === GENERIC_START_LABEL) ||
      (writingResponse && summary === WRITING_RESPONSE_PROGRESS_SUMMARY));
  const counterStartedAtMs =
    stepStartedAtMs ??
    (countsFromRunStart
      ? ((writingResponse ? runningGenerationStartedAtMs(activity) : undefined) ??
        lastSettledAtMs(activity))
      : undefined);
  const liveCounter =
    counterStartedAtMs !== undefined &&
    summary === rawSummary &&
    !failureReason &&
    nowMs - counterStartedAtMs >= LIVE_COUNTER_AFTER_MS
      ? ` ${formatElapsedDuration(counterStartedAtMs, nowMs)}`
      : '';

  return (
    <section className={cn('w-full max-w-3xl', className)} aria-label="Agent activity">
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </span>
      <div className="flex w-full min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={handleToggle}
          disabled={!canExpand}
          aria-expanded={canExpand ? isOpen : undefined}
          aria-label={
            canExpand
              ? `${isOpen ? 'Hide' : 'Show'} agent activity: ${spokenLead}`
              : `Agent activity: ${spokenLead}`
          }
          className="group inline-flex min-h-6 min-w-0 max-w-full touch-manipulation items-center gap-1 rounded-md text-start text-[length:var(--chat-type-body-size)] leading-[var(--chat-type-body-height)] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-default disabled:hover:text-muted-foreground pointer-coarse:min-h-11"
        >
          {settledStatus === 'running' && !waitingForInput ? (
            <RunningRing className="me-1" />
          ) : null}
          <span
            data-activity-live={sweeping ? '' : undefined}
            data-activity-label=""
            className={cn(
              'min-w-0',
              failureReason || deviceWaitOver ? 'whitespace-normal break-words' : 'truncate',
              settledStatus === 'failed' && 'text-danger-text',
              sweeping && 'chat-activity-shimmer',
            )}
          >
            {narrating ? <TextWithCode text={failureLead} /> : failureLead}
            {liveCounter ? <span data-activity-counter="">{liveCounter}</span> : null}
          </span>
          {canExpand && (
            <ChevronRight
              data-activity-chevron=""
              className={cn(
                'h-4 w-4 shrink-0 transition-transform duration-quick motion-reduce:transition-none',
                isOpen && 'rotate-90',
              )}
              aria-hidden="true"
            />
          )}
        </button>
        {!isOpen && headerImages.length > 0 ? (
          <StepThumbnails images={headerImages} onOpen={onOpenStepImage} className="ms-auto" />
        ) : null}
        {approvalAction && settledStatus === 'awaiting-approval' ? (
          <div className="flex shrink-0 items-center">{approvalAction}</div>
        ) : null}
        {failureActions && <div className="flex shrink-0 items-center">{failureActions}</div>}
      </div>

      {liveReasoningBlock && !isOpen ? (
        <LiveReasoning content={liveReasoningBlock.content} />
      ) : null}

      {liveNote && !isOpen && (
        <p
          data-testid="activity-live-note"
          className="mb-1 max-w-[var(--chat-text-width,42.5rem)] text-[length:var(--chat-type-body-size)] leading-[var(--chat-type-body-height)] text-foreground"
        >
          <TextWithCode text={liveNote} />
        </p>
      )}

      {planSentence && (
        <p
          data-testid="agi-work-plan-sentence"
          className="mb-1 max-w-[var(--chat-text-width,42.5rem)] text-sm text-foreground"
        >
          {planSentence}
        </p>
      )}

      {isOpen && expandable && (
        <div
          ref={rowsRef}
          data-testid="agent-activity-rows"
          style={reservedRowsHeight > 0 ? { minHeight: reservedRowsHeight } : undefined}
          className="mt-0.5 text-[length:var(--chat-type-body-size)] leading-[var(--chat-type-body-height)]"
        >
          {notes.map((note, index) => (
            <p
              key={`note-${index}`}
              data-testid="activity-note"
              className="max-w-[var(--chat-text-width,42.5rem)] py-1 text-foreground"
            >
              <TextWithCode text={note} />
            </p>
          ))}
          {hiddenEntryCount > 0 && (
            <button
              type="button"
              onClick={() =>
                setEntryVisibility({
                  turnId: activity.turnId,
                  count: visibleEntryCount + ACTIVITY_PAGE_SIZE,
                })
              }
              className="touch-manipulation rounded-md py-1 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
            >
              Show {Math.min(ACTIVITY_PAGE_SIZE, hiddenEntryCount)} earlier steps
            </button>
          )}
          {visibleEntries.map((entry, entryIndex) => {
            const before = reasoningSlots.get(entryIndex);
            const row = renderEntryRow(entry);
            return before ? (
              <Fragment key={entry.id}>
                <ReasoningRow block={before} />
                {row}
              </Fragment>
            ) : (
              row
            );
          })}
          {reasoningSlots.get(visibleEntries.length) ? (
            <ReasoningRow block={reasoningSlots.get(visibleEntries.length)!} />
          ) : null}
        </div>
      )}
    </section>
  );

  function renderEntryRow(entry: AgentActivityEntry): ReactNode {
    if (entry.kind === 'progress' && isNarrationEntry(entry)) {
      return (
        <p
          key={entry.id}
          data-testid="activity-narration"
          className="break-words py-1 text-[color:var(--chat-text-secondary)]"
        >
          <TextWithCode text={entry.summary} />
        </p>
      );
    }
    if (entry.kind === 'progress') return <ProgressRow key={entry.id} entry={entry} />;
    if (entry.kind === 'tool') {
      if (entry.unavailable) {
        return (
          <p key={entry.id} className={cn(QUIET_ROW, 'break-words')}>
            {entry.summary}
          </p>
        );
      }
      const connectRequest = connectRequestFor(entry);
      const connectorServerId = isConnectorStep(entry)
        ? parseQualifiedConnectorTool(entry.name)?.serverId
        : undefined;
      const screenAction = entry.category === 'computer-use' ? screenStepAction(entry) : null;
      const screenshot = screenshotFor?.(entry.toolCallId);
      const awaitingInput = waitingForInput && entry.inputRequest !== undefined;
      const approvalRequest =
        entry.status === 'awaiting-approval' && !entry.inputRequest
          ? renderApprovalRequest?.(entry.toolCallId)
          : null;
      const inputStatus: ToolCallStatus | undefined =
        entry.inputRequest === undefined ? undefined : awaitingInput ? 'pending' : 'cancelled';
      const finishedSearch = entry.id === lastVisibleSearchId;
      const rowFinished = finishedSearch || entry.status === 'completed';
      const rowName = traceRowName(entry, rowFinished);
      const needsPermission = permissionRequestFor(entry) !== null;
      // The line above the steps already says it, so the card stands alone.
      const inPlaceOfRow = needsPermission && rowName === summary ? <></> : approvalRequest;
      const rowImages = stepImagesFor?.(entry) ?? [];
      const stepSources = webStepSources(entry);
      const rowSources = stepSources ? citedFirst(stepSources, citedUrlSet) : undefined;
      const connectorMark = connectorServerId
        ? renderConnectorMark?.(connectorServerId)
        : undefined;
      return (
        <div key={entry.id}>
          {inPlaceOfRow ?? (
            <div className="flex w-full min-w-0 items-center gap-2">
              <ToolCallCard
                className="min-w-0 flex-1"
                id={entry.toolCallId}
                name={rowName}
                nameObject={rowFinished ? stepLabelObject(entry, rowName) : undefined}
                nameStatesFailure={
                  entry.status === 'failed' && entry.approval?.decision !== 'denied'
                }
                iconStyle="plain"
                toolName={entry.name}
                showCopyAction={false}
                status={
                  finishedSearch || needsPermission
                    ? 'complete'
                    : (inputStatus ?? toToolStatus(entry))
                }
                deviceStep={
                  entry.deviceStep && {
                    deviceName: entry.deviceStep.deviceName,
                    onThisDevice: Boolean(deviceStepHere),
                    ...(deviceWaitOver ? { waitOver: deviceWaitOver } : {}),
                  }
                }
                requiresApproval={
                  entry.status === 'awaiting-approval' && entry.inputRequest === undefined
                }
                riskLevel={entry.approval?.riskLevel}
                args={traceRowArgs(entry)}
                result={connectRequest ? undefined : asResult(entry.output)}
                errorDetail={connectRequest ? undefined : entry.error}
                kind={categoryToKind(entry.category)}
                iconLetter={
                  isConnectorStep(entry) && !rowSources ? connectorInitial(entry) : undefined
                }
                mark={
                  connectorMark ??
                  (rowSources ? (
                    <SourceFaviconStack sources={rowSources} max={STEP_FAVICON_MAX} />
                  ) : undefined)
                }
                failureReason={connectorFailureReason(entry, connectRequest)}
                expired={
                  entry.status === 'awaiting-device'
                    ? Boolean(deviceWaitOver)
                    : (isApprovalExpired?.(entry.toolCallId) ?? false)
                }
                onApprove={onApprove}
                onApproveForChat={onApproveForChat}
                onReject={onReject}
                onCancel={onCancel}
                expiryToldOutside={renderApprovalRequest !== undefined}
                onResend={onResend}
              />
              {rowImages.length > 0 ? (
                <StepThumbnails
                  images={rowImages.slice(-STEP_THUMBNAIL_LIMIT)}
                  onOpen={onOpenStepImage}
                />
              ) : null}
            </div>
          )}
          {screenAction || screenshot ? (
            <ComputerUseStepCard
              action={screenAction}
              screenshot={screenshot}
              deviceName={entry.deviceStep?.deviceName}
            />
          ) : null}
          {connectRequest ? (
            <div className="mt-1.5">
              <ConnectorConnectCard
                request={connectRequest}
                {...(onRetryTurn ? { onRetryTurn } : {})}
              />
            </div>
          ) : null}
          {awaitingInput ? (
            <div className="mt-1.5">
              {renderInputRequest ? (
                renderInputRequest(entry)
              ) : (
                <p className="text-xs text-muted-foreground">{INPUT_WAIT_LABEL}</p>
              )}
            </div>
          ) : null}
        </div>
      );
    }
    return (
      <StaticRow
        key={entry.id}
        entry={entry}
        images={stepImagesFor?.(entry)}
        onOpenImage={onOpenStepImage}
      />
    );
  }
}
