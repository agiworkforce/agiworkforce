import 'server-only';

import {
  improvementIssueRef,
  type ImprovementApprovalAction,
  type ImprovementApprovalState,
  type ImprovementApprovalView,
  type ImprovementDeploymentState,
  type ImprovementDeploymentView,
  type ImprovementRiskClassName,
} from '@agiworkforce/cloud-contracts/improvement';
import { riskNow } from '@agiworkforce/cloud-contracts/improvement-risk';

import type { Capability } from '@/features/admin/lib/staff-capabilities';
import { resolveActorLabels } from '@/lib/server/audit-last-change';

import type { ApprovalListPage } from './contract';
import { readFixes } from './fixes';
import { iso, isoOrNull, type ConsoleViewer, type Db } from './shared';

const PENDING_SHOWN = 100;
const DECIDED_SHOWN = 20;
const DEPLOYMENTS_SHOWN = 10;

interface ApprovalRow {
  id: string;
  action: ImprovementApprovalAction;
  state: ImprovementApprovalState;
  risk_class: ImprovementRiskClassName;
  reasons: string[];
  head_sha: string | null;
  note: string | null;
  decided_by: string | null;
  decided_at: Date | string | null;
  created_at: Date | string;
  fix_id: string | null;
  issue_id: string | null;
  issue_number: string | number | null;
  issue_title: string | null;
  issue_kind: string | null;
}

/** The class stored with the question, and never less than what its problem is now. */
const riskOf = (row: Pick<ApprovalRow, 'risk_class' | 'issue_kind'>) =>
  row.issue_kind === null ? row.risk_class : riskNow(row.risk_class, row.issue_kind);

/**
 * An approval to deploy names a commit and no problem. The fix that commit merged is what
 * the person is asked to put live, so its problem, files and pull request stand in for it.
 */
const APPROVAL_FROM = `
  from public.improvement_approvals a
  left join lateral (
    select m.id, m.issue_id from public.improvement_fixes m
     where a.action = 'deploy' and m.merge_sha = a.head_sha
     order by m.merged_at desc limit 1
  ) live on true
  left join public.improvement_issues ai on ai.id = coalesce(a.issue_id, live.issue_id)`;

const APPROVAL_COLUMNS = `a.id, a.action, a.state, a.risk_class, a.reasons, a.head_sha, a.note,
  a.decided_by, a.decided_at, a.created_at, coalesce(a.fix_id, live.id) as fix_id,
  ai.id as issue_id, ai.number as issue_number, ai.title as issue_title, ai.kind as issue_kind`;

async function toApprovalViews(
  db: Db,
  rows: readonly ApprovalRow[],
  viewer: ConsoleViewer,
): Promise<ImprovementApprovalView[]> {
  const fixIds = [...new Set(rows.flatMap((row) => (row.fix_id ? [row.fix_id] : [])))];
  const [fixes, names] = await Promise.all([
    readFixes(db, { fixIds }),
    resolveActorLabels(
      rows.map((row) => row.decided_by),
      db,
      viewer,
    ),
  ]);
  const fixById = new Map(fixes.map((fix) => [fix.id, fix]));
  return rows.map((row) => ({
    id: row.id,
    issueId: row.issue_id ?? '',
    issueRef: row.issue_number === null ? '' : improvementIssueRef(Number(row.issue_number)),
    issueTitle: row.issue_title ?? '',
    action: row.action,
    state: row.state,
    riskClass: riskOf(row),
    reasons: row.reasons,
    headSha: row.head_sha,
    fix: row.fix_id ? (fixById.get(row.fix_id) ?? null) : null,
    requestedAt: iso(row.created_at),
    decidedBy: row.decided_by ? (names.get(row.decided_by) ?? 'Staff') : null,
    decidedAt: isoOrNull(row.decided_at),
    note: row.note,
  }));
}

export async function readIssueApprovals(
  db: Db,
  issueId: string,
  viewer: ConsoleViewer,
): Promise<ImprovementApprovalView[]> {
  const rows = await db.query<ApprovalRow>(
    `select ${APPROVAL_COLUMNS} ${APPROVAL_FROM}
      where coalesce(a.issue_id, live.issue_id) = $1::uuid
      order by a.created_at desc, a.id desc
      limit 50`,
    [issueId],
  );
  return toApprovalViews(db, rows, viewer);
}

