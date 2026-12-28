import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

const PROJECT_OF_TASK_DELETED = 'The project of this task was deleted, so the task is paused.';
const PROJECT_OF_RUN_DELETED = 'The project this run started in was deleted, so the run ended.';

export const SCHEDULE_PROJECT_DELETED_MESSAGE = `${PROJECT_OF_TASK_DELETED} Resume it to run it without the project.`;

interface OwnedProject {
  projectId: string;
  userId: string;
  organizationId: string | null;
}

interface TaskAfterDeletion {
  scheduleType: string;
  paused: boolean;
  moved: boolean;
}

/** A one-time task is not resumed while its time lies in the past, and Run now needs it resumed. */
function projectDeletedMessage(task: TaskAfterDeletion): string {
  const lead = task.moved ? PROJECT_OF_RUN_DELETED : PROJECT_OF_TASK_DELETED;
  if (task.moved && !task.paused) return lead;
  const outcome = task.moved ? 'again' : 'without the project';
  const resume =
    task.scheduleType === 'once'
      ? `If its time has passed, edit it to give it a new time. Then resume it to run it ${outcome}.`
      : `Resume it to run it ${outcome}.`;
  return `${lead}${task.moved ? ' The task is paused.' : ''} ${resume}`;
}

export function isProjectDeletedMessage(error: string | null | undefined): error is string {
  return Boolean(
    error?.startsWith(PROJECT_OF_TASK_DELETED) || error?.startsWith(PROJECT_OF_RUN_DELETED),
  );
}

const STILL_RUNS = `(status = 'active' or (status = 'paused' and paused_reason = 'approval_required'))`;

/**
 * A deleted project keeps its row, so the foreign key never lets go of its tasks. They keep
 * their place in the list without it, and run again only once their owner resumes them. A run
 * that waits for approval ends with the project it started in, whatever project its task has by
 * now, because what it saved to go on with is that project's content. A run saved before runs
 * kept their project goes by its task's. `tx` is a transaction that holds the project's row, as a
 * run does before it begins to wait. Tasks are locked before their runs, as an approval does.
 */
export async function releaseSchedulesOfDeletedProject(
  tx: Pick<DatabaseAdapter, 'query' | 'execute'>,
  project: OwnedProject,
): Promise<void> {
  const tasks = await tx.query<{
    id: string;
    schedule_type: string;
    status: string;
    in_project: boolean;
  }>(
    `select task.id, task.schedule_type, task.status,
            task.project_id is not distinct from $1::uuid as in_project
       from scheduled_tasks as task
      where task.user_id = $2
        and task.organization_id is not distinct from $3::uuid
        and (task.project_id = $1::uuid or exists (
          select 1 from scheduled_task_runs as run
           where run.task_id = task.id and run.status = 'awaiting_approval'
             and run.approval_checkpoint ->> 'startedInProjectId' = $1::uuid::text))
      order by task.id
      for update of task`,
    [project.projectId, project.userId, project.organizationId],
  );
  if (tasks.length === 0) return;
  const inProject = tasks.filter((task) => task.in_project).map((task) => task.id);
  const moved = tasks.filter((task) => !task.in_project).map((task) => task.id);
  await tx.execute(
    `update scheduled_tasks
        set project_id = null,
            status = case when ${STILL_RUNS} then 'paused' else status end,
            is_enabled = case when ${STILL_RUNS} then false else is_enabled end,
            next_execution_at = case when ${STILL_RUNS} then null else next_execution_at end,
            paused_reason = case when ${STILL_RUNS} then null else paused_reason end,
            updated_at = now()
      where id = any($1::uuid[]) and user_id = $2
        and organization_id is not distinct from $3::uuid`,
    [inProject, project.userId, project.organizationId],
  );
  await tx.execute(
    `update scheduled_task_runs as run
        set status = 'cancelled',
            completed_at = now(),
            duration_ms = greatest(0, floor(extract(epoch from now() - run.started_at) * 1000))::integer,
            error = ended.error,
            approval_checkpoint = null,
            approval_request = null,
            approval_requested_at = null,
            approval_expires_at = null
       from unnest($1::uuid[], $2::text[], $3::boolean[]) as ended(task_id, error, in_project)
      where run.task_id = ended.task_id
        and run.status = 'awaiting_approval'
        and case when run.approval_checkpoint -> 'startedInProjectId' is null then ended.in_project
                 else run.approval_checkpoint ->> 'startedInProjectId' = $4::uuid::text end`,
    [
      tasks.map((task) => task.id),
      tasks.map((task) =>
        projectDeletedMessage({
          scheduleType: task.schedule_type,
          paused: task.status === 'paused',
          moved: !task.in_project,
        }),
      ),
      tasks.map((task) => task.in_project),
      project.projectId,
    ],
  );
  if (moved.length === 0) return;
  await tx.execute(
    `update scheduled_tasks as task
        set paused_reason = null, updated_at = now()
      where task.id = any($1::uuid[]) and task.user_id = $2
        and task.organization_id is not distinct from $3::uuid
        and task.status = 'paused' and task.paused_reason = 'approval_required'
        and not exists (
          select 1 from scheduled_task_runs as run
           where run.task_id = task.id and run.status = 'awaiting_approval')`,
    [moved, project.userId, project.organizationId],
  );
}

/**
 * Reads the project behind a shared lock, so a deletion under way is waited for, and one that
 * starts later waits for the caller's transaction. A project whose row is gone was removed for good.
 */
export async function isProjectDeleted(
  db: Pick<DatabaseAdapter, 'query'>,
  project: OwnedProject,
): Promise<boolean> {
  const [row] = await db.query<{ deleted: boolean }>(
    `select deleted_at is not null as deleted from user_projects
      where id = $1 and user_id = $2 and organization_id is not distinct from $3::uuid
      for share`,
    [project.projectId, project.userId, project.organizationId],
  );
  return row?.deleted !== false;
}

/** Why a run ends that was at work while its project was deleted, by what its task is now. */
export async function endedRunMessage(
  db: Pick<DatabaseAdapter, 'query'>,
  run: { taskId: string; userId: string; organizationId: string | null },
): Promise<string> {
  const [task] = await db.query<{
    schedule_type: string;
    status: string;
    project_id: string | null;
  }>(
    `select schedule_type, status, project_id from scheduled_tasks
      where id = $1 and user_id = $2 and organization_id is not distinct from $3::uuid`,
    [run.taskId, run.userId, run.organizationId],
  );
  if (!task) return SCHEDULE_PROJECT_DELETED_MESSAGE;
  const paused = task.status === 'paused';
  return projectDeletedMessage({
    scheduleType: task.schedule_type,
    paused,
    moved: !paused || task.project_id !== null,
  });
}
