import type {
  AgentEventApprovalDecision,
  AgentEventApprovalRiskLevel,
  AgentEventEnvelope,
  AgentEventFileChangeKind,
  AgentEventSource,
  AgentEventStopReason,
  AgentEventToolCategory,
  AgentTaskState,
} from '@agiworkforce/types';
import {
  completedSkillLoadSummary,
  getToolDisplayLabel,
  LIFECYCLE_STATUS_BY_AGENT_TASK_STATE,
  skillLoadActivitySummary,
} from '@agiworkforce/types';
import { isScreenDeviceStep } from '@agiworkforce/local-runtime-contract';
import { isCloudAgentRunNarrationProgressId } from '@agiworkforce/cloud-contracts';

export type AgentActivityRunStatus =
  | 'running'
  | 'paused'
  | 'awaiting-approval'
  | 'awaiting-device'
  | 'completed'
  | 'partial'
  | 'failed'
  | 'cancelled';

export type AgentActivityStepStatus =
  | 'pending'
  | 'running'
  | 'awaiting-approval'
  | 'awaiting-device'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface AgentActivityApproval {
  id: string;
  decision?: AgentEventApprovalDecision;
  riskLevel?: AgentEventApprovalRiskLevel;
}

export interface AgentActivityProgressEntry {
  kind: 'progress';
  id: string;
  progressId: string;
  summary: string;
  detail?: string;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  startedAtMs: number;
  completedAtMs?: number;
  /**
   * Marks a silent-retry placeholder. Keep id/progressId equal to the fresh
   * -start placeholder's so replacement and terminal-label logic still finds
   * it; this flag is the only thing exempting it from the generic fold.
   */
  isRetry?: boolean;
}

export interface AgentActivityToolEntry {
  kind: 'tool';
  id: string;
  toolCallId: string;
  name: string;
  category: AgentEventToolCategory;
  summary: string;
  status: AgentActivityStepStatus;
  input?: unknown;
  output?: unknown;
  error?: string;
  /**
   * The tool was never runnable for this turn (policy off, not offered to the
   * provider, unsupported) rather than invoked and failing mid-run. The UI
   * renders this as a quiet notice instead of the red failure styling.
   */
  unavailable?: boolean;
  startedAtMs: number;
  completedAtMs?: number;
  elapsedMs?: number;
  approval?: AgentActivityApproval;
  /**
   * Set while the step is waiting on one particular machine. Every surface that
   * is not that machine renders it as a wait, naming the device the user has to
   * go to; nothing here says what the step will read.
   */
  deviceStep?: AgentActivityDeviceStep;
  inputRequest?: AgentActivityInputRequest;
  query?: string;
  sources?: AgentEventSource[];
  /**
   * Where this call sits in the iteration's dispatch queue, while it is still
   * waiting. A surface shows what is behind the running step with this;
   * without it a queued call is indistinguishable from one already running.
   */
  queue?: { position: number; depth: number };
  /** The command line, for a shell call the runtime named. */
  command?: string;
  /** Working directory of that command, when it is not the session's own. */
  commandCwd?: string;
  /** Files this call wrote, in the order the runtime reported them. */
  files?: AgentActivityFileChange[];
}

export interface AgentActivityFileChange {
  path: string;
  change: AgentEventFileChangeKind;
}

/** Everything one turn changed on disk, as the runtime stated it. */
export interface AgentActivityTurnDiff {
  unifiedDiff: string;
  paths: string[];
}

export interface AgentActivityDeviceStep {
  deviceId: string;
  deviceName: string;
  expiresAtMs: number;
}

export interface AgentActivityInputRequest {
  connectorId: string;
  inputRequests: unknown;
  round: number;
}

export interface AgentActivitySourcesEntry {
  kind: 'sources';
  id: string;
  toolCallId?: string;
  query?: string;
  sources: AgentEventSource[];
  emittedAtMs: number;
}

export interface AgentActivityArtifactEntry {
  kind: 'artifact';
  id: string;
  artifactId: string;
  name: string;
  mimeType: string;
  uri: string;
  sizeBytes?: number;
  emittedAtMs: number;
}

export interface AgentActivityContextEntry {
  kind: 'context';
  id: string;
  summary: string;
  beforeTokens?: number;
  afterTokens?: number;
  emittedAtMs: number;
}

export interface AgentActivityErrorEntry {
  kind: 'error';
  id: string;
  message: string;
  code?: string;
  retryable?: boolean;
  retryAfterSeconds?: number;
  emittedAtMs: number;
}

export type AgentActivityEntry =
  | AgentActivityProgressEntry
  | AgentActivityToolEntry
  | AgentActivitySourcesEntry
  | AgentActivityArtifactEntry
  | AgentActivityContextEntry
  | AgentActivityErrorEntry;

export interface AgentActivityState {
  schemaVersion: 1;
  sessionId: string;
  turnId: string;
  lastSequence: number;
  status: AgentActivityRunStatus;
  startedAtMs: number;
  updatedAtMs: number;
  completedAtMs?: number;
  stopReason?: AgentEventStopReason;
  taskId?: string;
  taskState?: AgentTaskState;
  entries: AgentActivityEntry[];
  turnDiff?: AgentActivityTurnDiff;
}

