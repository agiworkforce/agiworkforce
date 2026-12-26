import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  IMPROVEMENT_CLOSED_STATUSES,
  improvementIssueRef,
  type FixResult,
  type ImprovementCheckState,
  type ImprovementFixState,
  type ImprovementIssueStatus,
  type ImprovementSurface,
  type RunnerWatchedFix,
} from '@agiworkforce/cloud-contracts/improvement';
import {
  assessChangeRisk,
  isTestPath,
  normalizeRepositoryPath,
  riskIsWithin,
  riskNow,
  type ImprovementRiskClass,
} from '@agiworkforce/cloud-contracts/improvement-risk';

import { readAgentPolicy } from '../agents/agent-service';
import {
  ENGINE_ACTOR,
  lockIssue,
  recordIssueEvent,
  transitionIssue,
  type IssueActor,
  type IssueRecord,
} from '../issue-service';
import { improvementEngineOn, readImprovementSettings } from '../settings';
import { safeText } from '../tasks/safe-text';

import { supersedeApprovals } from './approvals';
import { pausedAreasOf, readPausedAreas } from './areas';
import { ForbiddenChangeError, ForeignPullRequestError, PullRequestInUseError } from './errors';
import { decideMerge, type CommitApproval, type MergeDecision } from './merge-policy';
import { isOwnPullRequest } from './repository';
import { affectedSurfaces } from './surfaces';

const PATH_MAX = 400;
const SUMMARY_MAX = 6_000;
/** The most fixes one watch hands out, which is also the most a runner may report at once. */
const WATCHED_MAX = 50;

export function repositoryPaths(paths: readonly string[]): string[] {
  return [
    ...new Set(paths.flatMap((path) => normalizeRepositoryPath(safeText(path, PATH_MAX)) ?? [])),
  ];
}

/** Adds a waiting release for every app the problem was reported in and has none for this fix yet. */
export async function coverApps(
  tx: DatabaseAdapter,
  input: {
    fixId: string;
    surfaces: readonly ImprovementSurface[];
    changedFiles: readonly string[];
  },
): Promise<void> {
  await tx.execute(
    `insert into public.improvement_fix_releases (fix_id, surface)
     select $1::uuid, unnest($2::text[])
     on conflict (fix_id, surface) do nothing`,
    [input.fixId, affectedSurfaces(input.surfaces, input.changedFiles)],
  );
}

/**
 * Stores a pull request an agent opened, with the risk this server computes from its files,
 * and moves nothing. `late` is one whose task had ended or was stopped before it was handed
 * in: it takes the place in time of its own attempt, so it never hides a later one.
 */
