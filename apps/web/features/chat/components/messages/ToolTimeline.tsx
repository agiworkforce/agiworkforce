'use client';

import { useState, useMemo, useCallback, useEffect, useRef, memo, type ReactNode } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  BookOpen,
  ChevronRight,
  CircleCheck,
  FilePen,
  FilePlus2,
  FileText,
  FolderOpen,
  GitBranch,
  Globe,
  Plug,
  Search,
  TerminalSquare,
} from '@agiworkforce/icons';
import { RunningRing, translateUi, translateUiPlural } from '@agiworkforce/ui';
import { WaitingActivityLabel } from '@agiworkforce/unified-chat';
import { cn } from '@shared/lib/utils';
import { readableToolName } from '@/lib/tool-copy';
import { ToolCallCard, type ToolCall, type ToolCallStatus } from '../ToolCallCard';
import { FileTypeIcon } from './FileTypeIcon';
import type { ResearchSource } from '../../stores/research-panel-store';
import {
  asksForMorePermission,
  connectorNeedsPermission,
  describeMcpTool,
  parseQualifiedMcpToolName,
} from '@agiworkforce/cloud-contracts';
import { runStatusLabel, toolStepKind, type ToolStepKind } from '@agiworkforce/types';
import {
  readConnectorConnectRequest,
  type ConnectorConnectRequest,
} from '../../lib/connector-connect-required';
import { ConnectorConnectCard } from '../ConnectorConnectCard';
import { CHAT_CODE_RUN_TOOL_NAME } from '@agiworkforce/cloud-contracts';
import type { ToolEntry } from '../../types/message-metadata';
import { isDesktopHost } from '@/features/desktop-host';
import { CodeRunAgain } from './CodeRunAgain';

function getFileName(args?: string): string | null {
  if (!args) return null;
  const match = args.match(/([^\s/\\]+\.[a-z0-9]+)(?:\s|$)/i);
  return match?.[1] ?? null;
}

type IconComponent = React.FC<{ className?: string }>;

function getToolIcon(toolName: string, filename?: string | null): IconComponent {
  if (parseQualifiedMcpToolName(toolName)) return Plug;

  const n = toolName.toLowerCase();

  if (filename) return FileText;

  if (n.includes('search') || n.includes('grep') || n.includes('find') || n.includes('ripgrep')) {
    return Search;
  }
  if (n.includes('web') || n.includes('fetch') || n.includes('http') || n.includes('url')) {
    return Globe;
  }
  if (n.includes('write') || n.includes('create')) {
    return FilePlus2;
  }
  if (n.includes('edit') || n.includes('patch') || n.includes('update')) {
    return FilePen;
  }
  if (
    n.includes('bash') ||
    n.includes('exec') ||
    n.includes('run') ||
    n.includes('command') ||
    n.includes('terminal') ||
    n.includes('script')
  ) {
    return TerminalSquare;
  }
  if (n.includes('list') || n.includes('ls') || n.includes('dir')) {
    return FolderOpen;
  }
  if (n.includes('skill') || n.includes('learn')) {
    return BookOpen;
  }
  return FileText;
}

const WEB_SEARCH_TOOL_IDS = new Set([
  'web_search',
  'WebSearch',
  'search_web',
  'browser_search',
  'perplexity_search',
  'perplexity',
  'WebFetch',
  'fetch_url',
]);

export function isWebSearchTool(name: string): boolean {
  if (WEB_SEARCH_TOOL_IDS.has(name)) return true;
  const n = name.toLowerCase();
  return (
    (n.includes('web') || n.includes('perplexity') || n.includes('brave') || n.includes('serp')) &&
    (n.includes('search') || n.includes('query') || n.includes('fetch'))
  );
}

