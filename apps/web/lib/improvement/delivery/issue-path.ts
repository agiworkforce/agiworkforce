import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  isClosedIssueStatus,
  type ImprovementIssueStatus,
  type ImprovementSurface,
} from '@agiworkforce/cloud-contracts/improvement';

import {
  lockIssue,
  recordIssueEvent,
  transitionIssue,
  type IssueActor,
  type IssueRecord,
} from '../issue-service';

import { coverApps } from './fixes';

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

/**
 * Has the merged fix of a problem followed in every app that reported it. Called when a person
 * brings a report or a whole problem of another app here. A fix that did not hold says nothing
 * about an app it was not made for, so a problem that is open again is left to its next fix.
 */
export async function coverReportedApps(tx: DatabaseAdapter, issueId: string): Promise<void> {
  const fixId = await latestMergedFix(tx, issueId);
  if (!fixId) return;
  const [row] = await tx.query<{ surfaces: ImprovementSurface[]; changed_files: string[] }>(
    `select i.surfaces, f.changed_files from public.improvement_fixes f
       join public.improvement_issues i on i.id = f.issue_id
      where f.id = $1::uuid
        and i.status in ('merged', 'awaiting_deployment', 'deployed', 'monitoring', 'resolved')`,
    [fixId],
  );
  if (row) await coverApps(tx, { fixId, surfaces: row.surfaces, changedFiles: row.changed_files });
}

async function everyAppServes(tx: DatabaseAdapter, issueId: string): Promise<boolean> {
  const [row] = await tx.query<{ live: boolean | null }>(
    `select bool_and(state = 'released') as live
       from public.improvement_fix_releases where fix_id = $1::uuid`,
    [await latestMergedFix(tx, issueId)],
  );
  return row?.live === true;
}

/**
 * From `merged` on: waiting while an app lacks the fix, watched once every app serves it. When
 * another fix or another app goes live during the watch, the whole watch starts again, because
 * nobody had the time to find a fault in what they did not have.
 */
export async function followRelease(
  tx: DatabaseAdapter,
  input: { issue: IssueRecord; actor: IssueActor; monitorHours: number },
): Promise<void> {
  const { issue, actor } = input;
  const monitorUntil = new Date(Date.now() + input.monitorHours * 3_600_000);
  if (issue.status === 'monitoring') {
    if (await everyAppServes(tx, issue.id)) await restartWatch(tx, { issue, actor, monitorUntil });
    return;
  }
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
    monitorUntil,
    note: `Watched for ${input.monitorHours} hours.`,
  });
}

async function restartWatch(
  tx: DatabaseAdapter,
  input: { issue: IssueRecord; actor: IssueActor; monitorUntil: Date },
): Promise<void> {
  const until = input.monitorUntil.toISOString();
  await tx.execute(
    `update public.improvement_issues set monitor_until = greatest(monitor_until, $2::timestamptz)
      where id = $1::uuid`,
    [input.issue.id, until],
  );
  await recordIssueEvent(tx, {
    issueId: input.issue.id,
    kind: 'watch_restarted',
    actor: input.actor,
    note: 'A release was seen during the watch, so the watch starts again.',
    detail: { until },
  });
}
