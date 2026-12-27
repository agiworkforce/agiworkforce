import 'server-only';

import { withTimeout } from '@agiworkforce/utils';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { start } from 'workflow/api';

import { WORKFLOW_WORLD_CALL_DEADLINE_MS } from '@/lib/deadline-policy';
import { logger } from '@/lib/logger';
import { attachCloudAgentWorkflow } from '@/lib/services/cloud-agent-execution-service';

import { councilWorkflow } from './council-workflow';
import type { CouncilWorkflowInput } from './council-workflow-input';

/**
 * Hands a council to the workflow engine. The id in the input is the right to
 * drive it, so a start that timed out but did begin, or a second one, finds the
 * council taken and stops.
 */
export async function startCouncilWorkflow(
  db: DatabaseAdapter,
  input: Omit<CouncilWorkflowInput, 'version'>,
): Promise<void> {
  const run = await withTimeout(
    () => start(councilWorkflow, [{ version: 1, ...input }]),
    WORKFLOW_WORLD_CALL_DEADLINE_MS,
  );
  await attachCloudAgentWorkflow(db, {
    userId: input.userId,
    runId: input.runId,
    workflowRunId: run.runId,
  }).catch((error: unknown) => {
    // Only the sweep of silent runs reads it, and it ends such a run without it.
    logger.warn({ error, runId: input.runId }, '[council] the workflow was not named on the run');
  });
}
