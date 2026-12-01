import {
  managedCloudScheduleRunApproval,
  type ManagedCloudScheduleRunApproval,
} from '@agiworkforce/cloud-contracts';
import type { ScheduleRun } from '../types';

/**
 * The answer to a run waiting for approval, or null when it is not waiting.
 * The hashes the card carried ride with an approval and none with a denial.
 */
export function scheduleApprovalPayload(
  run: Pick<ScheduleRun, 'pendingApproval'>,
  decision: ManagedCloudScheduleRunApproval['decision'],
): ManagedCloudScheduleRunApproval | null {
  const pending = run.pendingApproval;
  return pending && pending.toolCalls.length > 0
    ? managedCloudScheduleRunApproval(pending, decision)
    : null;
}
