'use client';

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Brain,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  ExternalLink,
  FileText,
  FolderOpen,
  Globe,
  MessageSquareText,
  Monitor,
  TerminalSquare,
} from '@agiworkforce/icons';
import type {
  AgentActivityEntry,
  AgentActivityState,
  AgentActivityToolEntry,
} from '@agiworkforce/client-runtime';
import { useUiTranslation } from '@agiworkforce/ui';
import {
  agiWorkPlanSentence,
  buildAgentActivitySummary,
  getManagedModelPresentationLabel,
  useCapability,
} from '@agiworkforce/unified-chat';
import {
  isAutoModeModelId,
  runStatusLabel,
  toolCallStatusLabel,
  type CloudWorkMode,
} from '@agiworkforce/types';
import type { Message } from '@shared/stores/web-chat-store';
import { cn } from '@shared/lib/utils';
import { useChatStore } from '@shared/stores/web-chat-store';
import { useDetachedWindowTitle } from '@/features/desktop-host/components/PanelWindow';
import type { PanelWindowControls } from '@/features/desktop-host/lib/panel-windows';
import {
  workDockTitle,
  TASK_DOCK_BROWSER_ACTIVE,
  TASK_DOCK_CHIPS_OVERFLOW_LABEL,
  TASK_DOCK_CONNECTORS_LABEL,
  TASK_DOCK_KNOWLEDGE_LABEL,
  TASK_DOCK_PROGRESS_EMPTY,
  TASK_DOCK_STEPS_LABEL,
  TASK_DOCK_TERMINAL_ACTIVE,
} from '../../lib/agi-work';
import { useDesktopHost } from '@/features/desktop-host/lib/host';
import { supportsDirectoryPicker, useCoworkFolderStore } from '@shared/stores/cowork-folder-store';
import {
  ROW_LABEL_FOLDER,
  ROW_LABEL_LOCAL_FOLDER,
  requestLocalFolderAttach,
} from '../Composer/ComposerPlusMenu';
import { PANEL_ROW_CLASS, PanelRow } from '../side-panel/PanelRow';
import { pageTab, showTab, useSidePanelStore } from '../side-panel/side-panel-store';
import { OutputsList, useTaskDockSummary } from './OutputsList';
import { OverviewSection, OverviewSections } from './OverviewSection';
import {
  connectorDisplayName,
  type TaskDockContextItem,
  type TaskDockSource,
  type TaskDockStep,
  type TaskDockStepStatus,
  type TaskDockSummary,
} from './taskDockSummary';

const AGI_WORK_MODE: CloudWorkMode = 'agiwork';
const RUN_TICK_INTERVAL_MS = 1_000;
const DOCK_CHEVRON_CLASS =
  'h-3.5 w-3.5 text-muted-foreground transition-transform group-open:rotate-90 motion-reduce:transition-none';
const DOCK_ACTION_CLASS =
  'flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-[var(--chat-surface-hover)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none pointer-coarse:h-11 pointer-coarse:w-11';
const STEP_SUMMARY_CLASS =
  'flex min-w-0 cursor-pointer list-none items-start gap-2 rounded-md marker:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden';
const CHIP_CLASS =
  'inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-md bg-[var(--chat-surface-hover)] px-2.5 py-1 text-sm text-muted-foreground';
const MAX_STEP_CHIPS = 4;
const MAX_STACKED_CONNECTOR_MARKS = 3;
const PLAN_STEP_PROGRESS_ID_PREFIX = 'agiwork:plan:';
const FILE_INPUT_KEYS = ['file_path', 'path', 'notebook_path'] as const;
const FILE_EXTENSION_PATTERN = /\.[A-Za-z0-9]+$/;
const PATH_SEPARATOR_PATTERN = /[\\/]/;
const PAUSED_STATUS_LABEL = 'Paused';
const DEVICE_STATUS_LABEL = 'Waiting for your device';
const PARTIAL_STATUS_LABEL = 'Finished with errors';
const IDLE_STATUS_LABEL = 'Ready';
const CHAT_DETAILS_DATE_FORMAT: Intl.DateTimeFormatOptions = {
  dateStyle: 'medium',
  timeStyle: 'short',
};

