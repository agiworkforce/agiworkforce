import type {
  AgentActivityEntry,
  AgentActivityState,
  AgentActivityToolEntry,
} from '@agiworkforce/client-runtime';
import {
  agentActivityStatusForTaskState,
  isAgentActivityTerminal,
} from '@agiworkforce/client-runtime';
import {
  asksForMorePermission,
  connectorNeedsPermission,
  type ToolApprovalSay,
} from '@agiworkforce/cloud-contracts';
import { isAgiWorkPlanOverviewEntry } from './agi-work-progress';
import {
  readConnectorConnectRequest,
  type ConnectorConnectRequest,
} from './connector-connect-required';
import {
  connectorStepSentence,
  type ConnectorStepPhase,
} from '../components/connector-step-sentence';
import {
  CONNECTOR_AUTHORIZATION_REASONS,
  classifyToolFailure,
  toolFailureReason,
} from './tool-failure';

/**
 * The run is holding a decision the user has not made yet.
 *
 * Read from the entries rather than from `activity.status`, because the run
 * status does not survive the race: `approval-requested` sets
 * `awaiting-approval` and a later `task-state-changed` with `paused` overwrites
 * it, so a turn genuinely waiting on a decision was observed reporting
 * `paused`. The tool entry keeps its unresolved `approval` through both, so
 * that is what the question is asked of.
 */
export function hasOpenApprovalDecision(
  activity: Pick<AgentActivityState, 'entries'> | undefined,
): boolean {
  return (
    activity?.entries.some(
      (entry) =>
        entry.kind === 'tool' &&
        entry.approval !== undefined &&
        entry.approval.decision === undefined,
    ) ?? false
  );
}

function lastStepFailed(activity: Pick<AgentActivityState, 'entries'>): boolean {
  for (let index = activity.entries.length - 1; index >= 0; index -= 1) {
    const entry = activity.entries[index];
    if (!entry) continue;
    if (entry.kind === 'error') return true;
    if (entry.kind !== 'tool' && entry.kind !== 'progress') continue;
    if (isAgiWorkPlanOverviewEntry(entry)) continue;
    if (entry.status === 'pending' || entry.status === 'running') continue;
    return entry.status === 'failed';
  }
  return false;
}

/**
 * A step of the run waits for the device it was given to. Read from the entries
 * for the reason above: the pause that follows the request says only `paused`.
 */
function waitsForDevice(activity: Pick<AgentActivityState, 'entries' | 'status'>): boolean {
  return (
    !isAgentActivityTerminal(activity.status) &&
    activity.entries.some((entry) => entry.kind === 'tool' && entry.status === 'awaiting-device')
  );
}

/** The run itself broke off, whatever its steps say: an error, or a task that stopped short. */
function runBrokeOff(activity: Pick<AgentActivityState, 'stopReason' | 'taskState'>): boolean {
  if (activity.stopReason === 'error') return true;
  const task = activity.taskState && agentActivityStatusForTaskState(activity.taskState);
  return task === 'failed' || task === 'partial';
}

/** The run failed at nothing: every step that did not finish waits for a permission from the person. */
function onlyPermissionIsMissing(activity: Pick<AgentActivityState, 'entries'>): boolean {
  let missing = false;
  for (const entry of activity.entries) {
    if (entry.kind === 'error') return false;
    if (entry.kind !== 'tool' && entry.kind !== 'progress') continue;
    if (entry.status !== 'failed') continue;
    if (entry.kind === 'tool' && entry.approval?.decision === 'denied') continue;
    if (entry.kind !== 'tool' || !permissionRequestFor(entry)) return false;
    missing = true;
  }
  return missing;
}

// An undecided approval reads as awaiting one whatever task-state-changed wrote later; a partial run whose last step succeeded reads as completed.
export function settledActivityStatus(
  activity: Pick<AgentActivityState, 'entries' | 'status' | 'stopReason' | 'taskState'>,
): AgentActivityState['status'] {
  if (hasOpenApprovalDecision(activity)) return 'awaiting-approval';
  if (waitsForDevice(activity)) return 'awaiting-device';
  if (activity.status === 'partial' && !lastStepFailed(activity)) return 'completed';
  if (
    (activity.status === 'partial' || activity.status === 'failed') &&
    !runBrokeOff(activity) &&
    onlyPermissionIsMissing(activity)
  ) {
    return 'completed';
  }
  return activity.status;
}

export function isConnectorStep(entry: AgentActivityEntry): entry is AgentActivityToolEntry {
  return entry.kind === 'tool' && (entry.category === 'connector' || entry.category === 'mcp');
}

export function connectorStepPhase(entry: AgentActivityToolEntry): ConnectorStepPhase {
  switch (entry.status) {
    case 'completed':
      return 'finished';
    case 'cancelled':
      return 'stopped';
    case 'awaiting-approval':
      return 'waiting';
    case 'failed':
      return entry.approval?.decision === 'denied' ? 'declined' : 'failed';
    case 'pending':
    case 'running':
    case 'awaiting-device':
      return 'running';
  }
}

export function connectRequestFor(entry: AgentActivityToolEntry): ConnectorConnectRequest | null {
  return readConnectorConnectRequest({
    qualifiedToolName: entry.name,
    result: typeof entry.output === 'string' ? entry.output : undefined,
    isError: entry.status === 'failed',
  });
}

/** The request of a step that could not run because the person's connection lacks a permission. */
export function permissionRequestFor(
  entry: AgentActivityToolEntry,
): ConnectorConnectRequest | null {
  const request = connectRequestFor(entry);
  return request && asksForMorePermission(request) ? request : null;
}

/** What a settled run says of itself when a missing permission kept it from doing anything. */
export function missingPermissionSummary(
  activity: Pick<AgentActivityState, 'entries'>,
  say?: ToolApprovalSay,
): string | undefined {
  const tools = activity.entries.filter(
    (entry): entry is AgentActivityToolEntry => entry.kind === 'tool',
  );
  if (tools.some((entry) => entry.status === 'completed')) return undefined;
  const request = tools
    .map(permissionRequestFor)
    .reverse()
    .find((found) => found !== null);
  return request ? connectorNeedsPermission(request.connectorName, say) : undefined;
}

export function connectorSentence(
  entry: AgentActivityEntry,
  say?: ToolApprovalSay,
): string | undefined {
  if (!isConnectorStep(entry) || entry.unavailable) return undefined;
  const permissionRequest = permissionRequestFor(entry);
  if (permissionRequest) return connectorNeedsPermission(permissionRequest.connectorName, say);
  const verifiedConnectorName = connectRequestFor(entry)?.connectorName;
  return connectorStepSentence({
    name: entry.name,
    summary: entry.summary,
    phase: connectorStepPhase(entry),
    ...(verifiedConnectorName ? { verifiedConnectorName } : {}),
  });
}

export function connectorFailureReason(
  entry: AgentActivityToolEntry,
  connectRequest: ConnectorConnectRequest | null,
): string | undefined {
  if (!isConnectorStep(entry) || connectorStepPhase(entry) !== 'failed') return undefined;
  if (connectRequest) {
    return connectRequest.reason === 'insufficient_scope'
      ? undefined
      : CONNECTOR_AUTHORIZATION_REASONS[connectRequest.reason];
  }
  return toolFailureReason(classifyToolFailure(entry.error));
}
