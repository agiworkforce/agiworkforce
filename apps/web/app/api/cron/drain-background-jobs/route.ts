import 'server-only';

import { DEFAULT_DATA_REGION } from '@agiworkforce/compliance';
import { NextRequest, NextResponse } from 'next/server';

import { logger } from '@/lib/logger';
import { drainBackgroundJobs } from '@/lib/jobs/job-drain';
import { recoverMcpBackgroundTasks } from '@/lib/connectors/mcp-background-task-recovery';
import { BACKGROUND_JOB_HANDLERS } from '@/lib/jobs/job-handlers';
import { verifyCronRequest } from '@/lib/server/cron-auth';
import { lowPowerCronSkip } from '@/lib/server/cron-low-power';
import { getNeonDb } from '@/lib/server/neon-db';
import { dispatchProjectKnowledgeCleanup } from '@/lib/server/project-knowledge-cleanup';

export const runtime = 'nodejs';
export const maxDuration = 300;

const DRAIN_BUDGET_MS = 250_000;
const MAX_JOBS_IN_FLIGHT = 12;

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!verifyCronRequest(request)) {
    logger.warn('Unauthorized background job drain request');
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const lowPower = lowPowerCronSkip();
  if (lowPower) return lowPower;

  try {
    const db = getNeonDb();
    await dispatchProjectKnowledgeCleanup(db, { region: DEFAULT_DATA_REGION });
    const mcpTasks = await recoverMcpBackgroundTasks(db).catch((error: unknown) => {
      logger.warn({ error }, 'MCP background task recovery did not run');
      return null;
    });
    if (mcpTasks && (mcpTasks.refiled > 0 || mcpTasks.released > 0 || mcpTasks.pruned > 0)) {
      logger.info(mcpTasks, 'MCP background tasks recovered and pruned');
    }
    const summary = await drainBackgroundJobs({
      db,
      handlers: BACKGROUND_JOB_HANDLERS,
      budgetMs: DRAIN_BUDGET_MS,
      maxInFlight: MAX_JOBS_IN_FLIGHT,
      region: DEFAULT_DATA_REGION,
    });
    if (!summary.drained) {
      logger.warn(summary, 'Background job drain ended with work still queued');
    }
    return NextResponse.json(summary);
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : String(error) },
      'Background job drain failed',
    );
    return NextResponse.json({ error: 'Background job drain failed' }, { status: 500 });
  }
}
