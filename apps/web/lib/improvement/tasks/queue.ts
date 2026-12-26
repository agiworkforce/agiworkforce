import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  IMPROVEMENT_ISSUE_STATUSES,
  improvementIssueRef,
  mayTransitionIssue,
  type ImprovementIssueStatus,
  type ImprovementTaskKind,
} from '@agiworkforce/cloud-contracts/improvement';
import type { ImprovementRiskClass } from '@agiworkforce/cloud-contracts/improvement-risk';

import type { ImprovementAgentKey } from '../agents/catalog';
import { requestApproval, startFixDecision, supersedeApprovals } from '../delivery/approvals';
import {
  ENGINE_ACTOR,
  lockIssue,
  recordIssueEvent,
  transitionIssue,
  type IssueActor,
  type IssueRecord,
} from '../issue-service';
import { readImprovementSettings } from '../settings';

import { TaskNotPossibleError } from './errors';
import { ENGINE_ID, TASK_ATTEMPT_CEILING } from './limits';
import { assessStart } from './start-risk';
import { lockTask, returnIssue, settleTask, type TaskRecord } from './store';

export const AGENT_FOR_KIND: Readonly<
  Record<
    ImprovementTaskKind,
    Extract<ImprovementAgentKey, 'issue_investigator' | 'software_engineer'>
  >
> = { investigate: 'issue_investigator', fix: 'software_engineer' };

/** Where engineering work on a problem may begin. A change already in review is finished or closed first. */
const WORKABLE: readonly ImprovementIssueStatus[] = [
  'new',
  'awaiting_investigation',
  'investigating',
  'confirmed',
  'awaiting_reproduction',
  'ready_for_engineering',
  'reopened',
];

/** Where a runner may begin work that is queued, which is less than where it may be queued. */
export const BEGINS_FROM: Readonly<Record<ImprovementTaskKind, readonly ImprovementIssueStatus[]>> =
  {
    investigate: IMPROVEMENT_ISSUE_STATUSES.filter(
      (status) => status === 'investigating' || mayTransitionIssue(status, 'investigating'),
    ),
    fix: ['ready_for_engineering', 'in_progress'],
  };

function actorId(actor: IssueActor): string {
  return actor.kind === 'engine' ? ENGINE_ID : actor.id;
}

function branchFor(issue: IssueRecord, kind: ImprovementTaskKind, attempt: number): string {
  return `improvement/${improvementIssueRef(issue.number).toLowerCase()}-${kind}-${attempt}`;
}

/** Whether a fix still needs a person to say it may start. */
export async function startNeedsApproval(
  tx: DatabaseAdapter,
  issueId: string,
  riskClass: ImprovementRiskClass,
): Promise<boolean> {
  return riskClass === 'high' && (await startFixDecision(tx, issueId)) !== 'approved';
}

/** Puts the question to the CEO and parks the problem until it is answered. */
export async function askToStart(
  tx: DatabaseAdapter,
  input: {
    issue: IssueRecord;
    riskClass: ImprovementRiskClass;
    reasons: readonly string[];
    actor: IssueActor;
  },
): Promise<void> {
  await requestApproval(
    tx,
    {
      action: 'start_fix',
      issueId: input.issue.id,
      headSha: null,
      riskClass: input.riskClass,
      reasons: input.reasons,
    },
    input.actor,
  );
  await transitionIssue(tx, {
    issueId: input.issue.id,
    to: 'awaiting_approval',
    actor: input.actor,
    note: 'A high-risk fix starts only after approval.',
  });
}

/**
 * Queues one piece of work. A high-risk fix is queued too, behind an approval: no runner
 * can claim it until the CEO has said yes, so the task's place is kept and nothing starts.
 */