interface WorkSessionPanelProps {
  messages: Message[];
  agiWork?: boolean;
  windowControls?: PanelWindowControls;
  /** Told when something opened in the side panel, so a card over the chat can go. */
  onOpened?: () => void;
}

function statusLabel(status: TaskDockSummary['status']): string {
  switch (status) {
    case 'pending':
      return runStatusLabel('queued');
    case 'running':
      return runStatusLabel('running');
    case 'awaiting-approval':
      return toolCallStatusLabel('awaiting_approval');
    case 'awaiting-device':
      return DEVICE_STATUS_LABEL;
    case 'paused':
      return PAUSED_STATUS_LABEL;
    case 'completed':
      return runStatusLabel('completed');
    case 'partial':
      return PARTIAL_STATUS_LABEL;
    case 'failed':
      return runStatusLabel('failed');
    case 'cancelled':
      return runStatusLabel('cancelled');
    default:
      return IDLE_STATUS_LABEL;
  }
}

function StatusIcon({ status }: { status: TaskDockStepStatus }) {
  if (status === 'completed') {
    return <CircleCheck className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />;
  }
  if (status === 'running') {
    return (
      <span
        className="block h-2.5 w-2.5 animate-pulse rounded-full bg-primary motion-reduce:animate-none"
        aria-hidden="true"
      />
    );
  }
  if (status === 'failed' || status === 'cancelled') {
    return <CircleAlert className="h-3.5 w-3.5 text-danger" aria-hidden="true" />;
  }
  if (
    status === 'partial' ||
    status === 'awaiting-approval' ||
    status === 'awaiting-device' ||
    status === 'paused'
  ) {
    return <CircleAlert className="h-3.5 w-3.5 text-warning-text" aria-hidden="true" />;
  }
  return (
    <span
      className="block h-3 w-3 rounded-full border border-muted-foreground"
      aria-hidden="true"
    />
  );
}

interface StepChip {
  id: string;
  kind: 'command' | 'file';
  label: string;
  title: string;
}

interface StepRow {
  step: TaskDockStep;
  chips: StepChip[];
}

interface StepGroup {
  id: string;
  header: TaskDockStep | null;
  rows: StepRow[];
  connectors: string[];
}

/** Completed steps kept in view above the current one; older ones fold away. */
const EARLIER_STEPS_KEEP = 2;
const EARLIER_STEPS_MIN_FOLD = 2;

function earlierStepsLabel(count: number): string {
  return count === 1 ? '1 earlier step' : `${count} earlier steps`;
}

interface ProgressItem {
  key: string;
  done: boolean;
  node: React.ReactNode;
}

function progressItems(groups: readonly StepGroup[]): ProgressItem[] {
  return groups.flatMap((group): ProgressItem[] => {
    const groupDone =
      group.rows.length > 0
        ? group.rows.every((row) => row.step.status === 'completed')
        : group.header?.status === 'completed';
    if (group.header) {
      return [
        { key: group.id, done: groupDone, node: <StepGroupItem key={group.id} group={group} /> },
      ];
    }
    return [
      ...group.rows.map((row) => ({
        key: row.step.id,
        done: row.step.status === 'completed',
        node: <StepRowView key={row.step.id} row={row} />,
      })),
      ...(group.connectors.length > 0
        ? [
            {
              key: `${group.id}:connectors`,
              done: groupDone,
              node: (
                <li key={`${group.id}:connectors`}>
                  <ConnectorsChip names={group.connectors} />
                </li>
              ),
            },
          ]
        : []),
    ];
  });
}

interface ActiveTool {
  mode: 'terminal' | 'browser';
  detail: string;
}

