import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  isClosedIssueStatus,
  type ImprovementIssueStatus,
} from '@agiworkforce/cloud-contracts/improvement';

import { lockIssue, transitionIssue, type IssueActor, type IssueRecord } from '../issue-service';

/**
 * The next step towards `merged` from where a problem may be when its fix merges. A person
 * can merge a pull request by hand at any time, so the problem may still be waiting for an
 * approval nobody gave, or be back with engineering after one was refused.
 */
const TOWARDS_MERGED: Partial<Record<ImprovementIssueStatus, ImprovementIssueStatus>> = {
  new: 'ready_for_engineering',
  awaiting_investigation: 'ready_for_engineering',
  investigating: 'ready_for_engineering',
  confirmed: 'ready_for_engineering',
  awaiting_reproduction: 'ready_for_engineering',
  reopened: 'ready_for_engineering',
  awaiting_verification: 'ready_for_engineering',
  ready_for_engineering: 'awaiting_approval',
  in_progress: 'awaiting_approval',
  awaiting_approval: 'merged',
  pull_request_open: 'merged',
};

/** Takes a problem to `merged`. A closed one stays closed: a merge does not reopen it. */
export async function moveToMerged(
  tx: DatabaseAdapter,
  issueId: string,
  actor: IssueActor,
  note: string,
): Promise<IssueRecord> {
  let issue = await lockIssue(tx, issueId);
  while (!isClosedIssueStatus(issue.status)) {
    const next = TOWARDS_MERGED[issue.status];
    if (!next) return issue;
    issue = await transitionIssue(tx, { issueId, to: next, actor, note });
  }
  return issue;
}

/** The fix whose releases speak for a problem: the last one merged, whatever was opened after it. */
export async function latestMergedFix(
  tx: DatabaseAdapter,
  issueId: string,
): Promise<string | null> {
  const [row] = await tx.query<{ id: string }>(
    `select id from public.improvement_fixes
      where issue_id = $1::uuid and state = 'merged'
      order by merged_at desc, id limit 1`,
    [issueId],
  );
  return row?.id ?? null;
}

async function everyAppServes(tx: DatabaseAdapter, issueId: string): Promise<boolean> {
  const [row] = await tx.query<{ live: boolean | null }>(
    `select bool_and(state = 'released') as live
       from public.improvement_fix_releases where fix_id = $1::uuid`,
    [await latestMergedFix(tx, issueId)],
  );
  return row?.live === true;
}

/** From `merged` on: waiting while an app lacks the fix, watched once every app serves it. */
export async function followRelease(
  tx: DatabaseAdapter,
  input: { issue: IssueRecord; actor: IssueActor; monitorHours: number },
): Promise<void> {
  const { issue, actor } = input;
  if (issue.status !== 'merged' && issue.status !== 'awaiting_deployment') return;
  if (!(await everyAppServes(tx, issue.id))) {
    if (issue.status === 'merged') {
      await transitionIssue(tx, { issueId: issue.id, to: 'awaiting_deployment', actor });
    }
    return;
  }
  await transitionIssue(tx, { issueId: issue.id, to: 'deployed', actor });
  await transitionIssue(tx, {
    issueId: issue.id,
    to: 'monitoring',
    actor,
    monitorUntil: new Date(Date.now() + input.monitorHours * 3_600_000),
    note: `Watched for ${input.monitorHours} hours.`,
  });
}
