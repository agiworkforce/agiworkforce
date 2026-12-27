import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { logger } from '@/lib/logger';
import { evaluateBurnRates } from '@/lib/server/slo/attainment';

import { unreadReportsBefore } from '../intake';
import { ENGINE_ACTOR, lockIssue, transitionIssue } from '../issue-service';

const RESOLUTION_MAX = 2_000;
const CLOSE_BATCH = 50;

/**
 * Ends the watch over fixes that stayed fixed. A report from a build that holds the fix
 * would have reopened the problem, so what is left at the end of the time held. That is known
 * only once every report written in that time was read and production was looked at after it,
 * so a watch that ended while the engine, the analyst or the runner was off stays open until
 * both happened. While a service level is failing sharply, or cannot be read, nothing is closed
 * either: an outage hides the reports that would have said otherwise.
 */
export async function closeFinishedWatches(db: DatabaseAdapter): Promise<{ resolved: number }> {
  const due = await db.query<{ id: string }>(
    `select id from public.improvement_issues
      where status = 'monitoring' and monitor_until <= now()
      order by monitor_until limit ${CLOSE_BATCH}`,
  );
  if (due.length === 0) return { resolved: 0 };
  const { alerts, failed } = await evaluateBurnRates(new Date(), db);
  const burning = alerts.filter((alert) => alert.severity === 'critical');
  if (burning.length > 0 || failed.length > 0) {
    logger.warn(
      {
        objectives: burning.map((alert) => alert.id),
        unread: failed.map(({ id }) => id),
        waiting: due.length,
      },
      '[improvement] watches kept open while a service level is failing or cannot be read',
    );
    return { resolved: 0 };
  }
  let resolved = 0;
  for (const { id } of due) {
    if (await db.transaction((tx) => closeWatch(tx, id))) resolved += 1;
  }
  return { resolved };
}

async function closeWatch(tx: DatabaseAdapter, issueId: string): Promise<boolean> {
  const issue = await lockIssue(tx, issueId);
  // A report or a rollback may have reopened it, or extended the watch, since it was listed.
  if (issue.status !== 'monitoring' || !issue.monitorUntil) return false;
  const [fix] = await tx.query<{ summary: string; live: boolean | null }>(
    `select f.summary, (select bool_and(r.state = 'released' and r.observed_at > $2::timestamptz)
                          from public.improvement_fix_releases r where r.fix_id = f.id) as live
       from public.improvement_fixes f
      where f.issue_id = $1::uuid and f.state = 'merged'
      order by f.merged_at desc, f.id limit 1`,
    [issue.id, issue.monitorUntil],
  );
  if (!fix || fix.live !== true) return false;
  if (await unreadReportsBefore(tx, issue.id, new Date(issue.monitorUntil))) return false;
  await transitionIssue(tx, {
    issueId: issue.id,
    to: 'resolved',
    actor: ENGINE_ACTOR,
    note: 'Nobody reported the problem from a build with the fix during the watch.',
    resolution: fix.summary.slice(0, RESOLUTION_MAX),
  });
  return true;
}