export function hasUnavailableWebSearch(activity: unknown): boolean {
  if (!activity || typeof activity !== 'object' || !('entries' in activity)) return false;
  if (!Array.isArray(activity.entries)) return false;
  return activity.entries.some(
    (entry: unknown) =>
      entry !== null &&
      typeof entry === 'object' &&
      'kind' in entry &&
      entry.kind === 'tool' &&
      'category' in entry &&
      entry.category === 'web-search' &&
      'unavailable' in entry &&
      entry.unavailable === true,
  );
}

export interface FinishAgentActivityLocallyOptions {
  status: Extract<AgentActivityRunStatus, 'completed' | 'partial' | 'failed' | 'cancelled'>;
  completedAtMs: number;
  error?: string;
  overrideTerminal?: boolean;
}

export interface StartAgentActivityLocallyOptions {
  sessionId: string;
  turnId: string;
  summary: string;
  startedAtMs: number;
  isRetry?: boolean;
}

const LOCAL_START_PROGRESS_ID = 'progress:local-starting';
const LOCAL_START_PROGRESS_KIND = 'local-starting';
const GENERATION_PROGRESS_ID_PREFIX = 'progress:generation';
const GENERATION_PROGRESS_KIND = 'generation';
const PREPARING_PROGRESS_ID = 'progress:preparing';
export const REASONING_PROGRESS_SUMMARY = 'Reasoning';
export const WRITING_RESPONSE_PROGRESS_SUMMARY = 'Writing response';

export function isGenerationProgressEntry(
  entry: AgentActivityEntry,
): entry is AgentActivityProgressEntry {
  return entry.kind === 'progress' && entry.progressId === GENERATION_PROGRESS_KIND;
}

export const TOOL_DRAFT_PROGRESS_PREFIX = 'tool-draft:';

export function isToolDraftActivityEntry(entry: AgentActivityEntry): boolean {
  return entry.kind === 'progress' && entry.progressId.startsWith(TOOL_DRAFT_PROGRESS_PREFIX);
}

export function isLocalPlaceholderActivityEntry(entry: AgentActivityEntry): boolean {
  if (entry.id === PREPARING_PROGRESS_ID) return true;
  if (entry.id !== LOCAL_START_PROGRESS_ID) return false;
  return !(entry.kind === 'progress' && entry.isRetry);
}

export function isNarrationProgressEntry(entry: AgentActivityEntry): boolean {
  return entry.kind === 'progress' && isCloudAgentRunNarrationProgressId(entry.progressId);
}

function isLiveNarrationEntry(entry: AgentActivityEntry): boolean {
  return entry.kind === 'progress' && entry.status === 'running' && isNarrationProgressEntry(entry);
}

export function withoutGenerationProgress(entries: AgentActivityEntry[]): AgentActivityEntry[] {
  return entries.some(isGenerationProgressEntry)
    ? entries.filter((entry) => !isGenerationProgressEntry(entry))
    : entries;
}

function closeRunningGenerationProgress(
  entries: AgentActivityEntry[],
  completedAtMs: number,
): AgentActivityEntry[] {
  const index = entries.findIndex(
    (entry) => isGenerationProgressEntry(entry) && entry.status === 'running',
  );
  if (index < 0) return entries;
  return updateAt<AgentActivityProgressEntry>(entries, index, (entry) => ({
    ...entry,
    status: 'completed',
    completedAtMs,
  }));
}

/** The model has stopped writing calls: what it drafted is a real call by now, or never ran. */
function closeToolDrafts(
  entries: AgentActivityEntry[],
  completedAtMs: number,
): AgentActivityEntry[] {
  return closeRunningGenerationProgress(
    entries.some(isToolDraftActivityEntry)
      ? entries.filter((entry) => !isToolDraftActivityEntry(entry))
      : entries,
    completedAtMs,
  );
}

function withoutPreparingProgress(entries: AgentActivityEntry[]): AgentActivityEntry[] {
  return entries.some((entry) => entry.id === PREPARING_PROGRESS_ID)
    ? entries.filter((entry) => entry.id !== PREPARING_PROGRESS_ID)
    : entries;
}

function withoutLocalStart(entries: AgentActivityEntry[]): AgentActivityEntry[] {
  return entries.filter((entry) => entry.id !== LOCAL_START_PROGRESS_ID);
}

function hasRealActivityEntry(entries: readonly AgentActivityEntry[]): boolean {
  return entries.some(
    (entry) =>
      entry.id !== PREPARING_PROGRESS_ID && (entry.kind === 'tool' || entry.kind === 'progress'),
  );
}

export function startAgentActivityLocally(
  options: StartAgentActivityLocallyOptions,
): AgentActivityState {
  return {
    schemaVersion: 1,
    sessionId: options.sessionId,
    turnId: options.turnId,
    lastSequence: -1,
    status: 'running',
    startedAtMs: options.startedAtMs,
    updatedAtMs: options.startedAtMs,
    entries: [
      {
        kind: 'progress',
        id: LOCAL_START_PROGRESS_ID,
        progressId: LOCAL_START_PROGRESS_KIND,
        summary: options.summary,
        status: 'running',
        startedAtMs: options.startedAtMs,
        ...(options.isRetry ? { isRetry: true } : {}),
      },
    ],
  };
}

