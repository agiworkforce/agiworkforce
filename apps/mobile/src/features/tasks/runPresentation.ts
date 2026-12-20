import {
  AgentTaskStateSchema,
  type CloudAgentOriginSurface,
  type CloudAgentRun,
  type CloudAgentWorkMode,
} from '@agiworkforce/cloud-contracts';
import { AGENT_TASK_STATE_LABELS, messageKindForAgentEvent } from '@agiworkforce/types';
import type {
  AgentEventApprovalDecision,
  AgentEventEnvelope,
  AgentTaskState,
} from '@agiworkforce/types/protocol';
import { TIME_GROUPS } from '@/lib/constants';
import { formatAgeLabel } from '@/src/features/artifacts/store';
import type { ColorScheme } from '@/src/ui/theme';
import {
  AGIWORK_PLAN_OVERVIEW_PROGRESS_ID,
  AGIWORK_PLAN_PROGRESS_ID_PREFIX,
} from '@agiworkforce/unified-chat/agi-work-progress';

export const ALL_CLOUD_RUN_STATES: readonly AgentTaskState[] = AgentTaskStateSchema.options;

export const CLOUD_RUN_FILTERS = [
  { key: 'all', label: 'All', states: ALL_CLOUD_RUN_STATES },
  {
    key: 'blocked',
    label: 'Needs you',
    states: ['awaiting_input', 'awaiting_approval', 'paused'],
  },
  { key: 'running', label: 'Running', states: ['queued', 'planning', 'running', 'resuming'] },
  {
    key: 'finished',
    label: 'Finished',
    states: [
      'ready_for_review',
      'completed',
      'partial',
      'failed',
      'timed_out',
      'cancelled',
      'archived',
    ],
  },
] as const satisfies ReadonlyArray<{
  key: string;
  label: string;
  states: readonly AgentTaskState[];
}>;

export type CloudRunFilterKey = (typeof CLOUD_RUN_FILTERS)[number]['key'];

export const DEFAULT_CLOUD_RUN_FILTER: CloudRunFilterKey = CLOUD_RUN_FILTERS[0].key;

export function cloudRunFilterStates(key: CloudRunFilterKey): AgentTaskState[] {
  const filter =
    CLOUD_RUN_FILTERS.find((candidate) => candidate.key === key) ?? CLOUD_RUN_FILTERS[0];
  return [...filter.states];
}

export const CLOUD_RUN_STATE_LABELS: Record<AgentTaskState, string> = AGENT_TASK_STATE_LABELS;

export const CLOUD_RUN_ORIGIN_LABELS: Record<CloudAgentOriginSurface, string> = {
  web: 'Web',
  desktop: 'Desktop',
  mobile: 'Mobile',
  chrome: 'Chrome',
  vscode: 'VS Code',
  cli: 'CLI',
  api: 'API',
};

export const CLOUD_RUN_WORK_MODE_LABELS: Record<CloudAgentWorkMode, string> = {
  chat: 'Chat',
  agiwork: 'AGI work',
  research: 'Research',
};

const CLOUD_RUN_WORK_MODE_TITLES: Record<CloudAgentWorkMode, string> = {
  chat: 'Cloud chat',
  agiwork: 'AGI work task',
  research: 'Research task',
};

export function cloudRunStateColor(state: AgentTaskState, colors: ColorScheme): string {
  switch (state) {
    case 'awaiting_input':
    case 'paused':
      return colors.agentWarning;
    case 'running':
      return colors.agentActive;
    case 'queued':
      return colors.textSecondary;
    case 'ready_for_review':
    case 'completed':
      return colors.agentSuccess;
    case 'failed':
      return colors.agentError;
    default:
      return colors.textMuted;
  }
}

export type CloudRunBlock = 'approval' | 'input' | 'device';

export function cloudRunBlock(run: CloudAgentRun): CloudRunBlock | null {
  if (run.pendingApproval) return 'approval';
  if (run.pendingInput) return 'input';
  if (run.pendingDeviceStep) return 'device';
  return null;
}

/**
 * What is holding the run up, in words. A device block names the machine
 * because this phone cannot answer it: the only thing the reader can do is go
 * to that computer or stop the task.
 */
export function cloudRunBlockLabel(run: CloudAgentRun): string | null {
  switch (cloudRunBlock(run)) {
    case 'approval':
      return 'Waiting for your approval';
    case 'input':
      return 'Waiting for connector input';
    case 'device':
      return `Waiting for ${run.pendingDeviceStep?.deviceName ?? 'your desktop'}`;
    case null:
      return null;
  }
}