interface DeploymentRow {
  id: string;
  commit_sha: string;
  previous_sha: string | null;
  state: ImprovementDeploymentState;
  evidence: string | null;
  created_at: Date | string;
  finished_at: Date | string | null;
  issue_numbers: Array<string | number>;
}

/**
 * The problems a deployment puts live: the fix at its commit, and every fix merged before
 * it that the web app did not serve yet when the deployment was made.
 */
export async function readDeployments(db: Db): Promise<ImprovementDeploymentView[]> {
  const rows = await db.query<DeploymentRow>(
    `select d.id, d.commit_sha, d.previous_sha, d.state, d.evidence, d.created_at, d.finished_at,
            coalesce((
              select array_agg(distinct di.number order by di.number)
                from public.improvement_fixes top
                join public.improvement_fixes x
                  on x.state = 'merged' and x.merged_at <= top.merged_at
                join public.improvement_issues di on di.id = x.issue_id
                left join public.improvement_fix_releases w on w.fix_id = x.id and w.surface = 'web'
               where top.merge_sha = d.commit_sha
                 and (x.id = top.id
                      or (w.fix_id is not null
                          and (w.released_at is null or w.released_at >= d.created_at)))
            ), '{}') as issue_numbers
       from public.improvement_deployments d
      order by d.created_at desc, d.id desc
      limit ${DEPLOYMENTS_SHOWN}`,
  );
  return rows.map((row) => ({
    id: row.id,
    commitSha: row.commit_sha,
    previousSha: row.previous_sha,
    state: row.state,
    issueRefs: row.issue_numbers.map((number) => improvementIssueRef(Number(number))),
    evidence: row.evidence,
    createdAt: iso(row.created_at),
    finishedAt: isoOrNull(row.finished_at),
  }));
}

export async function listApprovals(db: Db, viewer: ConsoleViewer): Promise<ApprovalListPage> {
  const [pending, decided, deployments] = await Promise.all([
    db.query<ApprovalRow>(
      `select ${APPROVAL_COLUMNS} ${APPROVAL_FROM}
        where a.state = 'pending'
        order by a.created_at, a.id
        limit ${PENDING_SHOWN}`,
    ),
    db.query<ApprovalRow>(
      `select ${APPROVAL_COLUMNS} ${APPROVAL_FROM}
        where a.state in ('approved', 'rejected')
        order by a.decided_at desc, a.id desc
        limit ${DECIDED_SHOWN}`,
    ),
    readDeployments(db),
  ]);
  const views = await toApprovalViews(db, [...pending, ...decided], viewer);
  return {
    pending: views.slice(0, pending.length),
    decided: views.slice(pending.length),
    deployments,
  };
}

/** What a decision needs: a high-risk change and anything that goes live are the CEO's. */
export function approvalCapability(approval: {
  action: ImprovementApprovalAction;
  riskClass: ImprovementRiskClassName;
}): Capability {
  return approval.action === 'deploy' || approval.riskClass === 'high'
    ? 'improvement.approve_high'
    : 'improvement.approve';
}

export interface ApprovalForDecision {
  action: ImprovementApprovalAction;
  riskClass: ImprovementRiskClassName;
  state: ImprovementApprovalState;
  headSha: string | null;
}

/**
 * Read before the person is asked to prove who they are, so somebody who may not decide it is
 * told so first. The decision itself checks again on the locked row.
 */
export async function readApprovalForDecision(
  db: Db,
  approvalId: string,
): Promise<ApprovalForDecision | null> {
  const [row] = await db.query<
    Pick<ApprovalRow, 'action' | 'risk_class' | 'state' | 'head_sha' | 'issue_kind'>
  >(
    `select a.action, a.risk_class, a.state, a.head_sha, i.kind as issue_kind
       from public.improvement_approvals a
       left join public.improvement_issues i on i.id = a.issue_id
      where a.id = $1::uuid`,
    [approvalId],
  );
  return row
    ? {
        action: row.action,
        riskClass: riskOf(row),
        state: row.state,
        headSha: row.head_sha,
      }
    : null;
}
