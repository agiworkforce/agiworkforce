import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

export const SCHEDULE_PROJECT_DELETED_MESSAGE =
  'The project of this task was deleted, so the task is paused. Resume it to run it without the project.';

interface OwnedProject {
  projectId: string;
  userId: string;
}

const STILL_RUNS = `(status = 'active' or (status = 'paused' and paused_reason = 'approval_required'))`;

/**
 * A deleted project keeps its row, so the foreign key never lets go of its tasks. They keep
 * their place in the list without it, and run again only once their owner resumes them. A run
 * that waits for approval ends, because what it saved to go on with is the project's content.
 * `tx` is a transaction: the tasks are locked first, as a run locks its task before it begins to
 * wait, so a run that began just before this is among the runs that end.
 */
export async function releaseSchedulesOfDeletedProject(
  tx: Pick<DatabaseAdapter, 'query' | 'execute'>,
  project: OwnedProject,
): Promise<void> {
  const released = await tx.query<{ id: string }>(
    `update scheduled_tasks
        set project_id = null,
            status = case when ${STILL_RUNS} then 'paused' else status end,
            is_enabled = case when ${STILL_RUNS} then false else is_enabled end,
            next_execution_at = case when ${STILL_RUNS} then null else next_execution_at end,
            paused_reason = case when ${STILL_RUNS} then null else paused_reason end,
            updated_at = now()
      where project_id = $1 and user_id = $2
      returning id`,
    [project.projectId, project.userId],
  );
  if (released.length === 0) return;
  await tx.execute(
    `update scheduled_task_runs
        set status = 'cancelled',
            completed_at = now(),
            duration_ms = greatest(0, floor(extract(epoch from now() - started_at) * 1000))::integer,
            error = $2,
            approval_checkpoint = null,
            approval_request = null,
            approval_requested_at = null,
            approval_expires_at = null
      where task_id = any($1::uuid[]) and status = 'awaiting_approval'`,
    [released.map((task) => task.id), SCHEDULE_PROJECT_DELETED_MESSAGE],
  );
}

export async function isProjectDeleted(
  db: Pick<DatabaseAdapter, 'query'>,
  project: OwnedProject,
): Promise<boolean> {
  const rows = await db.query<{ id: string }>(
    `select id from user_projects where id = $1 and user_id = $2 and deleted_at is not null`,
    [project.projectId, project.userId],
  );
  return rows.length > 0;
}