export function humanizeToolName(
  name: string,
  args?: string,
  parameters?: Record<string, unknown>,
  statusPhrase?: string,
): string {
  if (isWebSearchTool(name)) {
    const query =
      (parameters?.['query'] as string | undefined) ||
      (parameters?.['q'] as string | undefined) ||
      args?.trim();
    if (query) return query;
    return 'Web search';
  }

  const mcpTool = describeMcpTool(name);
  if (mcpTool) return mcpTool.label;

  const map: Record<string, string> = {
    web_search: 'Web search',
    search_web: 'Web search',
    browser_search: 'Web search',
    perplexity_search: 'Web search',
    file_read: 'Read file',
    file_write: 'Write file',
    file_edit: 'Edit file',
    file_create: 'Create file',
    file_delete: 'Delete file',
    shell_command: 'Run command',
    terminal_execute: 'Run command',
    terminal_run: 'Run command',
    bash_execute: 'Run command',
    code_execute: 'Run code',
    code_edit: 'Edit code',
    git_status: 'Git status',
    git_diff: 'Git diff',
    git_log: 'Git log',
    git_commit: 'Git commit',
    git_push: 'Git push',
    db_query: 'Database query',
    database_query: 'Database query',
    sql_query: 'SQL query',
    api_call: 'API call',
    http_request: 'HTTP request',
  };
  if (map[name]) return map[name]!;

  if (statusPhrase) return statusPhrase;

  return readableToolName(name);
}

export type { ToolEntry };

interface ToolTimelineProps {
  tools: ToolEntry[];
  className?: string;
  compact?: boolean;
  searchSources?: ResearchSource[];
  searchQuery?: string;
  onApprove?: (toolCallId: string) => void;
  onReject?: (toolCallId: string) => void;
  expired?: boolean;
  onResend?: (toolCallId: string) => void;
  onRetryTurn?: () => void;
  renderInputRequest?: (tool: ToolEntry) => ReactNode;
  renderApprovalRequest?: (toolCallId: string) => ReactNode;
  /** The open request is asked at the message box, so this keeps one line. */
  approvalAskedElsewhere?: boolean;
  /** Sits beside that line, for a request the person set aside. */
  approvalAction?: ReactNode;
  codeRunConversationId?: string;
}

function findConnectRequest(tool: ToolEntry): ConnectorConnectRequest | null {
  return readConnectorConnectRequest({
    qualifiedToolName: tool.name,
    result: tool.result,
    isError: tool.status === 'failed',
  });
}

/** What a step says when the person's connection lacks a permission: it waits, it did not fail. */
function missingPermissionSentence(request: ConnectorConnectRequest | null): string | null {
  if (!request || !asksForMorePermission(request)) return null;
  return connectorNeedsPermission(request.connectorName, (key, english, values) =>
    translateUi('chat', key, english, values),
  );
}

interface EntryGroup {
  parallelGroup?: string;
  entries: ToolEntry[];
}

/** The steps whose app an earlier step already asks the person to connect. */
function stepsAskedForAbove(tools: readonly ToolEntry[]): ReadonlySet<ToolEntry> {
  const asked = new Set<string>();
  return new Set(
    tools.filter((tool) => {
      const connectorId = findConnectRequest(tool)?.connectorId;
      if (connectorId === undefined) return false;
      if (asked.has(connectorId)) return true;
      asked.add(connectorId);
      return false;
    }),
  );
}

// A denied call carries `failed` so the model is told it did not happen.
// Counting it as a failure tells the user their own decision broke something.
function isDeniedToolEntry(tool: ToolEntry): boolean {
  return tool.approved === false;
}

function isFailedToolEntry(tool: ToolEntry): boolean {
  return (
    tool.status === 'failed' &&
    !isDeniedToolEntry(tool) &&
    missingPermissionSentence(findConnectRequest(tool)) === null
  );
}

function stableId(tool: ToolEntry, index: number): string {
  if (tool.id) return tool.id;
  return `tool-${index}-${tool.name}`;
}

function toToolCallStatus(status: ToolEntry['status']): ToolCallStatus {
  switch (status) {
    case 'running':
      return 'running';
    case 'completed':
      return 'complete';
    case 'failed':
      return 'error';
    case 'awaiting_approval':
      return 'awaiting_approval';
    case 'awaiting_device':
      return 'awaiting_device';
    default:
      return 'pending';
  }
}

