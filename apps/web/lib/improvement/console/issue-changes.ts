import 'server-only';

import { HIGH_RISK_ISSUE_KINDS } from '@agiworkforce/cloud-contracts/improvement-risk';
import type { ImprovementIssueChange } from '@agiworkforce/cloud-contracts/improvement';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { roleHasCapability, type Capability } from '@/features/admin/lib/staff-capabilities';
import {
  StaleIssueVersionError,
  lockIssue,
  mergeIssueInto,
  recordIssueEvent,
  transitionIssue,
  type IssueActor,
  type IssueRecord,
} from '@/lib/improvement/issue-service';
import { supersedeApprovals } from '@/lib/improvement/delivery/approvals';
import { cancelTask, queueTask } from '@/lib/improvement/tasks';
import { resolveStaffContext } from '@/lib/server/staff-access';

import { endsWork, mayStaffSetStatus } from './contract';

/** The person's role does not reach this change, although it reaches the problem. */
export class ImprovementCapabilityError extends Error {
  constructor(readonly capability: Capability) {
    super(`This change needs ${capability}`);
    this.name = 'ImprovementCapabilityError';
  }
}

/** Only the work itself moves a problem to this status. */
export class StatusNotSetByHandError extends Error {
  constructor() {
    super('This status is set by the work, not by hand');
    this.name = 'StatusNotSetByHandError';
  }
}

export class IssueAssigneeError extends Error {
  constructor() {
    super('That person has no access to product problems');
    this.name = 'IssueAssigneeError';
  }
}

export interface IssueChangeOutcome {
  /** What the change replaced and what it wrote, for the audit record. */
  before: Record<string, unknown>;
  after: Record<string, unknown>;
}

async function lockAtVersion(
  tx: DatabaseAdapter,
  issueId: string,
  expectedVersion: number,
): Promise<IssueRecord> {
  const issue = await lockIssue(tx, issueId);
  if (issue.version !== expectedVersion) throw new StaleIssueVersionError(issue.version);
  return issue;
}

/**
 * A finished problem has nothing left to work on, so a task still open on it is stopped and
 * nobody is asked about its fix any more. Called after the problem moved: stopping a task
 * puts a problem it still owns back in line.
 */
async function stopWork(tx: DatabaseAdapter, issueId: string, actor: IssueActor): Promise<void> {
  const active = await tx.query<{ id: string }>(
    `select id from public.improvement_tasks
      where issue_id = $1::uuid and state in ('queued', 'running') and cancel_requested_at is null`,
    [issueId],
  );
  for (const task of active) await cancelTask(tx, { taskId: task.id, actor });
  for (const action of ['start_fix', 'merge'] as const) {
    await supersedeApprovals(tx, { action, issueId }, 'The problem was closed.', actor);
  }
}

type Edit = Extract<ImprovementIssueChange, { action: 'edit' }>;

async function editIssue(
  tx: DatabaseAdapter,
  issue: IssueRecord,
  change: Edit,
  actor: IssueActor,
  holds: (capability: Capability) => boolean,
): Promise<IssueChangeOutcome> {
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  const fields = ['title', 'kind', 'severity', 'components'] as const;
  for (const name of fields) {
    const next = change[name];
    if (next === undefined || JSON.stringify(next) === JSON.stringify(issue[name])) continue;
    before[name] = issue[name];
    after[name] = next;
  }
  if (Object.keys(after).length === 0) return { before, after };

  // The kind decides who must approve a fix, so taking the high-risk kind off a problem is
  // itself a decision for whoever approves high-risk changes.
  const lowersRisk =
    after['kind'] !== undefined &&
    HIGH_RISK_ISSUE_KINDS.includes(issue.kind) &&
    !HIGH_RISK_ISSUE_KINDS.includes(String(after['kind']));
  if (lowersRisk && !holds('improvement.approve_high')) {
    throw new ImprovementCapabilityError('improvement.approve_high');
  }

  await tx.execute(
    `update public.improvement_issues
        set title = coalesce($2, title), kind = coalesce($3, kind),
            severity = coalesce($4, severity), components = coalesce($5::text[], components),
            version = version + 1
      where id = $1::uuid`,
    [
      issue.id,
      after['title'] ?? null,
      after['kind'] ?? null,
      after['severity'] ?? null,
      after['components'] ? [...new Set(change.components)] : null,
    ],
  );
  await recordIssueEvent(tx, {
    issueId: issue.id,
    kind: 'edited',
    actor,
    detail: { before, after },
  });
  return { before, after };
}