function createState(envelope: AgentEventEnvelope): AgentActivityState {
  return {
    schemaVersion: 1,
    sessionId: envelope.sessionId,
    turnId: envelope.turnId,
    lastSequence: -1,
    status: 'running',
    startedAtMs: envelope.emittedAtMs,
    updatedAtMs: envelope.emittedAtMs,
    entries: [],
  };
}

function stringifyError(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (value == null) return undefined;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

const FETCH_FAILURE_PATTERN = /^Fetch failed \(([a-z_]+)\): ([\s\S]*)$/;
const HTTP_STATUS_PATTERN = /\bHTTP (\d{3})\b/;

const FETCH_FAILURE_PHRASES: Record<string, string> = {
  url_not_allowed: 'This site cannot be fetched',
  url_not_accessible: 'The page could not be opened',
  timeout: 'The page took too long to load',
};

const GENERIC_TOOL_FAILURE = 'The tool failed';

function urlFetchHostname(input: unknown): string | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const url = (input as { url?: unknown }).url;
  if (typeof url !== 'string') return undefined;
  try {
    return new URL(url).hostname;
  } catch {
    return undefined;
  }
}

function humanizeToolFailureSummary(
  raw: string | undefined,
  input: unknown,
  toolName: string,
): string | undefined {
  const match = raw ? FETCH_FAILURE_PATTERN.exec(raw) : null;
  if (!match) {
    if (!raw) return undefined;
    const label = getToolDisplayLabel(toolName);
    if (label.failedForm) return label.failedForm;
    return toolName.trim() ? `${label.displayName} failed` : GENERIC_TOOL_FAILURE;
  }
  const code = match[1] ?? '';
  const detail = match[2] ?? '';
  const phrase = FETCH_FAILURE_PHRASES[code] ?? GENERIC_TOOL_FAILURE;
  const hostname = urlFetchHostname(input);
  const withHostname = hostname ? `${phrase} for ${hostname}` : phrase;
  const status = HTTP_STATUS_PATTERN.exec(detail)?.[1];
  return status ? `${withHostname} (HTTP ${status})` : withHostname;
}

/**
 * The tool-loop reports these three ways a call never ran because the
 * capability wasn't available for the request, distinct from a call that ran
 * and errored. Matched against the exact server copy in
 * apps/web/lib/e2b/execution-tools.ts and
 * apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts.
 */
const CODE_EXECUTION_UNAVAILABLE_PATTERN =
  /^Code execution is unavailable for this request(?::([^.]+))?\./;
const CLOUD_CODE_EXECUTION_OFF_PATTERN = /^Cloud code execution is turned off for this account\./;
const TOOL_NOT_AVAILABLE_PATTERN = /^Tool ([\w.-]+) is not available\.$/;
const SEARCH_ALLOWANCE_EXHAUSTED_PATTERN =
  /^Web search is unavailable on this account right now: it has used its (\d+) included searches in the last (\d+) days\./;
const SEARCH_CREDITS_EXHAUSTED_PATTERN =
  /^Web search is unavailable on this account right now: this search is charged and the account has no credits left for it\./;

/**
 * The result the tool loop returns, without an error, for a search the turn's
 * budget refused (webSearchBudgetExhaustedMessage in apps/web/lib/web-search).
 * The call never ran, so its step must not read "Searched the web".
 */
const SEARCH_BUDGET_REACHED_PATTERN =
  /^Search budget reached: this turn has already run its \d+ allowed web searches\./;
const SEARCH_BUDGET_SKIPPED_SUMMARY = 'Skipped, search limit reached';

function refusedSearchSummary(name: string, output: unknown): string | undefined {
  if (name !== 'web_search' || typeof output !== 'string') return undefined;
  return SEARCH_BUDGET_REACHED_PATTERN.test(output.trim())
    ? SEARCH_BUDGET_SKIPPED_SUMMARY
    : undefined;
}

const SEARCH_NOT_NEEDED_PATTERN = /^This request can be answered from the conversation\./;
const SEARCH_NOT_NEEDED_NOTICE = 'Web search was not needed for this request.';

const CODE_EXECUTION_UNAVAILABLE_NOTICE =
  'Code execution was not available for this request, so the answer was written without running code.';
const CLOUD_CODE_EXECUTION_OFF_NOTICE =
  'Code execution was not available: it is turned off for this account.';

/**
 * The notice for a call that never ran because the capability was not available
 * for the turn, as distinct from a call that ran and errored. The cause the
 * harness names travels in the tool result text, so it is read back here rather
 * than flattened into one sentence that tells the user nothing.
 */
function toolUnavailableNotice(raw: string | undefined, toolName: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  const codeExecution = CODE_EXECUTION_UNAVAILABLE_PATTERN.exec(trimmed);
  if (codeExecution) {
    const cause = codeExecution[1]?.trim();
    return cause
      ? `Code execution was not available: ${cause}.`
      : CODE_EXECUTION_UNAVAILABLE_NOTICE;
  }
  if (CLOUD_CODE_EXECUTION_OFF_PATTERN.test(trimmed)) return CLOUD_CODE_EXECUTION_OFF_NOTICE;
  if (toolName === 'web_search') {
    if (SEARCH_NOT_NEEDED_PATTERN.test(trimmed)) return SEARCH_NOT_NEEDED_NOTICE;
    const searchAllowance = SEARCH_ALLOWANCE_EXHAUSTED_PATTERN.exec(trimmed);
    if (searchAllowance) {
      return `Web search unavailable: ${searchAllowance[1]} included searches used in the last ${searchAllowance[2]} days.`;
    }
    if (SEARCH_CREDITS_EXHAUSTED_PATTERN.test(trimmed)) {
      return 'Web search unavailable: no search credits remain on this account.';
    }
  }
  const namedTool = TOOL_NOT_AVAILABLE_PATTERN.exec(trimmed);
  if (namedTool) return `${namedTool[1]} was not available for this request.`;
  return undefined;
}

