import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { enqueueJob } from '@/lib/jobs/job-service';
import { logger } from '@/lib/logger';

import { closeFinishedWatches, reapExpiredDeployments } from './delivery';
import { releaseReachingSql } from './delivery/surfaces';
import { sweepUnanalysedReports } from './intake';
import { improvementEngineOn, readImprovementSettings } from './settings';
import { cancelRunningTasks, planTasks, reapExpiredTasks } from './tasks';

export interface AdvanceSummary {
  readonly enabled: boolean;
  readonly reportsQueued: number;
  readonly tasksQueued: number;
  readonly tasksExpired: number;
  readonly tasksStopped: number;
  readonly deploymentsExpired: number;
  readonly watchesClosed: number;
  readonly noticesQueued: number;
  /** Steps that threw. The others ran all the same. */
  readonly failed: string[];
}

const NOTICE_BATCH = 50;
/** A fix that went live longer ago than this is not news, whatever kept its notice from being sent. */
const NOTICE_WINDOW_DAYS = 14;
const NOTICE_KEY_PREFIX = 'improvement-notify:';

/**
 * One notice per report whose problem is fixed in the app it came from: the newest merged
 * fix is live there now, and nobody has been told. The job is keyed by the report, so a
 * second tick, or a second fix later, never tells the same person twice.
 */
async function queueReporterNotices(db: DatabaseAdapter): Promise<number> {
  if (!(await readImprovementSettings(db)).notifyReporters) return 0;
  const rows = await db.query<{ id: string }>(
    `select r.id
       from public.improvement_reports r
       join public.improvement_issues i on i.id = r.issue_id
       join lateral (
         select f.id from public.improvement_fixes f
          where f.issue_id = i.id and f.state = 'merged'
          order by f.merged_at desc, f.id limit 1
       ) fix on true
       join ${releaseReachingSql({ app: 'r.surface', fix: 'fix.id', alias: 'live' })}
         on live.state = 'released'
      where i.status in ('awaiting_deployment', 'deployed', 'monitoring', 'resolved')
        and r.customer_notified_at is null
        and not r.suspicious
        and r.created_at < live.released_at
        and live.released_at > now() - make_interval(days => ${NOTICE_WINDOW_DAYS})
        and coalesce((select f.user_id from public.feedback f where f.id = r.feedback_id),
                     (select t.user_id from public.support_tickets t where t.id = r.ticket_id)) is not null
        and not exists (select 1 from public.background_jobs j
                         where j.queue = 'improvement' and j.idempotency_key = $1 || r.id::text)
      order by live.released_at, r.id
      limit ${NOTICE_BATCH}`,
    [NOTICE_KEY_PREFIX],
  );
  for (const { id } of rows) {
    await enqueueJob(db, {
      kind: 'improvement.notify-reporter',
      payload: { reportId: id },
      idempotencyKey: `${NOTICE_KEY_PREFIX}${id}`,
    });
  }
  return rows.length;
}

/**
 * One tick of the engine, run by the job drain before it claims work. Each step is on its
 * own, so one that fails is logged and the others still run. Switched off, the engine only
 * ends what is running: it starts nothing, closes nothing and tells nobody anything.
 */
export async function advanceImprovement(db: DatabaseAdapter): Promise<AdvanceSummary> {
  const failed: string[] = [];
  const step = async (name: string, run: () => Promise<number>): Promise<number> => {
    try {
      return await run();
    } catch (error) {
      logger.error({ error, step: name }, '[improvement] a step of the tick failed');
      failed.push(name);
      return 0;
    }
  };

  const enabled = await improvementEngineOn(db);
  const tasksExpired = await step(
    'expired tasks',
    async () => (await reapExpiredTasks(db)).expired,
  );
  const deploymentsExpired = await step(
    'expired deployments',
    async () => (await reapExpiredDeployments(db)).expired,
  );
  if (!enabled) {
    const tasksStopped = await step(
      'running tasks',
      async () => (await cancelRunningTasks(db)).cancelled,
    );
    return {
      enabled,
      reportsQueued: 0,
      tasksQueued: 0,
      tasksExpired,
      tasksStopped,
      deploymentsExpired,
      watchesClosed: 0,
      noticesQueued: 0,
      failed,
    };
  }
  return {
    enabled,
    reportsQueued: await step('reports', async () => (await sweepUnanalysedReports(db)).queued),
    tasksQueued: await step('plan', async () => (await planTasks(db)).queued),
    tasksExpired,
    tasksStopped: 0,
    deploymentsExpired,
    watchesClosed: await step('watches', async () => (await closeFinishedWatches(db)).resolved),
    noticesQueued: await step('notices', () => queueReporterNotices(db)),
    failed,
  };
}

/** Whether a tick did anything worth a line in the log. */
export function advanceDidWork(summary: AdvanceSummary): boolean {
  return (
    summary.failed.length > 0 ||
    Object.values(summary).some((value) => typeof value === 'number' && value > 0)
  );
}
