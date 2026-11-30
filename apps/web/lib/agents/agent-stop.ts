import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { logger } from '@/lib/logger';
import {
  EXECUTOR_HELD_TASK_STATES,
  HUMAN_HELD_TASK_STATES,
  cancelHumanHeldCloudAgentRun,
  isCloudAgentRunHumanHeld,
  requestCloudAgentRunCancellation,
} from '@/lib/services/cloud-agent-run-service';

const MEMBER_RUN_LIMIT = 500;

/**
 * Stops everything the agent is doing, for every person who has work running
 * under it, before the agent goes. `serviceDb` is not scoped to one person: a
 * member's runs are invisible to the owner's row-level security.
 *
 * Each cloud run gets the same stop the run's Stop button sends, so its
 * executor sees the request at its next poll and ends the provider stream and
 * sandbox. A run parked on a person has no executor polling, so it is ended
 * here. Schedule runs that are running or waiting for approval are cancelled as
 * the approval-expiry sweep cancels them. A failure on one run does not keep
 * the others running: every run is attempted, and the first failure is thrown
 * afterwards so the agent is not deleted while one may still be live.
 */
export async function stopActiveAgentRuns(
  serviceDb: DatabaseAdapter,
  agentId: string,
): Promise<{ cloudRuns: number; scheduleRuns: number }> {
  const activeStates = [...EXECUTOR_HELD_TASK_STATES, ...HUMAN_HELD_TASK_STATES];
  const runs = await serviceDb.query<{ id: string; user_id: string }>(
    `select id, user_id
       from public.cloud_agent_runs
      where agent_id = $1 and state = any($2::text[])
      order by created_at asc
      limit ${MEMBER_RUN_LIMIT}`,
    [agentId, activeStates],
  );
  let failure: unknown;
  let stopped = 0;
  for (const run of runs) {
    try {
      const requested = await requestCloudAgentRunCancellation(serviceDb, {
        userId: run.user_id,
        runId: run.id,
      });
      if (isCloudAgentRunHumanHeld(requested.workState ?? requested.state)) {
        await cancelHumanHeldCloudAgentRun(serviceDb, { userId: run.user_id, runId: run.id });
      }
      stopped += 1;
    } catch (error) {
      logger.error({ error, runId: run.id, agentId }, 'A run of a deleted agent was not stopped');
      failure ??= error;
    }
  }
  const scheduleRuns = await serviceDb.execute(
    `update public.scheduled_task_runs as run
        set status = 'cancelled',
            completed_at = now(),
            duration_ms = greatest(0, floor(extract(epoch from now() - run.started_at) * 1000))::integer,
            error = 'The agent was deleted.',
            approval_checkpoint = null,
            approval_request = null,
            approval_requested_at = null,
            approval_expires_at = null
       from public.scheduled_tasks as task
      where task.id = run.task_id
        and task.agent_id = $1
        and run.status in ('running', 'awaiting_approval')`,
    [agentId],
  );
  if (failure) throw failure;
  return { cloudRuns: stopped, scheduleRuns };
}