export function agentActivityStatusForTaskState(state: AgentTaskState): AgentActivityRunStatus {
  const lifecycle = LIFECYCLE_STATUS_BY_AGENT_TASK_STATE[state];
  if (lifecycle === 'completed_partial') return 'partial';
  if (lifecycle === 'completed' || lifecycle === 'failed' || lifecycle === 'cancelled')
    return lifecycle;
  if (lifecycle === 'awaiting_input') return state === 'paused' ? 'paused' : 'awaiting-approval';
  return 'running';
}

export function isAgentActivityTerminal(
  status: AgentActivityRunStatus | undefined,
): status is FinishAgentActivityLocallyOptions['status'] {
  return (
    status === 'completed' || status === 'partial' || status === 'failed' || status === 'cancelled'
  );
}

function stopStatus(reason: AgentEventStopReason): AgentActivityRunStatus {
  if (reason === 'error') return 'failed';
  if (reason === 'cancelled') return 'cancelled';
  if (reason === 'tool-use') return 'running';
  return 'completed';
}

/**
 * Why a run stopped and what it achieved are two different questions. The loop
 * reaching its end only answers the first: a turn whose every tool call errored
 * still stops with a normal reason, and reporting that as Complete told users a
 * folder had been created when nothing had.
 *
 * A run that ended normally is only Complete if nothing under it failed. If
 * some work failed it is Partial, and if everything that was attempted failed
 * it is Failed.
 */
const PLAN_OVERVIEW_PROGRESS_ID = 'agiwork:plan-overview';

export function deriveRunOutcome(
  stopped: AgentActivityRunStatus,
  entries: readonly AgentActivityEntry[],
): AgentActivityRunStatus {
  if (stopped !== 'completed') return stopped;

  let attempted = 0;
  let failed = 0;
  for (const entry of entries) {
    if (entry.kind === 'error') {
      attempted += 1;
      failed += 1;
      continue;
    }
    if (entry.kind !== 'tool' && entry.kind !== 'progress') continue;
    if (entry.kind === 'progress' && entry.progressId === PLAN_OVERVIEW_PROGRESS_ID) continue;
    // Writing and reasoning markers, tool drafts and local placeholders are not work the run
    // attempted, and they come from deltas or local state that a stored turn does not keep: counting
    // them made a live turn read Partial and the same turn read Failed after a reload.
    if (
      isGenerationProgressEntry(entry) ||
      isToolDraftActivityEntry(entry) ||
      isLocalPlaceholderActivityEntry(entry)
    )
      continue;
    if (entry.status === 'pending' || entry.status === 'running') continue;
    if (entry.kind === 'tool' && entry.approval?.decision === 'denied') continue;
    attempted += 1;
    if (entry.status === 'failed') failed += 1;
  }

  if (failed === 0) return 'completed';
  return failed === attempted ? 'failed' : 'partial';
}

function updateAt<T extends AgentActivityEntry>(
  entries: AgentActivityEntry[],
  index: number,
  update: (entry: T) => T,
): AgentActivityEntry[] {
  const next = entries.slice();
  next[index] = update(entries[index] as T);
  return next;
}

export function applyAgentActivityEvent(
  current: AgentActivityState | undefined,
  envelope: AgentEventEnvelope,
): AgentActivityState {
  const sameTurn =
    current !== undefined &&
    current.sessionId === envelope.sessionId &&
    current.turnId === envelope.turnId;
  const hasLocalStart =
    sameTurn &&
    current?.lastSequence === -1 &&
    current.entries.some((entry) => entry.id === LOCAL_START_PROGRESS_ID);
  const isFreshProjection = !(sameTurn && current && !hasLocalStart);
  const previous = isFreshProjection
    ? {
        ...createState(envelope),
        ...(hasLocalStart ? { entries: withoutLocalStart(current!.entries) } : {}),
      }
    : (current as AgentActivityState);

  if (sameTurn && envelope.sequence <= previous.lastSequence) return previous;

  let next: AgentActivityState = {
    ...previous,
    lastSequence: envelope.sequence,
    updatedAtMs: envelope.emittedAtMs,
    entries: previous.entries,
  };

  next = applyAgentEvent(next, envelope);

  const hasRealActivity = hasRealActivityEntry(next.entries);
  if (next.status !== 'running' || hasRealActivity || isFreshProjection) {
    next.entries = withoutPreparingProgress(next.entries);
  } else if (!next.entries.some((entry) => entry.id === PREPARING_PROGRESS_ID)) {
    next.entries = [
      ...next.entries,
      {
        kind: 'progress',
        id: PREPARING_PROGRESS_ID,
        progressId: 'preparing',
        summary: 'Preparing',
        status: 'running',
        startedAtMs: envelope.emittedAtMs,
      },
    ];
  }
  return next;
}

