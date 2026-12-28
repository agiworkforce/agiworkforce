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
 * their place in the list without it, and run again only once their owner resumes them.
 */
export async function releaseSchedulesOfDeletedProject(
  db: Pick<DatabaseAdapter, 'execute'>,
  project: OwnedProject,
): Promise<void> {
  await db.execute(
    `update scheduled_tasks
        set project_id = null,
            status = case when ${STILL_RUNS} then 'paused' else status end,
            is_enabled = case when ${STILL_RUNS} then false else is_enabled end,
            next_execution_at = case when ${STILL_RUNS} then null else next_execution_at end,
            paused_reason = case when ${STILL_RUNS} then null else paused_reason end,
            updated_at = now()
      where project_id = $1 and user_id = $2`,
    [project.projectId, project.userId],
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