/**
 * Refuses somebody who could not open the problem. It asks the identity provider, so it runs
 * before the change's transaction and never while the problem's row is locked.
 */
export async function assertMayBeAssigned(assigneeUserId: string): Promise<void> {
  const staff = await resolveStaffContext(assigneeUserId, assigneeUserId);
  if (!staff || (staff.kind === 'staff' && !roleHasCapability(staff.role, 'improvement.read'))) {
    throw new IssueAssigneeError();
  }
}

async function assignIssue(
  tx: DatabaseAdapter,
  issue: IssueRecord,
  assigneeUserId: string | null,
  actor: IssueActor,
): Promise<IssueChangeOutcome> {
  const [row] = await tx.query<{ previous: string | null }>(
    `with old as (select assignee_user_id from public.improvement_issues where id = $1::uuid)
     update public.improvement_issues i
        set assignee_user_id = $2, version = version + 1
       from old
      where i.id = $1::uuid and i.assignee_user_id is distinct from $2
      returning old.assignee_user_id as previous`,
    [issue.id, assigneeUserId],
  );
  if (!row) return { before: {}, after: {} };
  await recordIssueEvent(tx, {
    issueId: issue.id,
    kind: assigneeUserId === null ? 'unassigned' : 'assigned',
    actor,
    detail: { from: row.previous, to: assigneeUserId },
  });
  return { before: { assignee: row.previous }, after: { assignee: assigneeUserId } };
}

/** The issue service takes both rows in one order, so neither may be locked before it is called. */
async function mergeIssue(
  tx: DatabaseAdapter,
  input: { issueId: string; targetIssueId: string; expectedVersion: number; actor: IssueActor },
): Promise<IssueChangeOutcome> {
  const [previous] = await tx.query<{ status: string }>(
    'select status from public.improvement_issues where id = $1::uuid',
    [input.issueId],
  );
  await mergeIssueInto(tx, input);
  await stopWork(tx, input.issueId, input.actor);
  return {
    before: { status: previous?.status ?? null },
    after: { status: 'duplicate', duplicateOf: input.targetIssueId },
  };
}

/**
 * One change a person makes to a problem, inside the caller's transaction. Everything that
 * says what happened to the work goes through the issue service, which asks for the evidence;
 * this adds only what a person may do on top of it.
 */
export async function changeIssue(
  tx: DatabaseAdapter,
  input: {
    issueId: string;
    change: ImprovementIssueChange;
    actorUserId: string;
    holds: (capability: Capability) => boolean;
  },
): Promise<IssueChangeOutcome> {
  const { issueId, change, holds } = input;
  const actor: IssueActor = { kind: 'staff', id: input.actorUserId };
  if (change.action === 'merge_into') {
    return mergeIssue(tx, {
      issueId,
      targetIssueId: change.targetIssueId,
      expectedVersion: change.expectedVersion,
      actor,
    });
  }
  const issue = await lockAtVersion(tx, issueId, change.expectedVersion);

  switch (change.action) {
    case 'set_status': {
      if (!mayStaffSetStatus(change.status)) throw new StatusNotSetByHandError();
      const moved = await transitionIssue(tx, {
        issueId,
        to: change.status,
        actor,
        note: change.note,
      });
      if (endsWork(moved.status)) await stopWork(tx, issueId, actor);
      return { before: { status: issue.status }, after: { status: moved.status } };
    }
    case 'edit':
      return editIssue(tx, issue, change, actor, holds);
    case 'assign':
      return assignIssue(tx, issue, change.assigneeUserId, actor);
    case 'start_task': {
      if (!holds('improvement.engineer')) {
        throw new ImprovementCapabilityError('improvement.engineer');
      }
      const queued = await queueTask(tx, { issueId, kind: change.task, actor });
      return { before: {}, after: { task: change.task, taskId: queued.taskId } };
    }
    case 'note':
      await recordIssueEvent(tx, { issueId, kind: 'note', actor, note: change.note });
      return { before: {}, after: { note: 'added' } };
  }
}
