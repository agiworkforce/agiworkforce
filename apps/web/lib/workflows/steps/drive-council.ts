import 'server-only';

import { getNeonDb } from '@/lib/server/neon-db';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import { logger } from '@/lib/logger';
import { advanceCouncil, reconcileCouncil, type CouncilDirective } from '@/lib/council/advance';
import { runCouncilTask, type CouncilTaskReport } from '@/lib/council/run-task';
import { loadCouncil } from '@/lib/council/store';
import { transitionCloudAgentRun } from '@/lib/services/cloud-agent-run-service';

import { CouncilWorkflowInputSchema, type CouncilWorkflowInput } from '../council-workflow-input';

export type CouncilWorkflowReport = CouncilTaskReport;

function scopeOf(raw: CouncilWorkflowInput) {
  const input = CouncilWorkflowInputSchema.parse(raw);
  const key = {
    runId: input.runId,
    userId: input.userId,
    organizationId: input.organizationId,
  };
  const db = createClaimedUserScopedDb(getNeonDb(), {
    userId: input.userId,
    organizationId: input.organizationId,
  });
  return { db, key, launchId: input.launchId };
}

export async function advanceCouncilWorkflowStep(
  input: CouncilWorkflowInput,
  reports: CouncilWorkflowReport[],
): Promise<CouncilDirective> {
  'use step';

  return advanceCouncil({ ...scopeOf(input), reports });
}

/**
 * One model call, in a step of its own, so it has its own time and its failure
 * stays its own. It does not throw for a model that failed: siblings started
 * with it are still running and still have to be heard.
 */
export async function runCouncilTaskWorkflowStep(
  input: CouncilWorkflowInput,
  taskId: string,
): Promise<CouncilWorkflowReport> {
  'use step';

  try {
    return await runCouncilTask({ ...scopeOf(input), taskId });
  } catch (error) {
    // The task keeps its lease, so the next turn waits it out and picks it up again.
    logger.error({ error, runId: input.runId, taskId }, '[council] a task step failed');
    return { taskId, outcome: 'done' };
  }
}

export async function failCouncilWorkflowStep(
  input: CouncilWorkflowInput,
  reason: string,
): Promise<void> {
  'use step';

  const { db, key, launchId } = scopeOf(input);
  logger.error({ runId: key.runId, reason }, '[council] the workflow of a council failed');
  const council = await loadCouncil(db, key);
  // Another workflow drives it now, and this one’s failure is not its own.
  if (!council || council.launchId !== launchId) return;
  // A result that is stored only still has to be told.
  if (council.outcome === null) {
    await transitionCloudAgentRun(db, { userId: key.userId, runId: key.runId, state: 'failed' });
  }
  await reconcileCouncil(db, key);
}