export async function storeFix(
  tx: DatabaseAdapter,
  input: { issue: IssueRecord; taskId: string; result: FixResult; late?: boolean },
): Promise<{ fixId: string }> {
  const { issue, result, late = false } = input;
  if (!isOwnPullRequest(result.pullRequest)) throw new ForeignPullRequestError();
  const risk = assessChangeRisk({
    files: result.changedFiles,
    linesChanged: result.linesChanged,
    issueKind: issue.kind,
    surfaces: issue.surfaces,
  });
  if (risk.forbidden.length > 0) throw new ForbiddenChangeError(risk.forbidden);

  const changedFiles = repositoryPaths(result.changedFiles);
  // Only a test that is part of this change can prove it.
  const regressionTests = repositoryPaths(result.regressionTests).filter(
    (path) => isTestPath(path) && changedFiles.includes(path),
  );
  const [fix] = await tx.query<{ id: string }>(
    `insert into public.improvement_fixes
       (issue_id, task_id, branch, pull_request_number, pull_request_url, checks, base_sha, head_sha,
        risk_class, risk_reasons, reported_files, changed_files, regression_tests,
        tests_fail_without_fix, lines_changed, summary, created_at)
     values ($1::uuid, $2::uuid, $3, $4, $5, 'pending', $6, $7, $8, $9::text[], $10::text[],
             $10::text[], $11::text[], $12, $13, $14,
             coalesce(case when $15::boolean then (select t.finished_at from public.improvement_tasks t
                                           where t.id = $2::uuid) end, now()))
     on conflict (pull_request_number) do update
        set task_id = excluded.task_id, branch = excluded.branch,
            pull_request_url = excluded.pull_request_url, checks = excluded.checks,
            base_sha = excluded.base_sha, head_sha = excluded.head_sha,
            risk_class = excluded.risk_class, risk_reasons = excluded.risk_reasons,
            reported_files = excluded.reported_files, changed_files = excluded.changed_files,
            regression_tests = excluded.regression_tests,
            tests_fail_without_fix = excluded.tests_fail_without_fix,
            lines_changed = excluded.lines_changed, summary = excluded.summary,
            not_as_recorded = null, merge_requested_at = null, merge_stuck_at = null
      where improvement_fixes.issue_id = excluded.issue_id and improvement_fixes.state = 'open'
     returning id`,
    [
      issue.id,
      input.taskId,
      result.branch,
      result.pullRequest.number,
      result.pullRequest.url,
      result.baseSha,
      result.headSha,
      risk.riskClass,
      risk.reasons,
      changedFiles,
      regressionTests,
      result.testsFailWithoutFix && regressionTests.length > 0,
      result.linesChanged,
      safeText(result.summary, SUMMARY_MAX) || 'No summary was given.',
      late,
    ],
  );
  if (!fix) throw new PullRequestInUseError(result.pullRequest.number);

  await coverApps(tx, { fixId: fix.id, surfaces: issue.surfaces, changedFiles });
  await tx.execute(
    `update public.improvement_issues set risk_class = $2, risk_reasons = $3::text[]
      where id = $1::uuid`,
    [issue.id, risk.riskClass, risk.reasons],
  );
  await recordIssueEvent(tx, {
    issueId: issue.id,
    kind: 'fix_recorded',
    actor: await agentOf(tx, input.taskId),
    note: late ? 'The pull request was opened by a task that had been stopped or lost.' : null,
    detail: {
      fixId: fix.id,
      pullRequestNumber: result.pullRequest.number,
      headSha: result.headSha,
      riskClass: risk.riskClass,
    },
  });
  return { fixId: fix.id };
}

async function agentOf(tx: DatabaseAdapter, taskId: string): Promise<IssueActor> {
  const [task] = await tx.query<{ agent: string }>(
    'select agent from public.improvement_tasks where id = $1::uuid',
    [taskId],
  );
  return task ? { kind: 'agent', id: task.agent } : ENGINE_ACTOR;
}

/** Takes the pull request of a task that did its work: it is the change this problem now waits for. */
export async function recordFix(
  tx: DatabaseAdapter,
  input: { issueId: string; taskId: string; result: FixResult },
): Promise<{ fixId: string }> {
  const issue = await lockIssue(tx, input.issueId);
  const stored = await storeFix(tx, { issue, taskId: input.taskId, result: input.result });
  await supersedeApprovals(
    tx,
    { action: 'merge', issueId: issue.id, exceptHeadSha: input.result.headSha },
    'A newer change replaced this commit.',
    ENGINE_ACTOR,
  );
  await transitionIssue(tx, {
    issueId: issue.id,
    to: 'pull_request_open',
    actor: await agentOf(tx, input.taskId),
  });
  return stored;
}

export interface FixRecord {
  id: string;
  issueId: string;
  issueNumber: number;
  issueStatus: ImprovementIssueStatus;
  issueKind: string;
  components: string[];
  surfaces: ImprovementSurface[];
  branch: string;
  pullRequestNumber: number;
  state: ImprovementFixState;
  checks: ImprovementCheckState;
  headSha: string;
  mergeSha: string | null;
  /** What counts for a decision now, never the stored class alone. */
  riskClass: ImprovementRiskClass;
  riskReasons: string[];
  reportedFiles: string[];
  changedFiles: string[];
  linesChanged: number;
  notAsRecorded: string | null;
  provenTest: boolean;
  headAssessed: boolean;
  newestFix: boolean;
  mergeRequested: boolean;
  stuck: boolean;
  /** A runner was told to follow it, so what one says about its merge was asked for. */
  watched: boolean;
  observedAt: number | null;
  /** What a person said about this commit at the risk it has now. */
  approval: CommitApproval;
}

