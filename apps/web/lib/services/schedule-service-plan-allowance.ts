import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { getBillingPlanPricing, getPlanMaxScheduledTasks } from '@agiworkforce/types';
import type { ScheduledExecutionCancellation, ScheduleTask } from './schedule-service';

export const SCHEDULES_NOT_IN_PLAN_CODE = 'schedules_not_in_plan';
export const SCHEDULE_LIMIT_REACHED_CODE = 'schedule_limit_reached';

/**
 * Whether a schedule that has come due is inside the plan the account holds
 * now. The allowance is asked when a schedule is added and when one is turned
 * back on, but an account that moves to a smaller plan already has schedules
 * running. Those keep running in the order they were made, oldest first, up to
 * the new allowance; a newer one past it is refused here and the caller pauses
 * it (WEB-SCHEDULE-RESUME-PLAN-QUOTA-01).
 *
 * The count is the same measure the add and resume checks use: every stored
 * schedule of the account, whatever its state. A plan with no allowance at all
 * is not decided here: the managed-compute access gate every unattended run
 * asks next answers it.
 */
export async function scheduleRunOverPlanAllowance(
  db: DatabaseAdapter,
  task: Pick<ScheduleTask, 'id' | 'userId'>,
  planTier: string | null | undefined,
): Promise<ScheduledExecutionCancellation | null> {
  const limit = getPlanMaxScheduledTasks(planTier);
  if (limit === null || limit <= 0) return null;

  const [row] = await db.query<{ count: string | number | null }>(
    `select count(*)::text as count
       from scheduled_tasks earlier
      where earlier.user_id = $1
        and (earlier.created_at, earlier.id) < (
          select this_task.created_at, this_task.id
            from scheduled_tasks this_task
           where this_task.id = $2 and this_task.user_id = $1
        )`,
    [task.userId, task.id],
  );
  const madeBefore = Number.parseInt(String(row?.count ?? '0'), 10);
  if (!Number.isFinite(madeBefore) || madeBefore < limit) return null;
  const label = getBillingPlanPricing(planTier).label;
  return {
    reason: 'plan_schedule_limit',
    code: SCHEDULE_LIMIT_REACHED_CODE,
    message:
      `${label} plans can have up to ${limit} scheduled ${limit === 1 ? 'task' : 'tasks'}, ` +
      `so this newer one is paused. Delete schedules until you have ${limit} or fewer, or upgrade, to run it again.`,
  };
}