function applyAgentEvent(
  next: AgentActivityState,
  envelope: AgentEventEnvelope,
): AgentActivityState {
  const event = envelope.event;

  switch (event.type) {
    case 'lifecycle':
      if (event.phase === 'started') {
        next = { ...next, status: 'running', startedAtMs: envelope.emittedAtMs };
      } else if (event.phase === 'paused') {
        next = { ...next, status: 'paused' };
      } else if (event.phase === 'resumed') {
        next = { ...next, status: 'running' };
      }
      return next;

    case 'progress-update': {
      const id = `progress:${event.progressId}`;
      const index = next.entries.findIndex((entry) => entry.id === id);
      if (index >= 0) {
        next.entries = updateAt<AgentActivityProgressEntry>(next.entries, index, (entry) => ({
          ...entry,
          summary: event.summary,
          ...(event.detail !== undefined ? { detail: event.detail } : {}),
          status: event.status,
          ...(event.status !== 'running' ? { completedAtMs: envelope.emittedAtMs } : {}),
        }));
      } else {
        next.entries = [
          ...next.entries,
          {
            kind: 'progress',
            id,
            progressId: event.progressId,
            summary: event.summary,
            ...(event.detail !== undefined ? { detail: event.detail } : {}),
            status: event.status,
            startedAtMs: envelope.emittedAtMs,
            ...(event.status !== 'running' ? { completedAtMs: envelope.emittedAtMs } : {}),
          },
        ];
      }
      return next;
    }

    case 'tool-execution-queued': {
      const id = `tool:${event.toolCallId}`;
      if (next.entries.some((entry) => entry.id === id)) return next;
      next.entries = [
        ...next.entries,
        {
          kind: 'tool',
          id,
          toolCallId: event.toolCallId,
          name: event.name,
          category: event.category,
          summary: event.name,
          status: 'pending',
          queue: { position: event.position, depth: event.queueDepth },
          startedAtMs: envelope.emittedAtMs,
        },
      ];
      return next;
    }

    case 'command-started': {
      const index = next.entries.findIndex((entry) => entry.id === `tool:${event.toolCallId}`);
      if (index < 0) return next;
      next.entries = updateAt<AgentActivityToolEntry>(next.entries, index, (entry) => ({
        ...entry,
        command: event.command,
        ...(event.cwd === undefined || event.cwd === null ? {} : { commandCwd: event.cwd }),
      }));
      return next;
    }

    case 'file-changed': {
      const index = next.entries.findIndex((entry) => entry.id === `tool:${event.toolCallId}`);
      if (index < 0) return next;
      next.entries = updateAt<AgentActivityToolEntry>(next.entries, index, (entry) => ({
        ...entry,
        files: [...(entry.files ?? []), { path: event.path, change: event.change }],
      }));
      return next;
    }

    case 'turn-diff':
      next = { ...next, turnDiff: { unifiedDiff: event.unifiedDiff, paths: event.paths } };
      return next;

    case 'tool-execution-start': {
      next.entries = closeToolDrafts(next.entries, envelope.emittedAtMs);
      const id = `tool:${event.toolCallId}`;
      const toolIndex = next.entries.findIndex((entry) => entry.id === id);
      const detachedSourcesIndex = next.entries.findIndex(
        (entry) => entry.kind === 'sources' && entry.toolCallId === event.toolCallId,
      );
      const detachedSources =
        detachedSourcesIndex >= 0
          ? (next.entries[detachedSourcesIndex] as AgentActivitySourcesEntry)
          : undefined;
      const withoutDetached = detachedSources
        ? next.entries.filter((_, index) => index !== detachedSourcesIndex)
        : next.entries;

      if (toolIndex >= 0 && !detachedSources) {
        next.entries = updateAt<AgentActivityToolEntry>(next.entries, toolIndex, (entry) => ({
          ...entry,
          name: event.name,
          category: event.category,
          summary: event.summary,
          input: event.input,
          status: 'running',
        }));
      } else {
        const existing = withoutDetached.find((entry) => entry.id === id);
        const tool: AgentActivityToolEntry = {
          kind: 'tool',
          id,
          toolCallId: event.toolCallId,
          name: event.name,
          category: event.category,
          summary: event.summary,
          status: 'running',
          input: event.input,
          startedAtMs: existing?.kind === 'tool' ? existing.startedAtMs : envelope.emittedAtMs,
          ...(detachedSources?.query ? { query: detachedSources.query } : {}),
          ...(detachedSources?.sources ? { sources: detachedSources.sources } : {}),
        };
        next.entries = existing
          ? withoutDetached.map((entry) => (entry.id === id ? tool : entry))
          : [...withoutDetached, tool];
      }
      return next;
    }

    case 'tool-execution-end': {
      const id = `tool:${event.toolCallId}`;
      const index = next.entries.findIndex((entry) => entry.id === id);
      const rawFailure = event.isError ? stringifyError(event.output) : undefined;
      const failureSummary = event.isError
        ? toolUnavailableNotice(rawFailure, event.name)
        : undefined;
      const unavailable = failureSummary !== undefined;
      const declinedEntry = index >= 0 ? next.entries[index] : undefined;
      if (
        !event.isError &&
        declinedEntry?.kind === 'tool' &&
        declinedEntry.approval?.decision === 'denied'
      ) {
        next.entries = updateAt<AgentActivityToolEntry>(next.entries, index, (entry) => ({
          ...entry,
          output: event.output,
          elapsedMs: event.elapsedMs ?? Math.max(0, envelope.emittedAtMs - entry.startedAtMs),
          completedAtMs: envelope.emittedAtMs,
        }));
      } else if (index >= 0) {
        next.entries = updateAt<AgentActivityToolEntry>(next.entries, index, (entry) => ({
          ...entry,
          name: event.name,
          output: event.output,
          status: event.isError ? 'failed' : 'completed',
          summary: event.isError
            ? (failureSummary ??
              humanizeToolFailureSummary(rawFailure, entry.input, event.name) ??
              entry.summary)
            : ((entry.category === 'skill'
                ? (completedSkillLoadSummary(entry.summary) ??
                  skillLoadActivitySummary(entry.input, 'completed'))
                : undefined) ??
              refusedSearchSummary(event.name, event.output) ??
              entry.summary),
          unavailable,
          ...(event.isError ? { error: rawFailure ?? 'Tool execution failed' } : {}),
          elapsedMs: event.elapsedMs ?? Math.max(0, envelope.emittedAtMs - entry.startedAtMs),
          completedAtMs: envelope.emittedAtMs,
        }));
      } else {
        next.entries = [
          ...next.entries.filter((entry) => !isToolDraftActivityEntry(entry)),
          {
            kind: 'tool',
            id,
            toolCallId: event.toolCallId,
            name: event.name,
            category: 'other',
            summary: event.isError
              ? (failureSummary ??
                humanizeToolFailureSummary(rawFailure, undefined, event.name) ??
                event.name)
              : event.name,
            status: event.isError ? 'failed' : 'completed',
            output: event.output,
            unavailable,
            ...(event.isError ? { error: rawFailure ?? 'Tool execution failed' } : {}),
            startedAtMs: envelope.emittedAtMs,
            completedAtMs: envelope.emittedAtMs,
            ...(event.elapsedMs !== undefined ? { elapsedMs: event.elapsedMs } : {}),
          },
        ];
      }
      return next;
    }

    case 'source-list': {
      const toolId = event.toolCallId ? `tool:${event.toolCallId}` : undefined;
      const toolIndex = toolId ? next.entries.findIndex((entry) => entry.id === toolId) : -1;
      if (toolIndex >= 0) {
        next.entries = updateAt<AgentActivityToolEntry>(next.entries, toolIndex, (entry) => ({
          ...entry,
          ...(event.query !== undefined ? { query: event.query } : {}),
          sources: event.sources,
        }));
      } else {
        const id = `sources:${event.toolCallId ?? envelope.sequence}`;
        const sourceEntry: AgentActivitySourcesEntry = {
          kind: 'sources',
          id,
          ...(event.toolCallId !== undefined ? { toolCallId: event.toolCallId } : {}),
          ...(event.query !== undefined ? { query: event.query } : {}),
          sources: event.sources,
          emittedAtMs: envelope.emittedAtMs,
        };
        const index = next.entries.findIndex((entry) => entry.id === id);
        next.entries =
          index >= 0
            ? updateAt<AgentActivitySourcesEntry>(next.entries, index, () => sourceEntry)
            : [...next.entries, sourceEntry];
      }
      return next;
    }

    case 'approval-requested': {
      next.entries = closeToolDrafts(next.entries, envelope.emittedAtMs);
      const id = `tool:${event.toolCallId}`;
      const index = next.entries.findIndex((entry) => entry.id === id);
      const approval: AgentActivityApproval = {
        id: event.approvalId,
        ...(event.riskLevel !== undefined ? { riskLevel: event.riskLevel } : {}),
      };
      if (index >= 0) {
        next.entries = updateAt<AgentActivityToolEntry>(next.entries, index, (entry) => {
          if (entry.approval?.decision === undefined && entry.completedAtMs === undefined) {
            return { ...entry, approval, status: 'awaiting-approval' };
          }
          return {
            kind: 'tool',
            id: entry.id,
            toolCallId: entry.toolCallId,
            name: event.name,
            category: event.category,
            summary: event.summary,
            input: event.input,
            status: 'awaiting-approval',
            approval,
            startedAtMs: envelope.emittedAtMs,
          };
        });
      } else {
        next.entries = [
          ...next.entries,
          {
            kind: 'tool',
            id,
            toolCallId: event.toolCallId,
            name: event.name,
            category: event.category,
            summary: event.summary,
            input: event.input,
            status: 'awaiting-approval',
            approval,
            startedAtMs: envelope.emittedAtMs,
          },
        ];
      }
      next.status = 'awaiting-approval';
      return next;
    }

    case 'approval-resolved': {
      const index = next.entries.findIndex(
        (entry) => entry.kind === 'tool' && entry.approval?.id === event.approvalId,
      );
      if (index >= 0) {
        next.entries = updateAt<AgentActivityToolEntry>(next.entries, index, (entry) => ({
          ...entry,
          approval: { ...entry.approval!, decision: event.decision },
          status:
            event.decision === 'approved' || event.decision === 'approved-for-session'
              ? 'running'
              : event.decision === 'cancelled'
                ? 'cancelled'
                : 'failed',
          ...(event.decision === 'denied' ? { error: 'Tool use denied' } : {}),
        }));
      }
      next.status =
        event.decision === 'approved' || event.decision === 'approved-for-session'
          ? 'running'
          : event.decision === 'cancelled'
            ? 'cancelled'
            : 'running';
      return next;
    }

    case 'artifact-produced': {
      const id = `artifact:${event.artifactId}`;
      const entry: AgentActivityArtifactEntry = {
        kind: 'artifact',
        id,
        artifactId: event.artifactId,
        name: event.name,
        mimeType: event.mimeType,
        uri: event.uri,
        ...(event.sizeBytes !== undefined ? { sizeBytes: event.sizeBytes } : {}),
        emittedAtMs: envelope.emittedAtMs,
      };
      const index = next.entries.findIndex((candidate) => candidate.id === id);
      next.entries =
        index >= 0
          ? updateAt<AgentActivityArtifactEntry>(next.entries, index, () => entry)
          : [...next.entries, entry];
      return next;
    }

    case 'context-compacted':
      next.entries = [
        ...next.entries,
        {
          kind: 'context',
          id: `context:${envelope.sequence}`,
          summary: event.summary?.trim() || 'Context automatically compacted',
          ...(event.beforeTokens !== undefined ? { beforeTokens: event.beforeTokens } : {}),
          ...(event.afterTokens !== undefined ? { afterTokens: event.afterTokens } : {}),
          emittedAtMs: envelope.emittedAtMs,
        },
      ];
      return next;

    case 'task-state-changed':
      next.taskId = event.taskId;
      next.taskState = event.state;
      next.status = deriveRunOutcome(agentActivityStatusForTaskState(event.state), next.entries);
      if (isAgentActivityTerminal(next.status)) {
        next.completedAtMs = envelope.emittedAtMs;
        next.entries = withoutDeviceWaits(next.entries, envelope.emittedAtMs);
      } else delete next.completedAtMs;
      return next;

    case 'error':
      next.entries = [
        ...next.entries,
        {
          kind: 'error',
          id: `error:${envelope.sequence}`,
          message: event.message,
          ...(event.code !== undefined ? { code: event.code } : {}),
          ...(event.retryable !== undefined ? { retryable: event.retryable } : {}),
          ...(event.retryAfterSeconds !== undefined
            ? { retryAfterSeconds: event.retryAfterSeconds }
            : {}),
          emittedAtMs: envelope.emittedAtMs,
        },
      ];
      next.status = 'failed';
      next.completedAtMs = envelope.emittedAtMs;
      next.entries = withoutGenerationProgress(next.entries);
      return next;

    case 'stop': {
      const stopped = stopStatus(event.reason);
      const taskStatus = next.taskState
        ? agentActivityStatusForTaskState(next.taskState)
        : undefined;
      const outcome =
        stopped === 'completed' && isAgentActivityTerminal(taskStatus) ? taskStatus : stopped;
      const status = deriveRunOutcome(outcome, next.entries);
      next.status = status;
      next.stopReason = event.reason;
      if (status !== 'running') {
        next.completedAtMs = envelope.emittedAtMs;
        next.entries = withoutGenerationProgress(next.entries);
      }
      return next;
    }

    case 'device-step-requested': {
      next.entries = closeToolDrafts(next.entries, envelope.emittedAtMs);
      const id = `tool:${event.toolCallId}`;
      const index = next.entries.findIndex((entry) => entry.id === id);
      const deviceStep: AgentActivityDeviceStep = {
        deviceId: event.deviceId,
        deviceName: event.deviceName,
        expiresAtMs: event.expiresAtMs,
      };
      if (index >= 0) {
        next.entries = updateAt<AgentActivityToolEntry>(next.entries, index, (entry) => ({
          ...entry,
          deviceStep,
          summary: event.summary,
          status: 'awaiting-device',
        }));
      } else {
        next.entries = [
          ...next.entries,
          {
            kind: 'tool',
            id,
            toolCallId: event.toolCallId,
            name: event.toolName,
            // A step that acts on the screen is computer use, and the timeline
            // draws it as such; a file or shell step is not, and was drawn with
            // the same blank icon while this said 'other' for both.
            category: isScreenDeviceStep(event.toolName) ? 'computer-use' : 'other',
            summary: event.summary,
            input: event.input,
            status: 'awaiting-device',
            deviceStep,
            startedAtMs: envelope.emittedAtMs,
          },
        ];
      }
      next.status = 'awaiting-device';
      return next;
    }

    case 'device-step-resolved': {
      const id = `tool:${event.toolCallId}`;
      const index = next.entries.findIndex((entry) => entry.id === id);
      const resolvedStatus: AgentActivityStepStatus =
        event.outcome === 'completed'
          ? 'completed'
          : event.outcome === 'cancelled'
            ? 'cancelled'
            : 'failed';
      if (index >= 0) {
        next.entries = updateAt<AgentActivityToolEntry>(next.entries, index, (entry) => ({
          ...entry,
          status: resolvedStatus,
          completedAtMs: envelope.emittedAtMs,
        }));
      }
      next.status = event.outcome === 'cancelled' ? 'cancelled' : 'running';
      return next;
    }

    case 'input-requested': {
      const id = `tool:${event.toolCallId}`;
      const index = next.entries.findIndex((entry) => entry.id === id);
      if (index >= 0) {
        next.entries = updateAt<AgentActivityToolEntry>(next.entries, index, (entry) => ({
          ...entry,
          status: 'awaiting-approval',
          inputRequest: {
            connectorId: event.connectorId,
            inputRequests: event.inputRequests,
            round: event.round,
          },
        }));
      }
      next.status = 'awaiting-approval';
      return next;
    }

    case 'input-resolved': {
      const id = `tool:${event.toolCallId}`;
      const index = next.entries.findIndex((entry) => entry.id === id);
      const resolvedStatus = event.outcome === 'cancelled' ? 'cancelled' : 'running';
      if (index >= 0) {
        next.entries = updateAt<AgentActivityToolEntry>(
          next.entries,
          index,
          ({ inputRequest: _answered, ...entry }) => ({ ...entry, status: resolvedStatus }),
        );
      }
      next.status = resolvedStatus === 'cancelled' ? 'cancelled' : 'running';
      return next;
    }

    case 'text-delta':
    case 'reasoning-delta': {
      if (event.type === 'text-delta' && next.entries.some(isLiveNarrationEntry)) {
        next.entries = next.entries.filter((entry) => !isLiveNarrationEntry(entry));
      }
      const summary =
        event.type === 'reasoning-delta'
          ? REASONING_PROGRESS_SUMMARY
          : WRITING_RESPONSE_PROGRESS_SUMMARY;
      const index = next.entries.findIndex(
        (entry) => isGenerationProgressEntry(entry) && entry.status === 'running',
      );
      if (index < 0) {
        next.entries = [
          ...next.entries,
          {
            kind: 'progress',
            id: `${GENERATION_PROGRESS_ID_PREFIX}:${envelope.sequence}`,
            progressId: GENERATION_PROGRESS_KIND,
            summary,
            status: 'running',
            startedAtMs: envelope.emittedAtMs,
          },
        ];
      } else {
        const entry = next.entries[index] as AgentActivityProgressEntry;
        if (entry.summary !== summary) {
          next.entries = updateAt<AgentActivityProgressEntry>(next.entries, index, (current) => ({
            ...current,
            summary,
            startedAtMs: envelope.emittedAtMs,
          }));
        }
      }
      return next;
    }
    case 'tool-use-start':
    case 'tool-use-delta':
    case 'tool-use-end':
    case 'caller-tools-requested':
    case 'server-tool-use':
    case 'server-tool-result':
    case 'usage':
      return next;
  }
}