function inputString(input: unknown, keys: readonly string[]): string | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined;
  const record = input as Record<string, unknown>;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

function pathBaseName(path: string): string {
  return path.split(PATH_SEPARATOR_PATTERN).filter(Boolean).pop() ?? path;
}

function commandOf(entry: AgentActivityToolEntry): string | undefined {
  const reported = entry.command?.trim();
  if (reported) return reported;
  return entry.category === 'shell' ? inputString(entry.input, ['command']) : undefined;
}

function filePathsOf(entry: AgentActivityToolEntry): Array<{ path: string; title: string }> {
  if (entry.files?.length) {
    return entry.files.map((file) => ({ path: file.path, title: `${file.change} ${file.path}` }));
  }
  if (entry.category !== 'filesystem') return [];
  const path = inputString(entry.input, FILE_INPUT_KEYS);
  return path ? [{ path, title: path }] : [];
}

function chipsFor(stepId: string, entry: AgentActivityEntry | undefined): StepChip[] {
  if (entry?.kind !== 'tool') return [];
  const chips: StepChip[] = [];
  const command = commandOf(entry);
  if (command) {
    chips.push({ id: `${stepId}:command`, kind: 'command', label: command, title: command });
  }
  const seen = new Set<string>();
  for (const file of filePathsOf(entry)) {
    if (seen.has(file.path)) continue;
    seen.add(file.path);
    chips.push({
      id: `${stepId}:file:${file.path}`,
      kind: 'file',
      label: pathBaseName(file.path),
      title: file.title,
    });
  }
  return chips;
}

function isPlanStepEntry(entry: AgentActivityEntry | undefined): boolean {
  return entry?.kind === 'progress' && entry.progressId.startsWith(PLAN_STEP_PROGRESS_ID_PREFIX);
}

function activityEntriesByStepId(messages: readonly Message[]): Map<string, AgentActivityEntry> {
  const entries = new Map<string, AgentActivityEntry>();
  for (const message of messages) {
    for (const entry of message.metadata?.agentActivity?.entries ?? []) {
      entries.set(`${message.id}:${entry.id}`, entry);
    }
  }
  return entries;
}

function groupSteps(steps: readonly TaskDockStep[], messages: readonly Message[]): StepGroup[] {
  const entries = activityEntriesByStepId(messages);
  const groups: StepGroup[] = [];
  let current: StepGroup = { id: 'ungrouped', header: null, rows: [], connectors: [] };
  const close = () => {
    if (current.header || current.rows.length > 0) groups.push(current);
  };
  for (const step of steps) {
    const entry = entries.get(step.id);
    if (isPlanStepEntry(entry)) {
      close();
      current = { id: step.id, header: step, rows: [], connectors: [] };
      continue;
    }
    current.rows.push({ step, chips: chipsFor(step.id, entry) });
    if (entry?.kind === 'tool' && (entry.category === 'connector' || entry.category === 'mcp')) {
      const name = connectorDisplayName(entry.name, entry.summary);
      if (name && !current.connectors.includes(name)) current.connectors.push(name);
    }
  }
  close();
  return groups;
}

function recalledMemories(output: unknown): string[] {
  let value = output;
  if (typeof output === 'string') {
    try {
      value = JSON.parse(output);
    } catch {
      return [];
    }
  }
  if (!value || typeof value !== 'object') return [];
  const memories = (value as { memories?: unknown }).memories;
  if (!Array.isArray(memories)) return [];
  return memories.filter(
    (memory): memory is string => typeof memory === 'string' && memory.trim().length > 0,
  );
}

function collectRecalledKnowledge(messages: readonly Message[]): string[] {
  const recalled = new Set<string>();
  for (const message of messages) {
    for (const entry of message.metadata?.agentActivity?.entries ?? []) {
      if (entry.kind !== 'tool' || entry.category !== 'memory' || entry.status !== 'completed') {
        continue;
      }
      for (const memory of recalledMemories(entry.output)) recalled.add(memory.trim());
    }
  }
  return Array.from(recalled);
}