function buildParameters(
  args?: string,
  parameters?: Record<string, unknown>,
): Record<string, unknown> | undefined {
  if (parameters && Object.keys(parameters).length > 0) return parameters;
  if (args) return { input: args };
  return undefined;
}

function groupTools(tools: ToolEntry[]): EntryGroup[] {
  const groups: EntryGroup[] = [];
  let current: EntryGroup | null = null;

  for (const tool of tools) {
    if (tool.parallelGroup && current?.parallelGroup === tool.parallelGroup) {
      current.entries.push(tool);
    } else {
      current = { parallelGroup: tool.parallelGroup, entries: [tool] };
      groups.push(current);
    }
  }

  return groups;
}

function buildCompactSummary(tools: ToolEntry[]): string {
  type Bucket = 'connector' | ToolStepKind;

  const connectorNames = new Set<string>();
  for (const tool of tools) {
    const described = describeMcpTool(tool.name);
    if (described) connectorNames.add(described.serverLabel);
  }

  function categorize(name: string): Bucket {
    return parseQualifiedMcpToolName(name) ? 'connector' : toolStepKind(name);
  }

  const counts = new Map<Bucket, number>();
  const order: Bucket[] = [];

  for (const tool of tools) {
    const b = categorize(tool.name);
    if (!counts.has(b)) {
      counts.set(b, 0);
      order.push(b);
    }
    counts.set(b, counts.get(b)! + 1);
  }

  function phrase(bucket: Bucket, count: number): string {
    const n = count;
    switch (bucket) {
      case 'connector': {
        if (connectorNames.size === 1) {
          const only = [...connectorNames][0]!;
          return translateUiPlural(
            'chat',
            'counts.toolSummaryIntegrationUses',
            n,
            {
              one: 'used the {{name}} integration',
              other: 'used the {{name}} integration {{count}} times',
            },
            { name: only },
          );
        }
        return translateUiPlural('chat', 'counts.toolSummaryIntegrations', connectorNames.size, {
          one: 'used {{count}} integration',
          other: 'used {{count}} integrations',
        });
      }
      case 'command':
        return translateUiPlural('chat', 'counts.toolSummaryCommands', n, {
          one: 'ran a command',
          other: 'ran {{count}} commands',
        });
      case 'code':
        return translateUi('chat', 'toolSummary.ranCode', 'ran code');
      case 'file-create':
        return translateUiPlural('chat', 'counts.toolSummaryCreatedFiles', n, {
          one: 'created a file',
          other: 'created {{count}} files',
        });
      case 'file-edit':
        return translateUiPlural('chat', 'counts.toolSummaryEditedFiles', n, {
          one: 'edited a file',
          other: 'edited {{count}} files',
        });
      case 'file-read':
        return translateUiPlural('chat', 'counts.toolSummaryReadFiles', n, {
          one: 'read a file',
          other: 'read {{count}} files',
        });
      case 'web-search':
        return translateUi('chat', 'toolSummary.searchedWeb', 'searched the web');
      case 'web-fetch':
        return translateUiPlural('chat', 'counts.toolSummaryFetchedPages', n, {
          one: 'fetched a page',
          other: 'fetched {{count}} pages',
        });
      case 'codebase-search':
        return translateUi('chat', 'toolSummary.searchedCodebase', 'searched the codebase');
      case 'list':
        return translateUiPlural('chat', 'counts.toolSummaryListedDirectories', n, {
          one: 'listed a directory',
          other: 'listed {{count}} directories',
        });
      case 'file-search':
        return translateUi('chat', 'toolSummary.searchedFiles', 'searched your files');
      case 'place-search':
        return translateUi('chat', 'toolSummary.searchedPlaces', 'searched for places');
      case 'weather':
        return translateUi('chat', 'toolSummary.checkedWeather', 'checked the weather');
      case 'image':
        return translateUiPlural('chat', 'counts.toolSummaryImages', n, {
          one: 'created an image',
          other: 'created {{count}} images',
        });
      case 'memory-save':
        return translateUi('chat', 'toolSummary.savedMemory', 'saved to memory');
      case 'memory-search':
        return translateUi('chat', 'toolSummary.checkedMemory', 'checked memory');
      case 'tool':
        return translateUiPlural('chat', 'counts.stepUsedTools', n, {
          one: 'used a tool',
          other: 'used {{count}} tools',
        });
    }
  }

  if (order.length === 0) return translateUi('chat', 'toolSummary.usedTools', 'Used tools');

  const phrases = order.map((b) => phrase(b, counts.get(b)!));

  const [first, ...rest] = phrases;
  const capitalized = (first ?? '').charAt(0).toUpperCase() + (first ?? '').slice(1);

  if (rest.length === 0) return capitalized;
  if (rest.length === 1) return `${capitalized}, ${rest[0]}`;
  const last = rest.pop()!;
  return `${capitalized}, ${rest.join(', ')}, ${last}`;
}