interface FixRow {
  id: string;
  issue_id: string;
  number: string | number;
  status: ImprovementIssueStatus;
  kind: string;
  components: string[];
  surfaces: ImprovementSurface[];
  branch: string;
  pull_request_number: number;
  state: ImprovementFixState;
  checks: ImprovementCheckState;
  head_sha: string;
  merge_sha: string | null;
  risk_class: ImprovementRiskClass;
  risk_reasons: string[];
  reported_files: string[];
  changed_files: string[];
  lines_changed: number;
  not_as_recorded: string | null;
  merged_outside: boolean;
  watched_at: Date | string | null;
  observed_at: Date | string | null;
  tests_fail_without_fix: boolean;
  head_assessed: boolean;
  newest: boolean;
  merge_requested_at: Date | string | null;
  merge_stuck_at: Date | string | null;
  approval: { state: Exclude<CommitApproval, 'none'>; risk: ImprovementRiskClass } | null;
}

/**
 * Whether a fix is still at the commit a finished task handed in. What was checked and
 * reviewed is that one only, so what a commit added later holds is unknown, and so is what a
 * task that was stopped left behind.
 */
export const HEAD_ASSESSED = `coalesce((select t.result->>'headSha' = f.head_sha
         from public.improvement_tasks t where t.id = f.task_id), false)`;

/**
 * The risk that counts when a stored fix is decided about: never lower than its problem's kind
 * asks for now, and the highest for content no task handed in or a merge nobody here saw coming.
 */
export function fixRisk(fix: {
  risk_class: ImprovementRiskClass;
  kind: string;
  head_assessed: boolean;
  merged_outside: boolean;
}): ImprovementRiskClass {
  return fix.head_assessed && !fix.merged_outside ? riskNow(fix.risk_class, fix.kind) : 'high';
}

const NEWEST_FIX = `not exists (select 1 from public.improvement_fixes n
                    where n.issue_id = f.issue_id and n.id <> f.id and n.created_at > f.created_at)`;

/** Everything the merge policy reads about a fix, in one query. */
const FIX_SELECT = `select f.id, f.issue_id, i.number, i.status, i.kind, i.components, i.surfaces,
       f.branch, f.pull_request_number, f.state, f.checks, f.head_sha, f.merge_sha, f.risk_class,
       f.risk_reasons, f.reported_files, f.changed_files, f.lines_changed, f.not_as_recorded,
       f.merged_outside, f.watched_at, f.observed_at, f.tests_fail_without_fix,
       f.merge_requested_at, f.merge_stuck_at,
       ${HEAD_ASSESSED} as head_assessed,
       ${NEWEST_FIX} as newest,
       (select jsonb_build_object('state', a.state, 'risk', a.risk_class)
          from public.improvement_approvals a
         where a.fix_id = f.id and a.action = 'merge' and a.head_sha = f.head_sha
           and a.state <> 'superseded'
         order by a.created_at desc, a.id limit 1) as approval
  from public.improvement_fixes f
  join public.improvement_issues i on i.id = f.issue_id`;

/**
 * A question put or answered at a lower risk than the change has now was put to the wrong
 * person, so it counts as never asked. A refusal stands whatever the risk.
 */
function approvalNow(row: FixRow, risk: ImprovementRiskClass): CommitApproval {
  if (!row.approval) return 'none';
  const { state, risk: askedAt } = row.approval;
  return state === 'rejected' || riskIsWithin(risk, askedAt) ? state : 'none';
}

function toFix(row: FixRow): FixRecord {
  const riskClass = fixRisk(row);
  return {
    id: row.id,
    issueId: row.issue_id,
    issueNumber: Number(row.number),
    issueStatus: row.status,
    issueKind: row.kind,
    components: row.components,
    surfaces: row.surfaces,
    branch: row.branch,
    pullRequestNumber: row.pull_request_number,
    state: row.state,
    checks: row.checks,
    headSha: row.head_sha,
    mergeSha: row.merge_sha,
    riskClass,
    riskReasons: row.risk_reasons,
    reportedFiles: row.reported_files,
    changedFiles: row.changed_files,
    linesChanged: row.lines_changed,
    notAsRecorded: row.not_as_recorded,
    provenTest: row.tests_fail_without_fix,
    headAssessed: row.head_assessed,
    newestFix: row.newest,
    mergeRequested: row.merge_requested_at !== null,
    stuck: row.merge_stuck_at !== null,
    watched: row.watched_at !== null,
    observedAt: row.observed_at ? new Date(row.observed_at).getTime() : null,
    approval: approvalNow(row, riskClass),
  };
}

