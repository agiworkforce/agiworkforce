import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type {
  ImprovementApprovalAction,
  ImprovementApprovalState,
} from '@agiworkforce/cloud-contracts/improvement';
import { riskNow, type ImprovementRiskClass } from '@agiworkforce/cloud-contracts/improvement-risk';

import {
  lockIssue,
  recordIssueEvent,
  transitionIssue,
  type IssueActor,
  type IssueRecord,
} from '../issue-service';
import { safeText, safeTextOrNull } from '../tasks/safe-text';
import { ROUND_START, returnIssue, settleTask } from '../tasks/store';

import {
  ApprovalAlreadyDecidedError,
  ApprovalCommitChangedError,
  ApprovalNeedsCeoError,
  ApprovalNeedsPersonError,
  ApprovalNotFoundError,
} from './errors';

/**
 * What only a person may allow. An approval names one exact commit (or the start of work
 * on one problem) and allows nothing else: when the commit changes, the approval is
 * superseded, whether it was given or still waiting.
 */

const REASONS_MAX = 20;
const REASON_CHARS = 200;
const NOTE_MAX = 1_000;

export interface ApprovalRequest {
  readonly action: ImprovementApprovalAction;
  readonly issueId: string;
  readonly fixId?: string;
  readonly deploymentId?: string;
  readonly headSha: string | null;
  readonly riskClass: ImprovementRiskClass;
  readonly reasons: readonly string[];
}

/** Asks once: while the same question is waiting, asking again changes nothing. */
export async function requestApproval(
  tx: DatabaseAdapter,
  request: ApprovalRequest,
  actor: IssueActor,
): Promise<{ created: boolean }> {
  const reasons = [...new Set(request.reasons.map((reason) => safeText(reason, REASON_CHARS)))]
    .filter((reason) => reason !== '')
    .slice(0, REASONS_MAX);
  const rows = await tx.query(
    `insert into public.improvement_approvals
       (action, issue_id, fix_id, deployment_id, risk_class, reasons, head_sha)
     values ($1, $2::uuid, $3::uuid, $4::uuid, $5, $6::text[], $7)
     on conflict (action, (coalesce(deployment_id, fix_id, issue_id))) where state = 'pending'
     do nothing
     returning id`,
    [
      request.action,
      request.issueId,
      request.fixId ?? null,
      request.deploymentId ?? null,
      request.riskClass,
      reasons,
      request.headSha,
    ],
  );
  if (rows.length === 0) return { created: false };
  await recordIssueEvent(tx, {
    issueId: request.issueId,
    kind: 'approval_requested',
    actor,
    detail: { action: request.action, headSha: request.headSha, riskClass: request.riskClass },
  });
  return { created: true };
}

/** Ends approvals that no longer speak about the present: decided or not, they allow nothing more. */
export async function supersedeApprovals(
  tx: DatabaseAdapter,
  match: {
    action: ImprovementApprovalAction;
    issueId?: string;
    fixId?: string;
    deploymentId?: string;
    /** Keep the ones for this commit. */
    exceptHeadSha?: string;
  },
  reason: string,
  actor: IssueActor,
): Promise<number> {
  const rows = await tx.query<{
    issue_id: string | null;
    head_sha: string | null;
    was_decided_by: string | null;
  }>(
    `with ended as (
       select id, decided_by from public.improvement_approvals
        where action = $1 and state in ('pending', 'approved')
          and ($2::uuid is null or issue_id = $2::uuid)
          and ($3::uuid is null or fix_id = $3::uuid)
          and ($4::uuid is null or deployment_id = $4::uuid)
          and ($5::text is null or head_sha is distinct from $5::text)
        for update
     )
     update public.improvement_approvals a
        set state = 'superseded', decided_by = null, decided_at = null,
            note = left(concat_ws(' ', $6::text, a.note), ${NOTE_MAX})
       from ended where ended.id = a.id
     returning a.issue_id, a.head_sha, ended.decided_by as was_decided_by`,
    [
      match.action,
      match.issueId ?? null,
      match.fixId ?? null,
      match.deploymentId ?? null,
      match.exceptHeadSha ?? null,
      reason,
    ],
  );
  for (const row of rows) {
    if (!row.issue_id) continue;
    await recordIssueEvent(tx, {
      issueId: row.issue_id,
      kind: 'approval_superseded',
      actor,
      note: reason,
      detail: { action: match.action, headSha: row.head_sha, approvedBy: row.was_decided_by },
    });
  }
  return rows.length;
}

/** What a person has said about starting a fix in the present round of work on a problem. */
export async function startFixDecision(
  tx: DatabaseAdapter,
  issueId: string,
): Promise<'none' | 'pending' | 'approved' | 'rejected'> {
  const [row] = await tx.query<{ state: 'pending' | 'approved' | 'rejected' }>(
    `select a.state from public.improvement_approvals a
      where a.issue_id = $1::uuid and a.action = 'start_fix' and a.state <> 'superseded'
        and a.created_at >= ${ROUND_START('a.issue_id')}
      order by a.created_at desc, a.id limit 1`,
    [issueId],
  );
  return row?.state ?? 'none';
}

interface ApprovalRow {
  id: string;
  action: ImprovementApprovalAction;
  issue_id: string | null;
  fix_id: string | null;
  deployment_id: string | null;
  state: ImprovementApprovalState;
  risk_class: ImprovementRiskClass;
  head_sha: string | null;
}

export interface ApprovalDecisionInput {
  readonly approvalId: string;
  readonly decision: 'approved' | 'rejected';
  /** The commit the person was shown. */
  readonly headSha: string | null;
  readonly note?: string;
  readonly actor: IssueActor;
  /** Whether this person may decide a high-risk change or a deployment. Left out, they may not. */
  readonly mayApproveHigh?: boolean;
}