/** The one line of a run whose every step waits for the same missing permission. */
function onlyMissingPermission(tools: ToolEntry[]): string | null {
  const sentences = new Set(
    tools.map((tool) => missingPermissionSentence(findConnectRequest(tool))),
  );
  return sentences.size === 1 ? ([...sentences][0] ?? null) : null;
}

const COMPACT_THRESHOLD = 3;
const LAPSED_STEP_LEAD = 'Did not run';

function withoutRawOutput(toolCall: ToolCall): ToolCall {
  const next: ToolCall = { ...toolCall };
  delete next.result;
  delete next.error;
  return next;
}

function TimelineStepRow({
  tool,
  toolCall,
  showParameters,
  searchSources,
  onApprove,
  onReject,
  expired,
  onResend,
  onRetryTurn,
  renderInputRequest,
  renderApprovalRequest,
  codeRunConversationId,
  lineAbove,
  askedForAbove,
}: {
  tool: ToolEntry;
  toolCall: ToolCall;
  showParameters: boolean;
  /** The line over the steps; a step that would only repeat it shows its card alone. */
  lineAbove: string;
  /** An earlier step shows the card that connects this step's app. */
  askedForAbove: boolean;
  searchSources?: ResearchSource[];
  onApprove?: (toolCallId: string) => void;
  onReject?: (toolCallId: string) => void;
  expired?: boolean;
  onResend?: (toolCallId: string) => void;
  onRetryTurn?: () => void;
  renderInputRequest?: (tool: ToolEntry) => ReactNode;
  renderApprovalRequest?: (toolCallId: string) => ReactNode;
  codeRunConversationId?: string;
}) {
  const mcpTool = parseQualifiedMcpToolName(tool.name);
  const rerunCode = toolCall.parameters?.['code'];
  const rerunLanguage = toolCall.parameters?.['language'];
  const canRunAgain =
    codeRunConversationId !== undefined &&
    tool.name === CHAT_CODE_RUN_TOOL_NAME &&
    (tool.status === 'completed' || tool.status === 'failed') &&
    typeof rerunCode === 'string' &&
    rerunCode.trim() !== '';
  const filename = mcpTool ? null : getFileName(tool.args);
  const hasFile = filename != null;
  const StepIcon = hasFile ? null : getToolIcon(tool.name, null);
  const isWebSearch = isWebSearchTool(tool.name);
  const hasSources = isWebSearch && searchSources && searchSources.length > 0;

  const connectRequest = useMemo(() => findConnectRequest(tool), [tool]);

  const missingPermission = missingPermissionSentence(connectRequest);

  const humanLabel =
    missingPermission ??
    tool.summary ??
    humanizeToolName(tool.name, tool.args, tool.parameters, tool.statusPhrase);
  const displayToolCall: ToolCall = connectRequest
    ? {
        ...withoutRawOutput(toolCall),
        name: humanLabel,
        ...(missingPermission ? { status: 'complete' as const } : {}),
      }
    : { ...toolCall, name: humanLabel };
  const approvalRequest =
    tool.status === 'awaiting_approval' && tool.toolCallId
      ? renderApprovalRequest?.(tool.toolCallId)
      : null;

  if (missingPermission !== null && askedForAbove) return null;

  return (
    <div className="flex flex-col gap-0.5">
      {missingPermission !== null && missingPermission === lineAbove ? null : (
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 shrink-0">
            {hasFile ? (
              <FileTypeIcon filename={filename} className="h-4 w-4 text-muted-foreground" />
            ) : StepIcon ? (
              <StepIcon className="h-4 w-4 text-muted-foreground" />
            ) : null}
          </div>
          {/* A web-search step has no request or response payload and shows its
            result count below, so it gets a plain label rather than an empty
            expandable card. */}
          <div className="flex-1 min-w-0">
            {approvalRequest ??
              (isWebSearch ? (
                <span className="text-sm text-foreground">{humanLabel}</span>
              ) : (
                <ToolCallCard
                  toolCall={displayToolCall}
                  showParameters={showParameters}
                  onApprove={onApprove}
                  onReject={onReject}
                  expired={expired}
                  onResend={onResend}
                />
              ))}
          </div>
        </div>
      )}
      {hasFile && (
        <div className="ps-7">
          <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 max-w-full">
            <span className="truncate font-mono text-caption text-muted-foreground">
              {filename}
            </span>
          </span>
        </div>
      )}
      {connectRequest && !askedForAbove && (
        <div className="ps-7 mt-1.5">
          <ConnectorConnectCard
            request={connectRequest}
            {...(onRetryTurn ? { onRetryTurn } : {})}
          />
        </div>
      )}
      {hasSources && (
        <div className="ps-7 mt-1 text-xs text-muted-foreground">
          {translateUiPlural('chat', 'counts.sources', searchSources!.length, {
            one: '{{count}} source',
            other: '{{count}} sources',
          })}
        </div>
      )}
      {canRunAgain ? (
        <div className="ps-7 mt-1.5">
          <CodeRunAgain
            conversationId={codeRunConversationId}
            language={typeof rerunLanguage === 'string' ? rerunLanguage : 'python'}
            code={rerunCode}
          />
        </div>
      ) : null}
      {tool.status === 'awaiting_input' && renderInputRequest ? (
        <div className="ps-7 mt-1.5">{renderInputRequest(tool)}</div>
      ) : null}
    </div>
  );
}

