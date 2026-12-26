import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { ENGINE_ACTOR, recordIssueEvent } from '../issue-service';

import { lockTask, returnIssue, settleTask } from './store';

const REAP_BATCH = 20;

/**
 * Ends the tasks whose runner stopped answering. What they spent is not known, only what they
 * were allowed, so all of that counts against the day. Rows someone is working on right now
 * are left for the next pass.
 */
export async function reapExpiredInside(tx: DatabaseAdapter): Promise<number> {
  const expired = await tx.query<{ id: string }>(
    `select t.id from public.improvement_tasks t
       join public.improvement_issues i on i.id = t.issue_id
      where t.state = 'running' and t.lease_expires_at < now()
      order by t.lease_expires_at limit ${REAP_BATCH}
        for update of t, i skip locked`,
  );
  for (const { id } of expired) {
    const { task, issue } = await lockTask(tx, id);
    const cancelled = task.cancelRequestedAt !== null;
    const reason = cancelled
      ? 'Cancelled, and the runner did not answer again.'
      : `The runner stopped answering, so the task was taken from it.${
          task.kind === 'fix' ? ` Anything it pushed is on ${task.branch}.` : ''
        }`;
    await settleTask(tx, id, {
      state: cancelled ? 'cancelled' : 'failed',
      reason,
      spentMicrousd: task.budgetMicrousd,
    });
    await returnIssue(tx, { issue, kind: task.kind, actor: ENGINE_ACTOR, note: reason });
    await recordIssueEvent(tx, {
      issueId: issue.id,
      kind: 'task_ended',
      actor: ENGINE_ACTOR,
      note: reason,
      detail: {
        taskId: id,
        task: task.kind,
        attempt: task.attempt,
        state: cancelled ? 'cancelled' : 'failed',
      },
    });
  }
  return expired.length;
}

export async function reapExpiredTasks(db: DatabaseAdapter): Promise<{ expired: number }> {
  return { expired: await db.transaction(reapExpiredInside) };
}
