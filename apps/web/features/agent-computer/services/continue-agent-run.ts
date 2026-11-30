import type { ContinueOutcome } from '../lib/agent-computer-controller';
import type { createWebCloudTasksClient } from '@/features/tasks/services/cloud-tasks-client';

export const CONTINUE_MESSAGE = 'I handed the computer back. Carry on from where you left off.';

type RunClient = Pick<ReturnType<typeof createWebCloudTasksClient>, 'listRuns' | 'steerRun'>;

/**
 * Resumes the work that stopped when the person took over. A run that is still
 * working takes a steer through the run queue. A run that already ended its
 * turn ("I will continue when you hand control back") needs a new turn in the
 * agent's thread, which only a chat runtime can start; with none here, the
 * outcome tells the person to write to the thread.
 */
export async function continueAgentRun(
  agentId: string,
  client: RunClient,
): Promise<ContinueOutcome> {
  const page = await client.listRuns({ agentId, states: ['running'], limit: 1 });
  const run = page.runs[0];
  if (!run) return 'needs-message';
  await client.steerRun(run.id, CONTINUE_MESSAGE);
  return 'steered';
}
