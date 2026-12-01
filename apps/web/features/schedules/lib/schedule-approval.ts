import type { ManagedCloudScheduleRunApproval } from '@agiworkforce/cloud-contracts';
import type { ScheduleRun } from '../types';

/**
 * The answer to a run waiting for approval. An approval names each action it
 * covers by the hash the card carried, so it counts only for what was shown;
 * a denial authorises nothing and carries none.
 */
export function scheduleApprovalPayload(
  run: Pick<ScheduleRun, 'pendingApproval'>,
  decision: ManagedCloudScheduleRunApproval['decision'],
): ManagedCloudScheduleRunApproval | null {
  const calls = run.pendingApproval?.toolCalls;
  if (!calls || calls.length === 0) return null;
  const actionHashes = Object.fromEntries(
    calls.flatMap((call) => (call.actionHash ? [[call.id, call.actionHash] as const] : [])),
  );
  return {
    decision,
    toolCallIds: calls.map((call) => call.id),
    ...(decision === 'approved' && Object.keys(actionHashes).length > 0 ? { actionHashes } : {}),
  };
}
