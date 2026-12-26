import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type {
  ImprovementTaskKind,
  ImprovementTaskState,
} from '@agiworkforce/cloud-contracts/improvement';

import { lockIssue, transitionIssue, type IssueActor, type IssueRecord } from '../issue-service';

import { ImprovementTaskNotFoundError } from './errors';
import { safeTextOrNull } from './safe-text';

export interface TaskRecord {
  id: string;
  issueId: string;
  kind: ImprovementTaskKind;
  state: ImprovementTaskState;
  agent: string;
  attempt: number;
  branch: string;
  runnerId: string | null;
  leaseToken: string | null;
  budgetMicrousd: number;
  spentMicrousd: number;
  cancelRequestedAt: string | null;
  cancelRequestedBy: string | null;
  overtime: boolean;
}

interface TaskRow {
  id: string;
  issue_id: string;
  kind: ImprovementTaskKind;
  state: ImprovementTaskState;
  agent: string;
  attempt: number;
  branch: string;
  runner_id: string | null;
  lease_token: string | null;
  budget_microusd: string | number;
  spent_microusd: string | number;
  cancel_requested_at: Date | string | null;
  cancel_requested_by: string | null;
  overtime: boolean | null;
}

/** When the present round of work on an issue began: its last reopening, or the beginning. */
export const ROUND_START = (issue: string) =>
  `coalesce((select max(e.created_at) from public.improvement_issue_events e
              where e.issue_id = ${issue} and e.to_status = 'reopened'), '-infinity'::timestamptz)`;

/**
 * Locks a task and the issue it is about. Everything that touches both takes the issue
 * first, as the console does when it starts from the issue, so the two never wait for
 * each other.
 */
export async function lockTask(
  tx: DatabaseAdapter,
  taskId: string,
  maxMinutes = 0,
): Promise<{ task: TaskRecord; issue: IssueRecord }> {
  const [ref] = await tx.query<{ issue_id: string }>(
    'select issue_id from public.improvement_tasks where id = $1::uuid',
    [taskId],
  );
  if (!ref) throw new ImprovementTaskNotFoundError(taskId);
  const issue = await lockIssue(tx, ref.issue_id);
  const [row] = await tx.query<TaskRow>(
    `select id, issue_id, kind, state, agent, attempt, branch, runner_id, lease_token,
            budget_microusd, spent_microusd, cancel_requested_at, cancel_requested_by,
            started_at + make_interval(mins => $2::int) < now() as overtime
       from public.improvement_tasks where id = $1::uuid for update`,
    [taskId, maxMinutes],
  );
  if (!row) throw new ImprovementTaskNotFoundError(taskId);
  return {
    issue,
    task: {
      id: row.id,
      issueId: row.issue_id,
      kind: row.kind,
      state: row.state,
      agent: row.agent,
      attempt: row.attempt,
      branch: row.branch,
      runnerId: row.runner_id,
      leaseToken: row.lease_token,
      budgetMicrousd: Number(row.budget_microusd),
      spentMicrousd: Number(row.spent_microusd),
      cancelRequestedAt: row.cancel_requested_at
        ? new Date(row.cancel_requested_at).toISOString()
        : null,
      cancelRequestedBy: row.cancel_requested_by,
      overtime: row.overtime === true,
    },
  };
}

export type FinishedTaskState = Extract<
  ImprovementTaskState,
  'succeeded' | 'failed' | 'blocked' | 'cancelled'
>;

const REASON_MAX = 600;

/**
 * Ends a task and its lease. The token stays on the row: whatever arrives later with it no
 * longer finds a running task, and is still known to come from the runner that had it.
 */
export async function settleTask(
  tx: DatabaseAdapter,
  taskId: string,
  end: {
    state: FinishedTaskState;
    reason?: string | null;
    spentMicrousd?: number;
    result?: Record<string, unknown> | null;
    /** Who stopped it, when it was stopped and nobody had asked before. */
    stoppedBy?: string | null;
  },
): Promise<void> {
  await tx.execute(
    `update public.improvement_tasks
        set state = $2,
            lease_expires_at = null,
            finished_at = now(),
            failure_reason = $3,
            spent_microusd = greatest(spent_microusd, $4::bigint),
            result = coalesce($5::jsonb, result),
            cancel_requested_at = case when $6::text is null then cancel_requested_at
                                       else coalesce(cancel_requested_at, now()) end,
            cancel_requested_by = coalesce(cancel_requested_by, $6::text)
      where id = $1::uuid and state in ('queued', 'running')`,
    [
      taskId,
      end.state,
      safeTextOrNull(end.reason, REASON_MAX),
      end.spentMicrousd ?? 0,
      end.result ? JSON.stringify(end.result) : null,
      end.stoppedBy ?? null,
    ],
  );
}

export async function setAssignedAgent(
  tx: DatabaseAdapter,
  issueId: string,
  agent: string | null,
): Promise<void> {
  await tx.execute('update public.improvement_issues set assigned_agent = $2 where id = $1::uuid', [
    issueId,
    agent,
  ]);
}

/**
 * Puts an issue back where work on it can start again after a task ended without a result.
 * An issue that a person or a release moved on in the meantime stays where it is.
 */
export async function returnIssue(
  tx: DatabaseAdapter,
  input: { issue: IssueRecord; kind: ImprovementTaskKind; actor: IssueActor; note: string },
): Promise<void> {
  const { issue, kind, actor, note } = input;
  await setAssignedAgent(tx, issue.id, null);
  if (kind === 'investigate' && issue.status === 'investigating') {
    await transitionIssue(tx, { issueId: issue.id, to: 'awaiting_investigation', actor, note });
  }
  if (kind === 'fix' && (issue.status === 'in_progress' || issue.status === 'awaiting_approval')) {
    await transitionIssue(tx, { issueId: issue.id, to: 'ready_for_engineering', actor, note });
  }
}
