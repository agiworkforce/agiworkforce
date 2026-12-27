import 'server-only';

import { sleep } from 'workflow';

import type { CouncilWorkflowInput } from './council-workflow-input';
import {
  advanceCouncilWorkflowStep,
  failCouncilWorkflowStep,
  runCouncilTaskWorkflowStep,
  type CouncilWorkflowReport,
} from './steps/drive-council';

/**
 * Drives one council until it ends or is held. Each turn asks what comes next,
 * starts it all at once and brings back how it went. Everything that matters is
 * in the database before the next turn, so a restart goes on from there.
 */
export async function councilWorkflow(input: CouncilWorkflowInput): Promise<void> {
  'use workflow';

  try {
    let reports: CouncilWorkflowReport[] = [];
    for (;;) {
      const next = await advanceCouncilWorkflowStep(input, reports);
      reports = [];
      if (next.kind === 'stop') return;
      if (next.kind === 'wait') {
        await sleep(next.ms);
        continue;
      }
      reports = await Promise.all(
        next.taskIds.map((taskId) => runCouncilTaskWorkflowStep(input, taskId)),
      );
    }
  } catch (error) {
    await failCouncilWorkflowStep(input, error instanceof Error ? error.message : 'unknown');
    throw error;
  }
}