function activeToolOf(activity: AgentActivityState | null): ActiveTool | null {
  if (activity?.status !== 'running') return null;
  for (let index = activity.entries.length - 1; index >= 0; index -= 1) {
    const entry = activity.entries[index];
    if (entry?.kind !== 'tool' || entry.status !== 'running') continue;
    const command = commandOf(entry);
    if (command) return { mode: 'terminal', detail: command };
    const url = entry.category === 'web-fetch' ? inputString(entry.input, ['url']) : undefined;
    return url ? { mode: 'browser', detail: url } : null;
  }
  return null;
}

function isFilePath(path: string): boolean {
  return FILE_EXTENSION_PATTERN.test(pathBaseName(path));
}

function StepChips({ chips }: { chips: readonly StepChip[] }) {
  if (chips.length === 0) return null;
  const shown = chips.slice(0, MAX_STEP_CHIPS);
  const hidden = chips.length - shown.length;
  return (
    <ul className="mt-1.5 flex flex-wrap gap-1.5" data-testid="task-dock-step-chips">
      {shown.map((chip) => (
        <li key={chip.id} className={CHIP_CLASS} title={chip.title}>
          {chip.kind === 'command' ? (
            <TerminalSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span className={cn('truncate', chip.kind === 'command' && 'font-mono')}>
            {chip.label}
          </span>
        </li>
      ))}
      {hidden > 0 && (
        <li className={CHIP_CLASS}>{`+${hidden} ${TASK_DOCK_CHIPS_OVERFLOW_LABEL}`}</li>
      )}
    </ul>
  );
}

function ConnectorsChip({ names }: { names: readonly string[] }) {
  return (
    <details className="group" data-testid="task-dock-connectors">
      <summary
        className={cn(
          CHIP_CLASS,
          'cursor-pointer list-none marker:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden',
        )}
      >
        <span className="flex items-center -space-x-1" aria-hidden="true">
          {names.slice(0, MAX_STACKED_CONNECTOR_MARKS).map((name) => (
            <span
              key={name}
              className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--chat-surface-elevated)] text-caption font-semibold text-muted-foreground ring-2 ring-[var(--chat-surface-hover)]"
            >
              {name.charAt(0).toUpperCase()}
            </span>
          ))}
        </span>
        <span>{TASK_DOCK_CONNECTORS_LABEL}</span>
        <span className="tabular-nums">{names.length}</span>
        <ChevronRight className={DOCK_CHEVRON_CLASS} aria-hidden="true" />
      </summary>
      <ul className="mt-1.5 space-y-1 ps-2 text-sm text-foreground">
        {names.map((name) => (
          <li key={name} className="truncate">
            {name}
          </li>
        ))}
      </ul>
    </details>
  );
}

function KnowledgeRecalled({ items }: { items: readonly string[] }) {
  return (
    <details className="group mt-2" data-testid="task-dock-knowledge">
      <summary className={cn(STEP_SUMMARY_CLASS, 'items-center')}>
        <Brain className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="text-sm text-foreground">{TASK_DOCK_KNOWLEDGE_LABEL}</span>
        <span className="text-sm tabular-nums text-muted-foreground">{items.length}</span>
        <ChevronRight className={DOCK_CHEVRON_CLASS} aria-hidden="true" />
      </summary>
      <ul className="mt-1.5 space-y-1.5 ps-5">
        {items.map((item) => (
          <li key={item} className="line-clamp-3 text-sm text-muted-foreground">
            {item}
          </li>
        ))}
      </ul>
    </details>
  );
}