function stepLabel(tool: ToolEntry): string {
  return humanizeToolName(tool.name, tool.args, tool.parameters, tool.statusPhrase);
}

function buildToolAnnouncement(tools: ToolEntry[]): string {
  if (tools.length === 0) return '';

  const awaiting = tools.find((t) => t.status === 'awaiting_approval');
  if (awaiting) {
    return `Approval needed: ${stepLabel(awaiting)}`;
  }

  const needsInput = tools.find((t) => t.status === 'awaiting_input');
  if (needsInput) {
    return `Input needed: ${humanizeToolName(needsInput.name, needsInput.args, needsInput.parameters, needsInput.statusPhrase)}`;
  }

  const connectTool = tools.map(findConnectRequest).find((r) => r !== null);
  if (connectTool) return `Connection required: ${connectTool.connectorName}`;

  const running = [...tools].reverse().find((t) => t.status === 'running');
  if (running) {
    return `Running: ${humanizeToolName(running.name, running.args, running.parameters, running.statusPhrase)}`;
  }

  const denied = tools.filter(isDeniedToolEntry).length;
  const failed = tools.filter(isFailedToolEntry).length;
  if (failed > 0) {
    return translateUiPlural('chat', 'counts.toolCallsFailed', failed, {
      one: '{{count}} tool call failed',
      other: '{{count}} tool calls failed',
    });
  }
  if (denied > 0) {
    return translateUiPlural('chat', 'counts.toolCallsDenied', denied, {
      one: 'You denied {{count}} tool call',
      other: 'You denied {{count}} tool calls',
    });
  }

  if (tools.some((t) => t.status === 'pending')) return 'Tool calls queued';
  return 'Tool run complete';
}

