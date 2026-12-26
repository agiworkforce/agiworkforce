import 'server-only';

import { isHighRiskKind } from '@agiworkforce/cloud-contracts/improvement-risk';
import type { ImprovementIssueChange } from '@agiworkforce/cloud-contracts/improvement';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { roleHasCapability } from '@/features/admin/lib/staff-capabilities';
import { ImprovementCapabilityError, type HoldsCapability } from '@/lib/improvement/capability';
import { assertMayLeaveHighRisk, endApprovalsAtLowerRisk } from '@/lib/improvement/high-risk-kind';
import {
  StaleIssueVersionError,
  lockIssue,
  lockTwoIssues,
  mergeIssueInto,
  recordIssueEvent,
  settleAnsweredQuestions,
  transitionIssue,
  type IssueActor,
  type IssueRecord,
} from '@/lib/improvement/issue-service';
import { supersedeApprovals } from '@/lib/improvement/delivery/approvals';
import { pausedAreasOf, readPausedAreas } from '@/lib/improvement/delivery/areas';
import { coverReportedApps } from '@/lib/improvement/delivery/issue-path';
import { cancelTask, queueTask } from '@/lib/improvement/tasks';
import { resolveStaffContext } from '@/lib/server/staff-access';

import { endsWork, mayStaffSetStatus } from './contract';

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
  holds: HoldsCapability,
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

  if (change.kind) assertMayLeaveHighRisk({ from: [issue.kind], to: change.kind }, holds);
  if (change.components) await assertKeepsPausedParts(tx, issue, change.components, holds);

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
  if (change.kind && isHighRiskKind(change.kind) && !isHighRiskKind(issue.kind)) {
    await endApprovalsAtLowerRisk(tx, issue.id, actor);
    await settleAnsweredQuestions(tx, issue.id);
  }
  return { before, after };
}

/** Agents are stopped by part, so taking a stopped part off a problem lets them back to it. */
async function assertKeepsPausedParts(
  tx: DatabaseAdapter,
  issue: IssueRecord,
  components: readonly string[],
  holds: HoldsCapability,
): Promise<void> {
  if (holds('improvement.configure')) return;
  const taken = issue.components.filter((part) => !components.includes(part));
  if (taken.length === 0) return;
  const paused = pausedAreasOf({ components: taken, surfaces: [] }, await readPausedAreas(tx));
  if (paused.length > 0) throw new ImprovementCapabilityError('improvement.configure', paused);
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

async function mergeIssue(
  tx: DatabaseAdapter,
  input: { issueId: string; targetIssueId: string; expectedVersion: number; actor: IssueActor },
  holds: HoldsCapability,
): Promise<IssueChangeOutcome> {
  const [issue, target] = await lockTwoIssues(tx, input.issueId, input.targetIssueId);
  assertMayLeaveHighRisk({ from: [issue.kind], to: target.kind }, holds);
  await mergeIssueInto(tx, input);
  await coverReportedApps(tx, input.targetIssueId);
  await stopWork(tx, input.issueId, input.actor);
  return {
    before: { status: issue.status },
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
    holds: HoldsCapability;
  },
): Promise<IssueChangeOutcome> {
  const { issueId, change, holds } = input;
  const actor: IssueActor = { kind: 'staff', id: input.actorUserId };
  if (change.action === 'merge_into') {
    return mergeIssue(
      tx,
      {
        issueId,
        targetIssueId: change.targetIssueId,
        expectedVersion: change.expectedVersion,
        actor,
      },
      holds,
    );
  }
  const issue = await lockAtVersion(tx, issueId, change.expectedVersion);

  switch (change.action) {
    case 'set_status': {
      if (!mayStaffSetStatus(change.status)) throw new StatusNotSetByHandError();
      if (endsWork(change.status)) assertMayLeaveHighRisk({ from: [issue.kind], to: null }, holds);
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
    case 'let_agents_work': {
      if (!issue.agentsWaitForPerson) return { before: {}, after: {} };
      await tx.execute(
        `update public.improvement_issues
            set agents_wait_for_person = false, version = version + 1 where id = $1::uuid`,
        [issueId],
      );
      await recordIssueEvent(tx, { issueId, kind: 'agents_allowed', actor });
      return { before: { agentsWaitForPerson: true }, after: { agentsWaitForPerson: false } };
    }
  }
}