function ActiveToolHeader({ tool }: { tool: ActiveTool }) {
  const Icon = tool.mode === 'terminal' ? TerminalSquare : Globe;
  return (
    <div
      className="mt-2 rounded-lg bg-[var(--chat-surface-hover)] px-3 py-2"
      data-testid="task-dock-active-tool"
    >
      <p className="flex items-center gap-2 text-sm font-medium text-foreground">
        <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        {tool.mode === 'terminal' ? TASK_DOCK_TERMINAL_ACTIVE : TASK_DOCK_BROWSER_ACTIVE}
      </p>
      <p
        className={cn(
          'mt-1 truncate text-sm text-muted-foreground',
          tool.mode === 'terminal' && 'font-mono',
        )}
        title={tool.detail}
      >
        {tool.detail}
      </p>
    </div>
  );
}

function StepRowView({ row }: { row: StepRow }) {
  const { step, chips } = row;
  return (
    <li className="flex items-start gap-2">
      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
        <StatusIcon status={step.status} />
      </span>
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            'text-sm leading-5',
            step.status === 'completed' ? 'text-muted-foreground' : 'text-foreground',
          )}
        >
          {step.label}
        </p>
        {step.detail && (
          <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{step.detail}</p>
        )}
        <StepChips chips={chips} />
      </div>
    </li>
  );
}

function StepGroupItem({ group }: { group: StepGroup }) {
  const header = group.header;
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  if (!header) return null;
  if (group.rows.length === 0 && group.connectors.length === 0) {
    return <StepRowView row={{ step: header, chips: [] }} />;
  }
  const finished =
    header.status === 'completed' && group.rows.every((row) => row.step.status === 'completed');
  const open = userOpen ?? !finished;
  return (
    <li>
      <details
        open={open}
        onToggle={(event) => {
          if (event.currentTarget.open !== open) setUserOpen(event.currentTarget.open);
        }}
        className="group"
        data-testid="task-dock-step-group"
      >
        <summary className={STEP_SUMMARY_CLASS}>
          <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
            <StatusIcon status={header.status} />
          </span>
          <span
            className={cn(
              'min-w-0 flex-1 text-sm leading-5',
              header.status === 'completed' ? 'text-muted-foreground' : 'text-foreground',
            )}
          >
            {header.label}
          </span>
          <ChevronRight className={cn(DOCK_CHEVRON_CLASS, 'mt-1')} aria-hidden="true" />
        </summary>
        <ul className="mt-2 space-y-2 ps-6">
          {group.rows.map((row) => (
            <StepRowView key={row.step.id} row={row} />
          ))}
          {group.connectors.length > 0 && (
            <li>
              <ConnectorsChip names={group.connectors} />
            </li>
          )}
        </ul>
      </details>
    </li>
  );
}

function formatDetailDate(value: string | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleString(undefined, CHAT_DETAILS_DATE_FORMAT);
}

function answeringModelLabels(messages: readonly Message[]): string[] {
  const labels: string[] = [];
  for (const message of messages) {
    if (message.role !== 'assistant' || !message.model || isAutoModeModelId(message.model)) {
      continue;
    }
    const label = getManagedModelPresentationLabel(message.model);
    if (!labels.includes(label)) labels.push(label);
  }
  return labels;
}

