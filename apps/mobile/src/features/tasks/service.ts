import {
  ManagedCloudAgentRunAlreadyResumingError,
  ManagedCloudAgentRunApprovalExpiredError,
  ManagedCloudAgentRunHttpError,
  type CloudAgentRun,
  type ManagedCloudAgentRunApprovalDecision,
  type ManagedCloudAgentRunFollowOptions,
  type ManagedCloudAgentRunFollowResult,
  type ManagedCloudAgentRunListResult,
} from '@agiworkforce/cloud-contracts';
import type { AgentTaskState } from '@agiworkforce/types/protocol';
import { createMobileCloudAgentRunClient, type WorkspaceBoundRequest } from '@/services/streaming';

export const CLOUD_RUN_PAGE_LIMIT = 25;

export const CLOUD_RUN_LIST_ERROR = 'Cloud tasks could not be loaded';
export const CLOUD_RUN_FOLLOW_ERROR = 'This task could not be opened';
export const CLOUD_RUN_DECISION_ERROR = 'Your decision could not be sent';
export const CLOUD_RUN_CANCEL_ERROR = 'This task could not be stopped';
export const CLOUD_RUN_PAUSE_ERROR = 'This task could not be paused';
export const CLOUD_RUN_RESUME_ERROR = 'This task could not be resumed';

const ALREADY_RESUMING_MESSAGE = 'Another device already answered this one';
const RUN_UNAVAILABLE_MESSAGE = 'This task is no longer available';
const RUN_UNAVAILABLE_STATUSES: ReadonlySet<number> = new Set([403, 404, 410]);
const APPROVAL_EXPIRED_MESSAGE = 'This approval expired, so the task cannot continue from it';

export interface CloudRunWithdrawalOptions extends WorkspaceBoundRequest {
  withdrawalControl?: boolean;
}

export interface CloudRunListOptions extends CloudRunWithdrawalOptions {
  states: AgentTaskState[];
  cursor?: string;
  query?: string;
  signal?: AbortSignal;
}

function runClient(options: CloudRunWithdrawalOptions) {
  return options.withdrawalControl
    ? createMobileCloudAgentRunClient(undefined, {
        withdrawalControl: true,
        organizationId: options.organizationId,
      })
    : createMobileCloudAgentRunClient();
}

export function listCloudRuns(
  options: CloudRunListOptions,
): Promise<ManagedCloudAgentRunListResult> {
  return runClient(options).listRuns({
    states: options.states,
    limit: CLOUD_RUN_PAGE_LIMIT,
    ...(options.cursor ? { cursor: options.cursor } : {}),
    ...(options.query ? { q: options.query } : {}),
    signal: options.signal,
  });
}

export function followCloudRun(
  runId: string,
  options: ManagedCloudAgentRunFollowOptions,
): Promise<ManagedCloudAgentRunFollowResult> {
  return createMobileCloudAgentRunClient().followRun(runId, options);
}

/**
 * Answers every tool call a run is blocked on. An approval carries each call's
 * `actionHash`, so it counts only for the action the person saw; an agent-bound
 * run refuses one without it. A denial authorises nothing and carries none.
 */
export function resolveCloudRunApproval(
  runId: string,
  toolCalls: ReadonlyArray<{ toolCallId: string; actionHash?: string }>,
  decision: ManagedCloudAgentRunApprovalDecision,
  signal?: AbortSignal,
): Promise<void> {
  return createMobileCloudAgentRunClient().resumeRun(
    runId,
    toolCalls.map(({ toolCallId, actionHash }) => ({
      toolCallId,
      decision,
      ...(decision === 'approved' && actionHash ? { actionHash } : {}),
    })),
    { signal },
  );
}

export function cancelCloudRun(runId: string, signal?: AbortSignal): Promise<CloudAgentRun> {
  return createMobileCloudAgentRunClient().cancelRun(runId, { signal });
}

export function pauseCloudRun(
  runId: string,
  signal?: AbortSignal,
  options: CloudRunWithdrawalOptions = {},
): Promise<CloudAgentRun> {
  return runClient(options).pauseRun(runId, { signal });
}

export function resumePausedCloudRun(runId: string, signal?: AbortSignal): Promise<void> {
  return createMobileCloudAgentRunClient().resumePausedRun(runId, { signal });
}

export function describeCloudRunError(error: unknown, fallback: string): string {
  if (error instanceof ManagedCloudAgentRunAlreadyResumingError) return ALREADY_RESUMING_MESSAGE;
  if (error instanceof ManagedCloudAgentRunApprovalExpiredError) return APPROVAL_EXPIRED_MESSAGE;
  if (
    error instanceof ManagedCloudAgentRunHttpError &&
    RUN_UNAVAILABLE_STATUSES.has(error.status)
  ) {
    return RUN_UNAVAILABLE_MESSAGE;
  }
  return fallback;
}

export function isAbortedCloudRunError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}