/** A run that is over waits for no device, so a step no device answered is closed with it. */
function withoutDeviceWaits(
  entries: AgentActivityEntry[],
  completedAtMs: number,
): AgentActivityEntry[] {
  if (!entries.some((entry) => entry.kind === 'tool' && entry.status === 'awaiting-device'))
    return entries;
  return entries.map((entry) =>
    entry.kind === 'tool' && entry.status === 'awaiting-device'
      ? { ...entry, status: 'cancelled' as const, completedAtMs }
      : entry,
  );
}

export function finishAgentActivityLocally(
  current: AgentActivityState,
  options: FinishAgentActivityLocallyOptions,
): AgentActivityState {
  if (!options.overrideTerminal && isAgentActivityTerminal(current.status)) {
    return current;
  }

  const entryStatus = options.status === 'partial' ? 'cancelled' : options.status;
  let entries = current.entries.map((entry): AgentActivityEntry => {
    if (entry.kind === 'progress' && entry.status === 'running') {
      const localTerminalSummary =
        entry.progressId === 'local-starting'
          ? options.status === 'partial'
            ? 'Response partially completed'
            : options.status === 'completed'
              ? 'Response ready'
              : options.status === 'cancelled'
                ? 'Response cancelled'
                : 'Response failed'
          : undefined;
      return {
        ...entry,
        ...(localTerminalSummary ? { summary: localTerminalSummary } : {}),
        status: entryStatus,
        completedAtMs: options.completedAtMs,
      };
    }
    if (
      entry.kind === 'tool' &&
      (entry.status === 'pending' ||
        entry.status === 'running' ||
        entry.status === 'awaiting-approval' ||
        entry.status === 'awaiting-device')
    ) {
      return {
        ...entry,
        status: entryStatus,
        completedAtMs: options.completedAtMs,
        elapsedMs: Math.max(0, options.completedAtMs - entry.startedAtMs),
        ...(options.status === 'failed' && options.error ? { error: options.error } : {}),
      };
    }
    return entry;
  });

  const error = options.error?.trim();
  if (
    options.status === 'failed' &&
    error &&
    !entries.some((entry) => entry.kind === 'error' && entry.message === error)
  ) {
    entries = [
      ...entries,
      {
        kind: 'error',
        id: `error:local:${options.completedAtMs}`,
        message: error,
        emittedAtMs: options.completedAtMs,
      },
    ];
  }

  const status = deriveRunOutcome(options.status, entries);
  return {
    ...current,
    status,
    stopReason:
      options.status === 'failed'
        ? 'error'
        : options.status === 'cancelled'
          ? 'cancelled'
          : 'end-turn',
    updatedAtMs: options.completedAtMs,
    completedAtMs: options.completedAtMs,
    entries,
  };
}
