import 'server-only';

import { logger } from '@/lib/logger';
import { isPlatformHosted, type HostingEnvironment } from './hosting';

const WORKFLOW_WORLD_ENV = 'WORKFLOW_TARGET_WORLD';
const LOCAL_WORLD = 'local';

type StartWorkflows = () => Promise<void>;

async function startWorkflowWorld(): Promise<void> {
  const { getWorld } = await import('workflow/runtime');
  await getWorld().start?.();
}

/**
 * On a server of our own the workflow queue lives in this process, so a restart
 * drops every delivery that was waiting while the runs stay on disk. Starting
 * the world queues those runs again. The hosting platform keeps its own queue,
 * and a developer's laptop asks for this by naming the world explicitly.
 *
 * A failure is reported and the server still starts: the scheduled reapers end
 * a run nobody resumed.
 */
export async function resumeLocalWorkflows(
  env: HostingEnvironment = process.env,
  start: StartWorkflows = startWorkflowWorld,
): Promise<boolean> {
  if (isPlatformHosted(env) || env[WORKFLOW_WORLD_ENV]?.trim() !== LOCAL_WORLD) return false;
  try {
    await start();
    return true;
  } catch (error) {
    logger.error({ error }, 'Unfinished workflows could not be queued again after the restart');
    return false;
  }
}