function ContextActions() {
  const canUseWorkingDirectory = useCapability('canUseWorkingDirectory');
  const pickFolder = useCoworkFolderStore((state) => state.pickFolder);
  const folderName = useCoworkFolderStore((state) => state.folderName);
  const desktopHost = useDesktopHost();
  const canPickFolder = canUseWorkingDirectory && supportsDirectoryPicker();
  if (!canPickFolder && desktopHost === null) return null;
  return (
    <>
      {canPickFolder && (
        <button
          type="button"
          onClick={() => void pickFolder()}
          className={DOCK_ACTION_CLASS}
          aria-label={ROW_LABEL_FOLDER}
          title={folderName ? `${ROW_LABEL_FOLDER}: ${folderName}` : ROW_LABEL_FOLDER}
        >
          <FolderOpen className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
      {desktopHost !== null && (
        <button
          type="button"
          onClick={requestLocalFolderAttach}
          className={DOCK_ACTION_CLASS}
          aria-label={ROW_LABEL_LOCAL_FOLDER}
          title={ROW_LABEL_LOCAL_FOLDER}
        >
          <Monitor className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </>
  );
}

/**
 * A connector has no logo we hold, so its row carries the initial of the name
 * the run reported, the way both leaders mark a connector in this list. Every
 * other kind has a real glyph.
 */
function ContextMark({ item }: { item: TaskDockContextItem }) {
  const className = 'h-3.5 w-3.5 text-muted-foreground';
  if (item.kind === 'connector') {
    return <span className="text-caption font-semibold text-muted-foreground">{item.mark}</span>;
  }
  if (item.kind === 'skill') return <BookOpen className={className} aria-hidden="true" />;
  if (item.kind === 'attachment' || (item.kind === 'path' && isFilePath(item.label))) {
    return <FileText className={className} aria-hidden="true" />;
  }
  return <FolderOpen className={className} aria-hidden="true" />;
}

function SourceFavicon({ faviconUrl, host }: { faviconUrl?: string; host: string }) {
  const [failed, setFailed] = useState(false);
  if (!faviconUrl || failed) {
    return <Globe className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />;
  }
  return (
    <img
      src={faviconUrl}
      alt=""
      title={host}
      className="h-4 w-4 rounded-sm"
      onError={() => setFailed(true)}
    />
  );
}

function OverviewSources({ sources }: { sources: readonly TaskDockSource[] }) {
  return (
    <ul>
      {sources.map((source) => {
        const row = (
          <>
            <span className="flex h-4 w-4 shrink-0 items-center justify-center">
              <SourceFavicon
                {...(source.faviconUrl ? { faviconUrl: source.faviconUrl } : {})}
                host={source.host}
              />
            </span>
            <span dir="auto" className="fade-end min-w-0 flex-1">
              {source.title}
            </span>
            <span className="max-w-[45%] shrink-0 truncate text-[13px] text-[var(--chat-text-muted)]">
              {source.host}
            </span>
          </>
        );
        return (
          <li key={source.id}>
            {source.href ? (
              <a
                href={source.href}
                target="_blank"
                rel="noopener noreferrer"
                title={source.title}
                className={cn(PANEL_ROW_CLASS, 'no-underline')}
              >
                {row}
              </a>
            ) : (
              <div className={cn(PANEL_ROW_CLASS, 'hover:bg-transparent')}>{row}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function ConnectionsSection({ context }: { context: readonly TaskDockContextItem[] }) {
  const { t } = useUiTranslation('chat');
  return (
    <OverviewSection
      id="connections"
      label={t('overview.connections', 'Connections')}
      answer={context.map((item) => item.label).join(', ')}
      actions={<ContextActions />}
    >
      <ul>
        {context.map((item) => (
          <li
            key={item.id}
            title={item.label}
            className={cn(PANEL_ROW_CLASS, 'hover:bg-transparent')}
          >
            <span className="flex h-4 w-4 shrink-0 items-center justify-center" aria-hidden="true">
              <ContextMark item={item} />
            </span>
            <span dir="auto" className="fade-end min-w-0 flex-1">
              {item.label}
            </span>
            {item.detail ? (
              <span className="max-w-[45%] shrink-0 truncate text-[13px] text-[var(--chat-text-muted)]">
                {item.detail}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </OverviewSection>
  );
}

function TaskDockProgressSection({
  summary,
  messages,
  agiWork,
}: {
  summary: TaskDockSummary;
  messages: readonly Message[];
  agiWork: boolean;
}) {
  const { t } = useUiTranslation('chat');
  const activity = summary.activity;
  const isRunning = summary.status === 'running';
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!isRunning) return;
    const id = setInterval(() => setNowMs(Date.now()), RUN_TICK_INTERVAL_MS);
    return () => clearInterval(id);
  }, [isRunning]);

  const workMode = summary.workMode ?? (agiWork ? AGI_WORK_MODE : undefined);
  const progressLine = activity
    ? buildAgentActivitySummary(activity, nowMs, workMode)
    : statusLabel(summary.status);
  const planSentence = activity ? agiWorkPlanSentence(activity.entries) : undefined;
  const completed = summary.steps.filter((step) => step.status === 'completed').length;

  const showEmptySteps = summary.steps.length === 0 && agiWork && isRunning;
  const groups = useMemo(() => groupSteps(summary.steps, messages), [summary.steps, messages]);
  const items = useMemo(() => progressItems(groups), [groups]);
  const [showEarlier, setShowEarlier] = useState(false);
  // Fold the leading run of finished steps; the current step and what follows stay in view.
  const leadingDone = items.findIndex((item) => !item.done);
  const finishedRun = leadingDone === -1 ? items.length : leadingDone;
  const foldable = Math.max(0, finishedRun - EARLIER_STEPS_KEEP);
  const hiddenCount = !showEarlier && foldable >= EARLIER_STEPS_MIN_FOLD ? foldable : 0;
  const knowledge = useMemo(() => collectRecalledKnowledge(messages), [messages]);
  const activeTool = activeToolOf(activity);

  return (
    <OverviewSection
      id="progress"
      label={t('overview.progress', 'Progress')}
      answer={
        summary.steps.length > 0
          ? t('overview.stepsDone', '{{done}} of {{total}} steps', {
              done: completed,
              total: summary.steps.length,
            })
          : progressLine
      }
    >
      <div className="px-2">
        <p className="flex min-w-0 items-center gap-2 text-sm text-foreground">
          <span className="flex h-4 w-4 shrink-0 items-center justify-center">
            <StatusIcon status={summary.status === 'idle' ? 'pending' : summary.status} />
          </span>
          <span className="min-w-0 truncate" role="status" aria-live="polite">
            {progressLine}
          </span>
        </p>

        {planSentence && (
          <p data-testid="task-dock-plan-sentence" className="mt-1.5 text-sm text-foreground">
            {planSentence}
          </p>
        )}

        {activeTool && <ActiveToolHeader tool={activeTool} />}

        {knowledge.length > 0 && <KnowledgeRecalled items={knowledge} />}

        {groups.length > 0 && (
          <ol aria-label={TASK_DOCK_STEPS_LABEL} className="mt-2.5 space-y-2">
            {hiddenCount > 0 && (
              <li>
                <button
                  type="button"
                  onClick={() => setShowEarlier(true)}
                  className="rounded-sm text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  data-testid="task-dock-earlier-steps"
                >
                  {earlierStepsLabel(hiddenCount)}
                </button>
              </li>
            )}
            {items.slice(hiddenCount).map((item) => item.node)}
          </ol>
        )}
        {showEmptySteps && (
          <p className="mt-1.5 text-sm text-muted-foreground">{TASK_DOCK_PROGRESS_EMPTY}</p>
        )}
      </div>
    </OverviewSection>
  );
}

export function WorkSessionPanel({
  messages,
  agiWork = false,
  windowControls,
  onOpened,
}: WorkSessionPanelProps) {
  const { t, plural } = useUiTranslation('chat');
  const summary = useTaskDockSummary(messages);
  const conversationId = useChatStore((state) => state.activeConversationId);
  const conversation = useChatStore((state) =>
    state.conversations.find((entry) => entry.id === conversationId),
  );
  const sideChatIds = useSidePanelStore((state) =>
    conversationId ? state.sideChats[conversationId] : undefined,
  );
  const conversations = useChatStore((state) => state.conversations);
  const showSideChat = useSidePanelStore((state) => state.showSideChat);
  const changePanel = useSidePanelStore((state) => state.change);
  const modelLabels = useMemo(() => answeringModelLabels(messages), [messages]);
  const rootRef = useRef<HTMLDivElement>(null);
  const detached = windowControls?.detached === true;
  const title = agiWork
    ? workDockTitle(conversation?.title ?? null, summary.title)
    : conversation?.title?.trim() || t('overview.label', 'Overview');
  useDetachedWindowTitle(rootRef, title, detached);

  const sources = summary.sources.flatMap((group) => group.sources);
  const sideChats = (sideChatIds ?? []).flatMap(
    (id) => conversations.find((entry) => entry.id === id) ?? [],
  );
  const { outputs } = summary;
  const files = plural('overview.fileCount', outputs.length, {
    one: '{{count}} file',
    other: '{{count}} files',
  });
  const details = [
    { label: t('overview.created', 'Created'), value: formatDetailDate(conversation?.createdAt) },
    { label: t('overview.updated', 'Last used'), value: formatDetailDate(conversation?.updatedAt) },
    { label: t('overview.model', 'Model'), value: modelLabels.join(', ') },
    { label: t('overview.messages', 'Messages'), value: String(messages.length) },
  ].filter((row) => row.value);

  return (
    <div
      ref={rootRef}
      className={cn(
        'min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]',
        detached && 'bg-[var(--chat-bg)]',
      )}
    >
      <OverviewSections
        sections={{
          progress:
            summary.activity !== null || summary.steps.length > 0 ? (
              <TaskDockProgressSection summary={summary} messages={messages} agiWork={agiWork} />
            ) : null,
          files:
            outputs.length > 0 ? (
              <OverviewSection id="files" label={t('overview.files', 'Files made')} answer={files}>
                <OutputsList outputs={outputs} {...(onOpened ? { onOpened } : {})} />
              </OverviewSection>
            ) : null,
          sources:
            sources.length > 0 ? (
              <OverviewSection
                id="sources"
                label={t('overview.sources', 'Sources')}
                answer={plural('overview.sourceCount', sources.length, {
                  one: '{{count}} site',
                  other: '{{count}} sites',
                })}
              >
                <OverviewSources sources={sources} />
              </OverviewSection>
            ) : null,
          'side-chats':
            sideChats.length > 0 && conversationId ? (
              <OverviewSection
                id="side-chats"
                label={t('overview.sideChats', 'Side chats')}
                answer={plural('overview.sideChatCount', sideChats.length, {
                  one: '{{count}} side chat',
                  other: '{{count}} side chats',
                })}
              >
                {sideChats.map((chat) => (
                  <PanelRow
                    key={chat.id}
                    icon={MessageSquareText}
                    label={chat.title}
                    onClick={() => {
                      showSideChat(conversationId, chat.id);
                      changePanel((view) => showTab(view, pageTab('side-chat')));
                      onOpened?.();
                    }}
                  />
                ))}
              </OverviewSection>
            ) : null,
          connections:
            summary.context.length > 0 ? <ConnectionsSection context={summary.context} /> : null,
          about: (
            <OverviewSection
              id="about"
              label={t('overview.about', 'About this chat')}
              answer={plural('overview.messageCount', messages.length, {
                one: '{{count}} message',
                other: '{{count}} messages',
              })}
            >
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 px-2 py-1 text-[13px] leading-5">
                {details.map((row) => (
                  <Fragment key={row.label}>
                    <dt className="text-[var(--chat-text-muted)]">{row.label}</dt>
                    <dd className="min-w-0 break-words text-[var(--chat-text-primary)]">
                      {row.value}
                    </dd>
                  </Fragment>
                ))}
              </dl>
              {windowControls ? (
                <PanelRow
                  icon={ExternalLink}
                  label={
                    detached
                      ? t('overview.backToWindow', 'Move back to the main window')
                      : t('overview.ownWindow', 'Open in a window of its own')
                  }
                  onClick={windowControls.onToggle}
                />
              ) : null}
            </OverviewSection>
          ),
        }}
      />
    </div>
  );
}