async function lockApproval(
  tx: DatabaseAdapter,
  approvalId: string,
): Promise<{ approval: ApprovalRow; issue: IssueRecord | null }> {
  const [found] = await tx.query<{ issue_id: string | null }>(
    'select issue_id from public.improvement_approvals where id = $1::uuid',
    [approvalId],
  );
  if (!found) throw new ApprovalNotFoundError(approvalId);
  const issue = found.issue_id ? await lockIssue(tx, found.issue_id) : null;
  const [row] = await tx.query<ApprovalRow>(
    `select id, action, issue_id, fix_id, deployment_id, state, risk_class, head_sha
       from public.improvement_approvals where id = $1::uuid for update`,
    [approvalId],
  );
  if (!row) throw new ApprovalNotFoundError(approvalId);
  return { approval: row, issue };
}

/** The commit the approval's subject is at now, or null when the subject is no longer waiting. */
async function currentCommit(tx: DatabaseAdapter, approval: ApprovalRow): Promise<string | null> {
  if (approval.action === 'merge') {
    const [fix] = await tx.query<{ head_sha: string }>(
      `select f.head_sha from public.improvement_fixes f
         join public.improvement_issues i on i.id = f.issue_id
        where f.id = $1::uuid and f.state = 'open'
          and i.status in ('pull_request_open', 'awaiting_approval')`,
      [approval.fix_id],
    );
    return fix?.head_sha ?? null;
  }
  const [deployment] = await tx.query<{ commit_sha: string }>(
    `select commit_sha from public.improvement_deployments
      where id = $1::uuid and state = 'awaiting_approval' for update`,
    [approval.deployment_id],
  );
  return deployment?.commit_sha ?? null;
}

export async function decideApproval(
  tx: DatabaseAdapter,
  input: ApprovalDecisionInput,
): Promise<void> {
  const { actor } = input;
  if (actor.kind !== 'staff') throw new ApprovalNeedsPersonError();
  const { approval, issue } = await lockApproval(tx, input.approvalId);
  if (approval.state !== 'pending') throw new ApprovalAlreadyDecidedError(approval.state);
  // The problem may have turned out to be about security or money since the question was put.
  const riskClass = issue ? riskNow(approval.risk_class, issue.kind) : approval.risk_class;
  const forCeo = riskClass === 'high' || approval.action === 'deploy';
  if (forCeo && input.mayApproveHigh !== true) throw new ApprovalNeedsCeoError();

  if (approval.action !== 'start_fix') {
    const current = await currentCommit(tx, approval);
    if (current !== approval.head_sha || input.headSha !== approval.head_sha) {
      throw new ApprovalCommitChangedError(current);
    }
  }

  const note = safeTextOrNull(input.note, NOTE_MAX);
  await tx.execute(
    `update public.improvement_approvals
        set state = $2, decided_by = $3, decided_at = now(), note = $4, risk_class = $5
      where id = $1::uuid`,
    [approval.id, input.decision, actor.id, note, riskClass],
  );
  if (approval.issue_id) {
    await recordIssueEvent(tx, {
      issueId: approval.issue_id,
      kind: input.decision === 'approved' ? 'approval_given' : 'approval_refused',
      actor,
      note,
      detail: { action: approval.action, headSha: approval.head_sha },
    });
  }

  if (approval.action === 'deploy') {
    await tx.execute(
      `update public.improvement_deployments
          set state = $2, finished_at = case when $2 = 'cancelled' then now() end
        where id = $1::uuid`,
      [approval.deployment_id, input.decision === 'approved' ? 'approved' : 'cancelled'],
    );
    return;
  }
  if (approval.action === 'merge') await afterMergeDecision(tx, approval, input);
  else await afterStartDecision(tx, approval, input);
}

/**
 * Approved, the pull request waits for its checks and the merge, which may be asked for again
 * after the merge queue gave it back. Refused, a person decides what is next.
 */
async function afterMergeDecision(
  tx: DatabaseAdapter,
  approval: ApprovalRow,
  input: ApprovalDecisionInput,
): Promise<void> {
  if (input.decision === 'approved') {
    await tx.execute(
      `update public.improvement_fixes set merge_requested_at = null, merge_stuck_at = null
        where id = $1::uuid`,
      [approval.fix_id],
    );
  }
  const issue = await lockIssue(tx, approval.issue_id!);
  if (issue.status !== 'awaiting_approval') return;
  await transitionIssue(tx, {
    issueId: issue.id,
    to: input.decision === 'approved' ? 'pull_request_open' : 'ready_for_engineering',
    actor: input.actor,
  });
}

/** A refused start also ends the task that waited for it, so no runner can pick it up. */
async function afterStartDecision(
  tx: DatabaseAdapter,
  approval: ApprovalRow,
  input: ApprovalDecisionInput,
): Promise<void> {
  const issue = await lockIssue(tx, approval.issue_id!);
  if (input.decision === 'approved') {
    if (issue.status === 'awaiting_approval') {
      await transitionIssue(tx, {
        issueId: issue.id,
        to: 'ready_for_engineering',
        actor: input.actor,
      });
    }
    return;
  }
  const waiting = await tx.query<{ id: string }>(
    `select id from public.improvement_tasks
      where issue_id = $1::uuid and kind = 'fix' and state = 'queued' for update`,
    [issue.id],
  );
  for (const task of waiting) {
    await settleTask(tx, task.id, {
      state: 'cancelled',
      reason: 'The start of this fix was refused.',
      stoppedBy: input.actor.kind === 'staff' ? input.actor.id : null,
    });
  }
  await returnIssue(tx, {
    issue,
    kind: 'fix',
    actor: input.actor,
    note: 'The start of the fix was refused.',
  });
}