export function isCloudRunSteerable(run: CloudAgentRun): boolean {
  return (
    run.state === 'queued' ||
    run.state === 'running' ||
    run.state === 'awaiting_input' ||
    run.state === 'paused'
  );
}

export function cloudRunTitle(run: CloudAgentRun, conversationTitle?: string): string {
  return conversationTitle?.trim() || CLOUD_RUN_WORK_MODE_TITLES[run.workMode];
}

export function cloudRunPreview(run: CloudAgentRun, title: string): string | null {
  const preview = run.conversationPreview?.replace(/\s+/g, ' ').trim();
  if (!preview) return null;
  return preview.toLowerCase() === title.trim().toLowerCase() ? null : preview;
}

export function cloudRunActivityMs(run: CloudAgentRun): number {
  const parsed = Date.parse(run.completedAt ?? run.updatedAt);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function cloudRunTimeLabel(run: CloudAgentRun): string {
  const age = formatAgeLabel(run.completedAt ?? run.updatedAt);
  if (!age) return '';
  return `${run.completedAt ? 'Finished' : 'Updated'} ${age}`;
}

const CLOUD_RUN_GROUP_ORDER = ['Today', 'Yesterday', 'This Week', 'Older'] as const;

export type CloudRunGroupTitle = (typeof CLOUD_RUN_GROUP_ORDER)[number];

export interface CloudRunSection {
  title: CloudRunGroupTitle;
  data: CloudAgentRun[];
}

export function groupCloudRunsByRecency(runs: CloudAgentRun[]): CloudRunSection[] {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();
  const groups: Record<CloudRunGroupTitle, CloudAgentRun[]> = {
    Today: [],
    Yesterday: [],
    'This Week': [],
    Older: [],
  };

  for (const run of [...runs].sort((a, b) => cloudRunActivityMs(b) - cloudRunActivityMs(a))) {
    const age = todayMs - cloudRunActivityMs(run);
    if (age < 0) groups.Today.push(run);
    else if (age < TIME_GROUPS.YESTERDAY) groups.Yesterday.push(run);
    else if (age < TIME_GROUPS.THIS_WEEK) groups['This Week'].push(run);
    else groups.Older.push(run);
  }

  return CLOUD_RUN_GROUP_ORDER.filter((title) => groups[title].length > 0).map((title) => ({
    title,
    data: groups[title],
  }));
}

export function mergeCloudRuns(
  current: CloudAgentRun[],
  incoming: CloudAgentRun[],
): CloudAgentRun[] {
  const merged = new Map(current.map((run) => [run.id, run]));
  for (const run of incoming) merged.set(run.id, run);
  return [...merged.values()];
}

export type CloudRunActivityTone = 'default' | 'success' | 'error';

export interface CloudRunActivityLine {
  id: string;
  label: string;
  tone: CloudRunActivityTone;
}

const APPROVAL_DECISION_LABELS: Record<AgentEventApprovalDecision, string> = {
  approved: 'Approved',
  'approved-for-session': 'Approved for this session',
  denied: 'Denied',
  cancelled: 'Cancelled',
};

export type CloudRunProducedFile = Omit<
  Extract<AgentEventEnvelope['event'], { type: 'artifact-produced' }>,
  'type'
>;

export function collectCloudRunFile(
  files: CloudRunProducedFile[],
  envelope: AgentEventEnvelope,
): CloudRunProducedFile[] {
  const event = envelope.event;
  if (messageKindForAgentEvent(event.type) !== 'artifact' || event.type !== 'artifact-produced') {
    return files;
  }
  if (files.some((file) => file.artifactId === event.artifactId)) return files;
  return [
    ...files,
    {
      artifactId: event.artifactId,
      name: event.name,
      mimeType: event.mimeType,
      uri: event.uri,
      ...(event.sizeBytes === undefined ? {} : { sizeBytes: event.sizeBytes }),
    },
  ];
}

export function cloudRunTextDelta(envelope: AgentEventEnvelope): string {
  const event = envelope.event;
  return messageKindForAgentEvent(event.type) === 'text' && event.type === 'text-delta'
    ? event.delta
    : '';
}

export function summarizeCloudRunEvent(envelope: AgentEventEnvelope): CloudRunActivityLine | null {
  const id = `${envelope.turnId}:${envelope.sequence}`;
  const event = envelope.event;

  switch (messageKindForAgentEvent(event.type)) {
    case 'tool_call':
      return event.type === 'tool-execution-start'
        ? { id, label: event.summary, tone: 'default' }
        : null;
    case 'tool_result':
      return event.type === 'tool-execution-end'
        ? {
            id,
            label: `${event.name} ${event.isError ? 'failed' : 'finished'}`,
            tone: event.isError ? 'error' : 'success',
          }
        : null;
    case 'status':
      if (event.type === 'progress-update') {
        return {
          id,
          label: event.summary,
          tone:
            event.status === 'failed'
              ? 'error'
              : event.status === 'completed'
                ? 'success'
                : 'default',
        };
      }
      if (event.type === 'task-state-changed') {
        return {
          id,
          label: event.summary ?? CLOUD_RUN_STATE_LABELS[event.state],
          tone: event.state === 'failed' ? 'error' : 'default',
        };
      }
      return null;
    case 'approval':
      if (event.type === 'approval-requested') {
        return { id, label: `Approval requested: ${event.summary}`, tone: 'default' };
      }
      if (event.type === 'approval-resolved') {
        return {
          id,
          label: APPROVAL_DECISION_LABELS[event.decision] ?? event.decision,
          tone: event.decision === 'denied' ? 'error' : 'success',
        };
      }
      if (event.type === 'input-requested') {
        return { id, label: `${event.toolName} is asking for input`, tone: 'default' };
      }
      return null;
    case 'artifact':
      return event.type === 'artifact-produced'
        ? { id, label: `Produced ${event.name}`, tone: 'success' }
        : null;
    case 'error':
      return event.type === 'error' ? { id, label: event.message, tone: 'error' } : null;
    default:
      return null;
  }
}

const PLAN_OVERVIEW_PROGRESS_ID = AGIWORK_PLAN_OVERVIEW_PROGRESS_ID;
const PLAN_STEP_PROGRESS_PREFIX = `${AGIWORK_PLAN_PROGRESS_ID_PREFIX}agiwork-plan-`;
const PLAN_OVERVIEW_LINE = /^(\d+)\.\s*(.+)$/;

export type CloudRunPlanStepStatus = 'pending' | 'running' | 'completed' | 'failed';

export interface CloudRunPlanStep {
  ordinal: number;
  description: string;
  status: CloudRunPlanStepStatus;
}

export const CLOUD_RUN_PLAN_STATUS_LABELS: Record<CloudRunPlanStepStatus | 'stopped', string> = {
  pending: 'Not started',
  running: 'In progress',
  completed: 'Done',
  failed: 'Failed',
  stopped: 'Stopped',
};

export function isCloudRunPlanOverview(envelope: AgentEventEnvelope): boolean {
  const event = envelope.event;
  return (
    messageKindForAgentEvent(event.type) === 'status' &&
    event.type === 'progress-update' &&
    event.progressId === PLAN_OVERVIEW_PROGRESS_ID
  );
}

export function applyCloudRunPlanEvent(
  plan: readonly CloudRunPlanStep[],
  envelope: AgentEventEnvelope,
): CloudRunPlanStep[] {
  const event = envelope.event;
  if (messageKindForAgentEvent(event.type) !== 'status' || event.type !== 'progress-update') {
    return [...plan];
  }
  if (event.progressId === PLAN_OVERVIEW_PROGRESS_ID) {
    return (event.detail ?? '').split('\n').flatMap((line): CloudRunPlanStep[] => {
      const match = PLAN_OVERVIEW_LINE.exec(line.trim());
      if (!match) return [];
      const ordinal = Number(match[1]);
      const existing = plan.find((step) => step.ordinal === ordinal);
      return [{ ordinal, description: match[2]!, status: existing?.status ?? 'pending' }];
    });
  }
  if (!event.progressId.startsWith(PLAN_STEP_PROGRESS_PREFIX)) return [...plan];
  const ordinal = Number(event.progressId.slice(PLAN_STEP_PROGRESS_PREFIX.length));
  const description = event.summary.replace(/^\s*\d+\.\s*/, '');
  const status: CloudRunPlanStepStatus = event.status;
  return plan.some((step) => step.ordinal === ordinal)
    ? plan.map((step) => (step.ordinal === ordinal ? { ...step, status } : step))
    : [...plan, { ordinal, description, status }].sort((a, b) => a.ordinal - b.ordinal);
}

const ROUTINE_SOURCE_STATES: ReadonlySet<AgentTaskState> = new Set([
  'completed',
  'ready_for_review',
  'partial',
]);

export interface CloudRunRoutineDraft {
  prompt: string;
  model: string | undefined;
}

export function routineDraftFromRun(run: CloudAgentRun): CloudRunRoutineDraft | null {
  if (!ROUTINE_SOURCE_STATES.has(run.state)) return null;
  const prompt = run.conversationPreview?.trim();
  if (!prompt) return null;
  return { prompt, model: run.model ?? undefined };
}
