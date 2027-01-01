import 'server-only';

import { DEFAULT_DATA_REGION } from '@agiworkforce/compliance';
import { NextRequest, NextResponse } from 'next/server';

import { logger } from '@/lib/logger';
import { advanceDidWork, advanceImprovement } from '@/lib/improvement/advance';
import { markJobDue, takeDueJobMarks } from '@/lib/jobs/due-marks';
import { drainBackgroundJobs } from '@/lib/jobs/job-drain';
import { recoverMcpBackgroundTasks } from '@/lib/connectors/mcp-background-task-recovery';
import { BACKGROUND_JOB_HANDLERS } from '@/lib/jobs/job-handlers';
import { verifyCronRequest } from '@/lib/server/cron-auth';
import { lowPowerCronSkip } from '@/lib/server/cron-low-power';
import { getNeonDb } from '@/lib/server/neon-db';
import { dispatchProjectKnowledgeCleanup } from '@/lib/server/project-knowledge-cleanup';
import { dispatchSupportNotifications } from '@/lib/support/notifications/dispatch';
import { recordMissedDeadlines } from '@/lib/support/sla/sweep';

export const runtime = 'nodejs';
export const maxDuration = 300;

const DRAIN_BUDGET_MS = 250_000;
const MAX_JOBS_IN_FLIGHT = 12;
const SUPPORT_ALERTS_PER_TICK = 20;
/** Apart from the next tick, so that a drain that keeps failing leaves the database some sleep. */
const RETRY_FAILED_DRAIN_MS = 10 * 60 * 1000;

/** An overdue case and an alert whose first send failed wait for no request to come by. */
async function sendSupportAlerts(db: ReturnType<typeof getNeonDb>): Promise<void> {
  await recordMissedDeadlines(db);
  await dispatchSupportNotifications(db, { limit: SUPPORT_ALERTS_PER_TICK });
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!verifyCronRequest(request)) {
    logger.warn('Unauthorized background job drain request');
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const jobDue = await takeDueJobMarks();
  const lowPower = lowPowerCronSkip();
  if (lowPower && !jobDue) return lowPower;

  try {
    const db = getNeonDb();
    await dispatchProjectKnowledgeCleanup(db, { region: DEFAULT_DATA_REGION }).catch(
      (error: unknown) => {
        logger.error({ error }, 'Project knowledge cleanup was not queued');
      },
    );
    const mcpTasks = await recoverMcpBackgroundTasks(db).catch((error: unknown) => {
      logger.warn({ error }, 'MCP background task recovery did not run');
      return null;
    });
    if (mcpTasks && (mcpTasks.refiled > 0 || mcpTasks.released > 0 || mcpTasks.pruned > 0)) {
      logger.info(mcpTasks, 'MCP background tasks recovered and pruned');
    }
    await sendSupportAlerts(db).catch((error: unknown) => {
      logger.warn({ error }, 'Support alerts did not go out');
    });
    // Before the drain, so what this tick queues is worked on in the same invocation.
    const improvement = await advanceImprovement(db).catch((error: unknown) => {
      logger.warn({ error }, 'Product improvement tick did not run');
      return null;
    });
    if (improvement && advanceDidWork(improvement)) {
      logger.info(improvement, 'Product improvement tick');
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
    // The marks are spent, and the jobs behind them still wait.
    if (jobDue) await markJobDue('failed-drain', Date.now() + RETRY_FAILED_DRAIN_MS);
    return NextResponse.json({ error: 'Background job drain failed' }, { status: 500 });
  }
}
