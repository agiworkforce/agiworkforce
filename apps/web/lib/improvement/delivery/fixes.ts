import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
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
  type ImprovementRiskClass,
} from '@agiworkforce/cloud-contracts/improvement-risk';

import { readAgentPolicy } from '../agents/agent-service';
import {
  ENGINE_ACTOR,
  lockIssue,
  recordIssueEvent,
  transitionIssue,
  type IssueActor,
} from '../issue-service';
import { improvementEngineOn, readImprovementSettings } from '../settings';
import { safeText } from '../tasks/safe-text';

import { supersedeApprovals } from './approvals';
import { pausedAreasOf, readPausedAreas } from './areas';
import { ForbiddenChangeError, PullRequestInUseError } from './errors';
import { decideMerge, type CommitApproval, type MergeDecision } from './merge-policy';
import { affectedSurfaces } from './surfaces';

const PATH_MAX = 400;
const SUMMARY_MAX = 6_000;
/** The most fixes one watch hands out, which is also the most a runner may report at once. */
const WATCHED_MAX = 50;

function repositoryPaths(paths: readonly string[]): string[] {
  return [
    ...new Set(paths.flatMap((path) => normalizeRepositoryPath(safeText(path, PATH_MAX)) ?? [])),
  ];
}

/**
 * Stores a pull request an agent opened, with the risk this server computes from its
 * files, and one waiting release for every app the fix must reach. A pull request that is
 * already on record for the same problem is brought up to date instead.
 */
export async function recordFix(
  tx: DatabaseAdapter,
  input: { issueId: string; taskId: string; result: FixResult },
): Promise<{ fixId: string }> {
  const { result } = input;
  const issue = await lockIssue(tx, input.issueId);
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
        risk_class, risk_reasons, changed_files, regression_tests, tests_fail_without_fix,
        lines_changed, summary)
     values ($1::uuid, $2::uuid, $3, $4, $5, 'pending', $6, $7, $8, $9::text[], $10::text[],
             $11::text[], $12, $13, $14)
     on conflict (pull_request_number) do update
        set task_id = excluded.task_id, branch = excluded.branch,
            pull_request_url = excluded.pull_request_url, checks = excluded.checks,
            base_sha = excluded.base_sha, head_sha = excluded.head_sha,
            risk_class = excluded.risk_class, risk_reasons = excluded.risk_reasons,
            changed_files = excluded.changed_files, regression_tests = excluded.regression_tests,
            tests_fail_without_fix = excluded.tests_fail_without_fix,
            lines_changed = excluded.lines_changed, summary = excluded.summary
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
    ],
  );
  if (!fix) throw new PullRequestInUseError(result.pullRequest.number);

  await tx.execute(
    `insert into public.improvement_fix_releases (fix_id, surface)
     select $1::uuid, unnest($2::text[])
     on conflict (fix_id, surface) do nothing`,
    [fix.id, affectedSurfaces(issue.surfaces, changedFiles)],
  );
  await tx.execute(
    `update public.improvement_issues set risk_class = $2, risk_reasons = $3::text[]
      where id = $1::uuid`,
    [issue.id, risk.riskClass, risk.reasons],
  );
  await supersedeApprovals(
    tx,
    { action: 'merge', issueId: issue.id, exceptHeadSha: result.headSha },
    'A newer change replaced this commit.',
    ENGINE_ACTOR,
  );
  const [task] = await tx.query<{ agent: string }>(
    'select agent from public.improvement_tasks where id = $1::uuid',
    [input.taskId],
  );
  const actor: IssueActor = task ? { kind: 'agent', id: task.agent } : ENGINE_ACTOR;
  await recordIssueEvent(tx, {
    issueId: issue.id,
    kind: 'fix_recorded',
    actor,
    detail: {
      fixId: fix.id,
      pullRequestNumber: result.pullRequest.number,
      headSha: result.headSha,
      riskClass: risk.riskClass,
    },
  });
  await transitionIssue(tx, { issueId: issue.id, to: 'pull_request_open', actor });
  return { fixId: fix.id };
}

export interface FixRecord {
  id: string;
  issueId: string;
  issueNumber: number;
  issueStatus: ImprovementIssueStatus;
  components: string[];
  surfaces: ImprovementSurface[];
  branch: string;
  pullRequestNumber: number;
  state: ImprovementFixState;
  checks: ImprovementCheckState;
  headSha: string;
  mergeSha: string | null;
  riskClass: ImprovementRiskClass;
  riskReasons: string[];
  changedFiles: string[];
  provenTest: boolean;
  headAssessed: boolean;
  newestFix: boolean;
  mergeRequested: boolean;
  approval: CommitApproval;
}