function ToolTimeline({
  tools,
  className,
  compact: compactProp,
  searchSources,
  searchQuery: _searchQuery,
  onApprove,
  onReject,
  expired,
  onResend,
  onRetryTurn,
  renderInputRequest,
  renderApprovalRequest,
  approvalAskedElsewhere = false,
  approvalAction,
  codeRunConversationId,
}: ToolTimelineProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [userForcedClosed, setUserForcedClosed] = useState(false);
  const [compactExpanded, setCompactExpanded] = useState(false);

  const hasRunning = useMemo(() => tools.some((t) => t.status === 'running'), [tools]);
  const hasAwaiting = useMemo(
    () => tools.some((t) => t.status === 'awaiting_approval' || t.status === 'awaiting_input'),
    [tools],
  );
  const askedHere = useMemo(
    () =>
      tools.some(
        (t) =>
          (t.status === 'awaiting_approval' && !approvalAskedElsewhere) ||
          t.status === 'awaiting_input',
      ),
    [approvalAskedElsewhere, tools],
  );
  const lapsedStep = expired ? tools.find((t) => t.status === 'awaiting_approval') : undefined;
  const waitingStep = approvalAskedElsewhere
    ? tools.find((t) => t.status === 'awaiting_approval')
    : undefined;
  const errorCount = useMemo(() => tools.filter(isFailedToolEntry).length, [tools]);
  const deniedCount = useMemo(() => tools.filter(isDeniedToolEntry).length, [tools]);
  const hasConnectRequest = useMemo(
    () => tools.some((t) => findConnectRequest(t) !== null),
    [tools],
  );

  const isCompact =
    compactProp !== undefined
      ? compactProp
      : !hasRunning && !hasAwaiting && !hasConnectRequest && tools.length > COMPACT_THRESHOLD;

  const prevHasRunning = useRef(hasRunning);
  useEffect(() => {
    if (prevHasRunning.current && !hasRunning) {
      setUserForcedClosed(false);
    }
    prevHasRunning.current = hasRunning;
  }, [hasRunning]);

  const isOpen = userForcedClosed ? false : askedHere || hasConnectRequest || isExpanded;

  const groups = useMemo(() => groupTools(tools), [tools]);
  const askedForAbove = useMemo(() => stepsAskedForAbove(tools), [tools]);
  const summary = useMemo(
    () =>
      waitingStep
        ? translateUi('chat', 'question.waiting', 'Waiting for your answer')
        : lapsedStep
          ? `${LAPSED_STEP_LEAD}: ${stepLabel(lapsedStep)}`
          : (onlyMissingPermission(tools) ?? buildCompactSummary(tools)),
    [lapsedStep, tools, waitingStep],
  );

  const runningPhrase = useMemo(() => {
    const running = [...tools].reverse().find((t) => t.status === 'running');
    return running?.statusPhrase ?? 'Working...';
  }, [tools]);

  const [runningSinceMs, setRunningSinceMs] = useState(() => Date.now());
  const [timedPhrase, setTimedPhrase] = useState(runningPhrase);
  if (timedPhrase !== runningPhrase) {
    setTimedPhrase(runningPhrase);
    setRunningSinceMs(Date.now());
  }

  const handleToggle = useCallback(() => {
    if (isOpen) {
      setUserForcedClosed(true);
      setIsExpanded(false);
    } else {
      setUserForcedClosed(false);
      setIsExpanded(true);
    }
  }, [isOpen]);

  const announcement = useMemo(
    () => (lapsedStep ? summary : buildToolAnnouncement(tools)),
    [lapsedStep, summary, tools],
  );

  const prefersReducedMotion = useReducedMotion();

  if (tools.length === 0) return null;

  if (isCompact && !compactExpanded) {
    return (
      <div className={cn('flex items-center', className)}>
        <span className="sr-only" aria-live="polite" aria-atomic="true">
          {announcement}
        </span>
        <button
          type="button"
          onClick={() => setCompactExpanded(true)}
          className="flex items-center gap-1.5 rounded-md py-0.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
          aria-expanded={false}
        >
          <span>{summary}</span>
          {errorCount > 0 && <span className="text-danger-text text-xs">{errorCount} failed</span>}
          {deniedCount > 0 && <span className="text-xs">{deniedCount} denied</span>}
          <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div className={cn('', className)} aria-busy={hasRunning}>
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </span>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={isCompact ? () => setCompactExpanded(false) : handleToggle}
          aria-expanded={isCompact ? true : isOpen}
          className="flex min-w-0 max-w-full items-center gap-1 rounded-md py-0.5 text-start text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          {hasRunning ? <RunningRing className="me-1" /> : null}
          <span className="min-w-0">
            {hasRunning ? (
              <span className="chat-activity-shimmer">
                <WaitingActivityLabel label={runningPhrase} startedAtMs={runningSinceMs} />
              </span>
            ) : (
              <>
                {summary}
                {errorCount > 0 && (
                  <span className="text-danger-text ms-1.5 text-xs">{errorCount} failed</span>
                )}
                {deniedCount > 0 && <span className="ms-1.5 text-xs">{deniedCount} denied</span>}
              </>
            )}
          </span>
          <motion.span
            animate={{ rotate: isOpen || (isCompact && compactExpanded) ? 90 : 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
            className="shrink-0"
          >
            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          </motion.span>
        </button>
        {waitingStep ? approvalAction : null}
      </div>

      <AnimatePresence initial={false}>
        {(isOpen || (isCompact && compactExpanded)) && (
          <motion.div
            initial={prefersReducedMotion ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={prefersReducedMotion ? { height: 'auto', opacity: 1 } : { height: 0, opacity: 0 }}
            transition={
              prefersReducedMotion
                ? { duration: 0 }
                : {
                    height: { duration: 0.2, ease: 'easeInOut' },
                    opacity: { duration: 0.15 },
                  }
            }
            className="overflow-hidden"
          >
            <div className="relative mt-2 ps-2">
              <div className="absolute start-4 top-2 bottom-6 w-px bg-border" aria-hidden="true" />
              <div className="space-y-3">
                {(() => {
                  let sourcesAttached = false;

                  return groups.map((group, gi) => {
                    const isParallel = group.parallelGroup != null && group.entries.length > 1;

                    if (isParallel) {
                      return (
                        <div
                          key={group.parallelGroup ?? gi}
                          className="border-s-2 border-border ps-2 py-0.5 space-y-3 ms-2"
                        >
                          <div className="flex items-center gap-1 mb-0.5">
                            <GitBranch className="h-3 w-3 shrink-0 text-muted-foreground" />
                            <span className="text-caption text-muted-foreground">Parallel</span>
                          </div>
                          {group.entries.map((tool, ti) => {
                            const id = stableId(tool, gi * 100 + ti);
                            const toolCall: ToolCall = {
                              id,
                              name: tool.name,
                              status: toToolCallStatus(tool.status),
                              durationMs: tool.durationMs,
                              parameters: buildParameters(tool.args, tool.parameters),
                              result: tool.result,
                              error: tool.error,
                            };
                            const attachSources =
                              !sourcesAttached &&
                              isWebSearchTool(tool.name) &&
                              searchSources &&
                              searchSources.length > 0;
                            if (attachSources) sourcesAttached = true;
                            return (
                              <TimelineStepRow
                                key={id}
                                tool={tool}
                                toolCall={toolCall}
                                showParameters={Boolean(tool.args ?? tool.parameters)}
                                searchSources={attachSources ? searchSources : undefined}
                                onApprove={onApprove}
                                onReject={onReject}
                                expired={expired}
                                onResend={onResend}
                                onRetryTurn={onRetryTurn}
                                renderInputRequest={renderInputRequest}
                                renderApprovalRequest={renderApprovalRequest}
                                codeRunConversationId={codeRunConversationId}
                                lineAbove={summary}
                                askedForAbove={askedForAbove.has(tool)}
                              />
                            );
                          })}
                        </div>
                      );
                    }

                    return group.entries.map((tool, ti) => {
                      const id = stableId(tool, gi * 100 + ti);
                      const toolCall: ToolCall = {
                        id: tool.toolCallId ?? id,
                        name: tool.name,
                        status: toToolCallStatus(tool.status),
                        durationMs: tool.durationMs,
                        parameters: buildParameters(tool.args, tool.parameters),
                        result: tool.result,
                        error: tool.error,
                        // Only while the decision is still open. A stored entry
                        // keeps this flag, and the card reads it as "waiting for
                        // your approval" long after the call ran.
                        requiresApproval:
                          tool.status === 'awaiting_approval' ? tool.requiresApproval : undefined,
                        ...(tool.deviceName
                          ? {
                              deviceStep: {
                                deviceName: tool.deviceName,
                                onThisDevice: isDesktopHost() && !tool.onOtherDevice,
                              },
                            }
                          : {}),
                      };
                      const attachSources =
                        !sourcesAttached &&
                        isWebSearchTool(tool.name) &&
                        searchSources &&
                        searchSources.length > 0;
                      if (attachSources) sourcesAttached = true;
                      return (
                        <TimelineStepRow
                          key={id}
                          tool={tool}
                          toolCall={toolCall}
                          showParameters={Boolean(tool.args ?? tool.parameters)}
                          searchSources={attachSources ? searchSources : undefined}
                          onApprove={onApprove}
                          onReject={onReject}
                          expired={expired}
                          onResend={onResend}
                          onRetryTurn={onRetryTurn}
                          renderInputRequest={renderInputRequest}
                          renderApprovalRequest={renderApprovalRequest}
                          codeRunConversationId={codeRunConversationId}
                          lineAbove={summary}
                          askedForAbove={askedForAbove.has(tool)}
                        />
                      );
                    });
                  });
                })()}

                {!hasRunning && !hasAwaiting && !hasConnectRequest && errorCount === 0 && (
                  <div className="flex items-center gap-2 pt-1">
                    <CircleCheck
                      className="w-4 h-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span className="text-sm text-foreground">{runStatusLabel('completed')}</span>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const MemoizedToolTimeline = memo(ToolTimeline, (prev, next) => {
  if (prev.className !== next.className) return false;
  if (prev.compact !== next.compact) return false;
  if (prev.searchQuery !== next.searchQuery) return false;
  if ((prev.searchSources?.length ?? 0) !== (next.searchSources?.length ?? 0)) return false;
  if (prev.onApprove !== next.onApprove || prev.onReject !== next.onReject) return false;
  if (prev.expired !== next.expired || prev.onResend !== next.onResend) return false;
  if (prev.onRetryTurn !== next.onRetryTurn) return false;
  if (prev.renderInputRequest !== next.renderInputRequest) return false;
  if (prev.renderApprovalRequest !== next.renderApprovalRequest) return false;
  if (prev.approvalAskedElsewhere !== next.approvalAskedElsewhere) return false;
  if (prev.approvalAction !== next.approvalAction) return false;
  if (prev.codeRunConversationId !== next.codeRunConversationId) return false;
  if (prev.tools.length !== next.tools.length) return false;

  for (let i = 0; i < prev.tools.length; i++) {
    const p = prev.tools[i];
    const n = next.tools[i];
    if (
      !p ||
      !n ||
      p.name !== n.name ||
      p.status !== n.status ||
      p.durationMs !== n.durationMs ||
      p.args !== n.args ||
      p.parallelGroup !== n.parallelGroup ||
      p.error !== n.error ||
      p.result !== n.result ||
      p.requiresApproval !== n.requiresApproval ||
      p.approvalReview !== n.approvalReview ||
      p.parameters !== n.parameters ||
      p.approved !== n.approved ||
      p.toolCallId !== n.toolCallId ||
      p.inputRequests !== n.inputRequests ||
      p.statusPhrase !== n.statusPhrase ||
      p.summary !== n.summary ||
      p.deviceName !== n.deviceName ||
      p.onOtherDevice !== n.onOtherDevice
    ) {
      return false;
    }
  }

  return true;
});

MemoizedToolTimeline.displayName = 'ToolTimeline';

export { MemoizedToolTimeline as ToolTimeline };