export async function readFix(tx: DatabaseAdapter, fixId: string): Promise<FixRecord | null> {
  const [row] = await tx.query<FixRow>(`${FIX_SELECT} where f.id = $1::uuid`, [fixId]);
  return row ? toFix(row) : null;
}

export interface MergeContext {
  readonly autoMerge: 'none' | 'low' | 'medium';
  readonly pausedAreas: ReadonlySet<string>;
}

/** The statuses in which a problem waits for the merge of its open pull request. */
export const WAITS_FOR_MERGE: readonly ImprovementIssueStatus[] = [
  'pull_request_open',
  'awaiting_approval',
];

export function mergeDecisionFor(fix: FixRecord, context: MergeContext): MergeDecision {
  return decideMerge({
    state: fix.state,
    checks: fix.checks,
    riskClass: fix.riskClass,
    changedFiles: fix.changedFiles,
    provenTest: fix.provenTest,
    notAsRecorded: fix.notAsRecorded,
    headAssessed: fix.headAssessed,
    problemWaits: WAITS_FOR_MERGE.includes(fix.issueStatus),
    newestFix: fix.newestFix,
    stuck: fix.stuck,
    approval: fix.approval,
    pausedAreas: pausedAreasOf(fix, context.pausedAreas),
    autoMerge: context.autoMerge,
  });
}

const AFTER_MERGE: readonly ImprovementIssueStatus[] = [
  'merged',
  'awaiting_deployment',
  'deployed',
  'monitoring',
];

/**
 * The fixes a runner should look up: every open pull request; the newest closed one while its
 * problem is open, because somebody may open it again or merge it after all; and every merged
 * one until its watch is over, so a release that is taken back is seen too. The ones looked at
 * longest ago come first. `merge` is set only where the policy allows that exact commit now,
 * once for each commit, and never while the engine or the release watcher is off.
 */
export async function listWatchedFixes(db: DatabaseAdapter): Promise<RunnerWatchedFix[]> {
  if (!(await improvementEngineOn(db))) return [];
  const mayMerge = (await readAgentPolicy(db, 'release_watcher')).enabled;
  const context: MergeContext = {
    autoMerge: (await readImprovementSettings(db)).autoMerge,
    pausedAreas: await readPausedAreas(db),
  };
  const rows = await db.query<FixRow & { release_surfaces: ImprovementSurface[] }>(
    `select fix.*, array(select r.surface from public.improvement_fix_releases r
                          where r.fix_id = fix.id order by r.surface) as release_surfaces
       from (${FIX_SELECT}
              where f.state = 'open'
                 or (f.state = 'merged' and (
                       i.status = any($1::text[])
                       or exists (select 1 from public.improvement_fix_releases w
                                   where w.fix_id = f.id and w.state <> 'released')))
                 or (f.state = 'closed' and i.status <> all($2::text[]) and ${NEWEST_FIX})
              order by f.observed_at nulls first, f.created_at limit ${WATCHED_MAX}) fix`,
    [[...AFTER_MERGE], [...AFTER_MERGE, ...IMPROVEMENT_CLOSED_STATUSES]],
  );
  await db.execute(
    `update public.improvement_fixes set watched_at = now()
      where id = any($1::uuid[]) and watched_at is null`,
    [rows.map((row) => row.id)],
  );
  return rows.map((row) => {
    const fix = toFix(row);
    const merges = mayMerge && !fix.mergeRequested && mergeDecisionFor(fix, context).allowed;
    return {
      fixId: fix.id,
      issueRef: improvementIssueRef(fix.issueNumber),
      pullRequestNumber: fix.pullRequestNumber,
      branch: fix.branch,
      headSha: fix.headSha,
      mergeSha: fix.mergeSha,
      surfaces: row.release_surfaces,
      merge: merges ? { headSha: fix.headSha, files: fix.changedFiles } : null,
      mergeRequested: fix.mergeRequested,
    };
  });
}