interface FixRow {
  id: string;
  issue_id: string;
  number: string | number;
  status: ImprovementIssueStatus;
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
  changed_files: string[];
  tests_fail_without_fix: boolean;
  head_assessed: boolean;
  newest: boolean;
  merge_requested_at: Date | string | null;
  approval: CommitApproval;
}

/**
 * Whether a fix is still at the commit the agent's task reported. Files were assessed for
 * that one only, so what a commit added later holds is unknown.
 */
export const HEAD_ASSESSED = `coalesce((select t.result->>'headSha' = f.head_sha
         from public.improvement_tasks t where t.id = f.task_id), false)`;

/** Everything the merge policy reads about a fix, in one query. */
const FIX_SELECT = `select f.id, f.issue_id, i.number, i.status, i.components, i.surfaces, f.branch,
       f.pull_request_number, f.state, f.checks, f.head_sha, f.merge_sha, f.risk_class,
       f.risk_reasons, f.changed_files, f.tests_fail_without_fix, f.merge_requested_at,
       ${HEAD_ASSESSED} as head_assessed,
       not exists (select 1 from public.improvement_fixes n
                    where n.issue_id = f.issue_id and n.id <> f.id and n.created_at > f.created_at) as newest,
       coalesce((select a.state from public.improvement_approvals a
                  where a.fix_id = f.id and a.action = 'merge' and a.head_sha = f.head_sha
                    and a.state <> 'superseded'
                  order by a.created_at desc, a.id limit 1), 'none') as approval
  from public.improvement_fixes f
  join public.improvement_issues i on i.id = f.issue_id`;

function toFix(row: FixRow): FixRecord {
  return {
    id: row.id,
    issueId: row.issue_id,
    issueNumber: Number(row.number),
    issueStatus: row.status,
    components: row.components,
    surfaces: row.surfaces,
    branch: row.branch,
    pullRequestNumber: row.pull_request_number,
    state: row.state,
    checks: row.checks,
    headSha: row.head_sha,
    mergeSha: row.merge_sha,
    riskClass: row.risk_class,
    riskReasons: row.risk_reasons,
    changedFiles: row.changed_files,
    provenTest: row.tests_fail_without_fix,
    headAssessed: row.head_assessed,
    newestFix: row.newest,
    mergeRequested: row.merge_requested_at !== null,
    approval: row.approval,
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

export function mergeDecisionFor(fix: FixRecord, context: MergeContext): MergeDecision {
  return decideMerge({
    state: fix.state,
    checks: fix.checks,
    riskClass: fix.riskClass,
    changedFiles: fix.changedFiles,
    provenTest: fix.provenTest,
    headAssessed: fix.headAssessed,
    problemWaits:
      fix.issueStatus === 'pull_request_open' || fix.issueStatus === 'awaiting_approval',
    newestFix: fix.newestFix,
    approval: fix.approval,
    pausedAreas: pausedAreasOf(fix, context.pausedAreas),
    autoMerge: context.autoMerge,
  });
}

/**
 * The fixes a runner should look up: every open pull request, and every merged one until
 * its watch is over, so a release that is taken back is seen too. The ones looked at
 * longest ago come first. `merge` is set only where the policy allows that exact commit
 * now, and never while the engine or the release watcher is off.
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
                       i.status in ('merged', 'awaiting_deployment', 'deployed', 'monitoring')
                       or exists (select 1 from public.improvement_fix_releases w
                                   where w.fix_id = f.id and w.state <> 'released')))
              order by f.observed_at nulls first, f.created_at limit ${WATCHED_MAX}) fix`,
  );
  return rows.map((row) => {
    const fix = toFix(row);
    return {
      fixId: fix.id,
      issueRef: improvementIssueRef(fix.issueNumber),
      pullRequestNumber: fix.pullRequestNumber,
      branch: fix.branch,
      headSha: fix.headSha,
      mergeSha: fix.mergeSha,
      surfaces: row.release_surfaces,
      merge: mayMerge && mergeDecisionFor(fix, context).allowed ? { headSha: fix.headSha } : null,
    };
  });
}