export async function queueTask(
  tx: DatabaseAdapter,
  input: { issueId: string; kind: ImprovementTaskKind; actor: IssueActor },
): Promise<{ taskId: string }> {
  const { kind, actor } = input;
  const issue = await lockIssue(tx, input.issueId);
  if (!WORKABLE.includes(issue.status)) {
    throw new TaskNotPossibleError('No work can start on this problem from the status it has now.');
  }
  const [facts] = await tx.query<{
    active: boolean;
    attempts: number;
    likely_files: string[];
    risk_class: ImprovementRiskClass | null;
    agents_wait_for_person: boolean;
  }>(
    `select exists (select 1 from public.improvement_tasks t
                     where t.issue_id = i.id and t.state in ('queued', 'running')) as active,
            (select count(*)::int from public.improvement_tasks t
              where t.issue_id = i.id and t.kind = $2) as attempts,
            i.likely_files, i.risk_class, i.agents_wait_for_person
       from public.improvement_issues i where i.id = $1::uuid`,
    [issue.id, kind],
  );
  if (!facts || facts.active) {
    throw new TaskNotPossibleError(
      'An engineering task on this problem is already waiting or running.',
    );
  }
  if (facts.agents_wait_for_person) {
    throw new TaskNotPossibleError(
      'What this problem says came from a report that tries to direct an agent. Read it, correct it and clear the mark, and then start the work.',
    );
  }
  const attempt = facts.attempts + 1;
  if (attempt > TASK_ATTEMPT_CEILING) {
    throw new TaskNotPossibleError(
      `Agents have tried this ${TASK_ATTEMPT_CEILING} times. A person has to take it over.`,
    );
  }

  const settings = await readImprovementSettings(tx);
  const [task] = await tx.query<{ id: string }>(
    `insert into public.improvement_tasks
       (issue_id, kind, agent, attempt, branch, budget_microusd, created_by)
     values ($1::uuid, $2, $3, $4, $5, $6, $7)
     returning id`,
    [
      issue.id,
      kind,
      AGENT_FOR_KIND[kind],
      attempt,
      branchFor(issue, kind, attempt),
      settings.taskBudgetMicrousd,
      actorId(actor),
    ],
  );
  if (!task) throw new Error('The engineering task was not stored');
  await recordIssueEvent(tx, {
    issueId: issue.id,
    kind: 'task_queued',
    actor,
    detail: { taskId: task.id, task: kind, attempt },
  });

  if (kind === 'investigate') {
    if (issue.status === 'new' || issue.status === 'reopened') {
      await transitionIssue(tx, { issueId: issue.id, to: 'awaiting_investigation', actor });
    }
    return { taskId: task.id };
  }
  await transitionIssue(tx, { issueId: issue.id, to: 'ready_for_engineering', actor });
  const risk = assessStart({
    kind: issue.kind,
    surfaces: issue.surfaces,
    likelyFiles: facts.likely_files,
    riskClass: facts.risk_class,
  });
  if (await startNeedsApproval(tx, issue.id, risk.riskClass)) {
    await askToStart(tx, { issue, riskClass: risk.riskClass, reasons: risk.reasons, actor });
  }
  return { taskId: task.id };
}

/**
 * Stops a task. One nobody has claimed ends at once; a running one is told at its next
 * heartbeat and ends when its runner answers with what it spent.
 */
export async function cancelTask(
  tx: DatabaseAdapter,
  input: { taskId: string; actor: IssueActor },
): Promise<void> {
  const { task, issue } = await lockTask(tx, input.taskId);
  const by = actorId(input.actor);
  if (task.state === 'running') {
    if (task.cancelRequestedAt) return;
    await tx.execute(
      `update public.improvement_tasks
          set cancel_requested_at = now(), cancel_requested_by = $2 where id = $1::uuid`,
      [task.id, by],
    );
  } else if (task.state === 'queued') {
    await settleTask(tx, task.id, {
      state: 'cancelled',
      reason: 'Cancelled before it started.',
      stoppedBy: by,
    });
    if (task.kind === 'fix') {
      await supersedeApprovals(
        tx,
        { action: 'start_fix', issueId: issue.id },
        'The fix was cancelled before it started.',
        input.actor,
      );
    }
    await returnIssue(tx, {
      issue,
      kind: task.kind,
      actor: input.actor,
      note: 'The engineering task was cancelled.',
    });
  } else {
    throw new TaskNotPossibleError('This task has already ended.');
  }
  await recordIssueEvent(tx, {
    issueId: issue.id,
    kind: 'task_cancelled',
    actor: input.actor,
    detail: { taskId: task.id, task: task.kind, attempt: task.attempt },
  });
}

/**
 * Ends queued work the engine finds no use for any more, with the question whether it may
 * start. Only a problem that was parked for that question goes back; any other has moved on.
 */
export async function dropQueuedTask(
  tx: DatabaseAdapter,
  input: { task: TaskRecord; issue: IssueRecord; reason: string },
): Promise<void> {
  const { task, issue, reason } = input;
  await settleTask(tx, task.id, { state: 'cancelled', reason, stoppedBy: ENGINE_ID });
  await recordIssueEvent(tx, {
    issueId: issue.id,
    kind: 'task_cancelled',
    actor: ENGINE_ACTOR,
    note: reason,
    detail: { taskId: task.id, task: task.kind, attempt: task.attempt },
  });
  if (task.kind !== 'fix') return;
  const asked = await supersedeApprovals(
    tx,
    { action: 'start_fix', issueId: issue.id },
    reason,
    ENGINE_ACTOR,
  );
  if (asked > 0 && issue.status === 'awaiting_approval') {
    await returnIssue(tx, { issue, kind: 'fix', actor: ENGINE_ACTOR, note: reason });
  }
}

/** Tries the same kind of work again as a new attempt; the old one keeps its record. */
export async function retryTask(
  tx: DatabaseAdapter,
  input: { taskId: string; actor: IssueActor },
): Promise<{ taskId: string }> {
  const { task } = await lockTask(tx, input.taskId);
  if (task.state === 'queued' || task.state === 'running') {
    throw new TaskNotPossibleError('This task has not ended yet.');
  }
  if (task.state === 'succeeded') {
    throw new TaskNotPossibleError('This task did what it was asked. Start a new one instead.');
  }
  return queueTask(tx, { issueId: task.issueId, kind: task.kind, actor: input.actor });
}
