import 'server-only';

import {
  improvementIssueRef,
  type ImprovementStep,
  type ImprovementStepState,
  type ImprovementStepView,
  type ImprovementTaskKind,
  type ImprovementTaskState,
  type ImprovementTaskView,
} from '@agiworkforce/cloud-contracts/improvement';

import { buildPage } from '@/lib/identity/pagination';

import { TASK_GROUPS, type TaskGroup, type TaskListPage, type TaskListQuery } from './contract';
import {
  Binds,
  asCounts,
  timeCursor,
  iso,
  isoOrNull,
  sortableTime,
  type ConsoleViewer,
  type Db,
} from './shared';

export const TASK_PAGE_SIZE = 20;

export interface TaskRow {
  id: string;
  issue_id: string;
  issue_number: string | number;
  issue_title: string;
  kind: ImprovementTaskKind;
  state: ImprovementTaskState;
  agent: string;
  attempt: number;
  runner_id: string | null;
  budget_microusd: string | number;
  spent_microusd: string | number;
  failure_reason: string | null;
  cancel_requested_at: Date | string | null;
  created_at: Date | string;
  started_at: Date | string | null;
  finished_at: Date | string | null;
}

export const TASK_COLUMNS = `t.id, t.issue_id, ti.number as issue_number, ti.title as issue_title,
  t.kind, t.state, t.agent, t.attempt, t.runner_id, t.budget_microusd, t.spent_microusd,
  t.failure_reason, t.cancel_requested_at, t.created_at, t.started_at, t.finished_at`;

interface StepRow {
  task_id: string;
  step: ImprovementStep;
  state: ImprovementStepState;
  summary: string;
  command: string | null;
  exit_code: number | null;
  duration_ms: number;
  cost_microusd: string | number;
  output_tail: string | null;
  created_at: Date | string;
}

/**
 * The steps of the given tasks in the order they ran. What a runner ran and what came back
 * is for those who do the engineering; everybody else sees that the step passed or failed.
 * A list keeps the output of failed steps only, because a page of full logs is megabytes.
 */
export async function readSteps(
  db: Db,
  taskIds: readonly string[],
  viewer: ConsoleViewer,
  options: { fullOutput: boolean },
): Promise<Map<string, ImprovementStepView[]>> {
  const byTask = new Map<string, ImprovementStepView[]>();
  if (taskIds.length === 0) return byTask;
  const rows = await db.query<StepRow>(
    `select task_id, step, state, summary, command, exit_code, duration_ms, cost_microusd,
            case when $2 or state = 'failed' then output_tail end as output_tail, created_at
       from public.improvement_task_steps
      where task_id = any($1::uuid[])
      order by id`,
    [[...taskIds], options.fullOutput],
  );
  const showsWork = viewer.holds('improvement.engineer');
  for (const row of rows) {
    const steps = byTask.get(row.task_id) ?? [];
    steps.push({
      step: row.step,
      state: row.state,
      summary: row.summary,
      command: showsWork ? row.command : null,
      exitCode: showsWork ? row.exit_code : null,
      durationMs: row.duration_ms,
      costMicrousd: Number(row.cost_microusd),
      outputTail: showsWork ? row.output_tail : null,
      createdAt: iso(row.created_at),
    });
    byTask.set(row.task_id, steps);
  }
  return byTask;
}

export function toTaskView(row: TaskRow, steps: ImprovementStepView[]): ImprovementTaskView {
  return {
    id: row.id,
    issueId: row.issue_id,
    issueRef: improvementIssueRef(Number(row.issue_number)),
    issueTitle: row.issue_title,
    kind: row.kind,
    state: row.state,
    agent: row.agent,
    attempt: row.attempt,
    runnerId: row.runner_id,
    budgetMicrousd: Number(row.budget_microusd),
    spentMicrousd: Number(row.spent_microusd),
    failureReason: row.failure_reason,
    cancelRequested: row.cancel_requested_at !== null,
    createdAt: iso(row.created_at),
    startedAt: isoOrNull(row.started_at),
    finishedAt: isoOrNull(row.finished_at),
    steps,
  };
}

const GROUP_PREDICATES: Readonly<Record<TaskGroup, string>> = {
  active: `t.state in ('queued', 'running')`,
  stopped: `t.state in ('failed', 'blocked')`,
  finished: `t.state in ('succeeded', 'cancelled')`,
  all: 'true',
};

export async function listTasks(
  db: Db,
  query: TaskListQuery,
  viewer: ConsoleViewer,
): Promise<TaskListPage> {
  const cursor = timeCursor(query.cursor);
  const list = new Binds();
  const clauses = [GROUP_PREDICATES[query.group]];
  if (query.kind) clauses.push(`t.kind = ${list.add(query.kind)}`);
  if (cursor) {
    clauses.push(
      `(t.created_at, t.id) < (${list.add(cursor.sortValue)}::timestamptz, ${list.add(cursor.id)}::uuid)`,
    );
  }
  const limit = list.add(TASK_PAGE_SIZE + 1);
  const [rows, countRows] = await Promise.all([
    db.query<TaskRow & { sort_key: string }>(
      `select ${TASK_COLUMNS}, ${sortableTime('t.created_at')} as sort_key
         from public.improvement_tasks t
         join public.improvement_issues ti on ti.id = t.issue_id
        where ${clauses.join(' and ')}
        order by t.created_at desc, t.id desc
        limit ${limit}`,
      list.values,
    ),
    db.query<Record<string, string | number>>(
      `select ${TASK_GROUPS.map(
        (group) => `count(*) filter (where ${GROUP_PREDICATES[group]}) as "${group}"`,
      ).join(', ')}
         from public.improvement_tasks t
        where $1::text is null or t.kind = $1`,
      [query.kind ?? null],
    ),
  ]);
  const page = buildPage(rows, TASK_PAGE_SIZE, (row) => ({ sortValue: row.sort_key, id: row.id }));
  const steps = await readSteps(
    db,
    page.items.map((row) => row.id),
    viewer,
    { fullOutput: false },
  );
  return {
    tasks: page.items.map((row) => toTaskView(row, steps.get(row.id) ?? [])),
    nextCursor: page.nextCursor,
    counts: asCounts(TASK_GROUPS, countRows[0]),
  };
}
