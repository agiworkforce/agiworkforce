import 'server-only';

import {
  improvementIssueRef,
  type ImprovementCheckState,
  type ImprovementFixState,
  type ImprovementFixView,
  type ImprovementReleaseState,
  type ImprovementReleaseView,
  type ImprovementRiskClassName,
  type ImprovementSurface,
} from '@agiworkforce/cloud-contracts/improvement';
import { riskNow } from '@agiworkforce/cloud-contracts/improvement-risk';

import { iso, isoOrNull, type Db } from './shared';

interface FixRow {
  id: string;
  issue_id: string;
  issue_number: string | number;
  issue_kind: string;
  task_id: string | null;
  branch: string;
  pull_request_number: number;
  pull_request_url: string;
  state: ImprovementFixState;
  head_sha: string;
  merge_sha: string | null;
  merged_at: Date | string | null;
  checks: ImprovementCheckState;
  risk_class: ImprovementRiskClassName;
  risk_reasons: string[];
  changed_files: string[];
  regression_tests: string[];
  tests_fail_without_fix: boolean;
  not_as_recorded: string | null;
  merged_outside: boolean;
}

interface ReleaseRow {
  fix_id: string;
  surface: ImprovementSurface;
  state: ImprovementReleaseState;
  version: string | null;
  commit_sha: string | null;
  evidence: string | null;
  observed_at: Date | string;
}

/** Fixes by id or by the problem they are for, newest first, each with where it is live. */
export async function readFixes(
  db: Db,
  by: { issueId: string } | { fixIds: readonly string[] },
): Promise<ImprovementFixView[]> {
  if ('fixIds' in by && by.fixIds.length === 0) return [];
  const rows = await db.query<FixRow>(
    `select x.id, x.issue_id, xi.number as issue_number,
            xi.kind as issue_kind, x.task_id, x.branch, x.pull_request_number,
            x.pull_request_url, x.state, x.head_sha, x.merge_sha, x.merged_at, x.checks,
            x.risk_class, x.risk_reasons, x.changed_files, x.regression_tests,
            x.tests_fail_without_fix, x.not_as_recorded, x.merged_outside
       from public.improvement_fixes x
       join public.improvement_issues xi on xi.id = x.issue_id
      where ${'issueId' in by ? 'x.issue_id = $1::uuid' : 'x.id = any($1::uuid[])'}
      order by x.created_at desc, x.id desc
      limit 100`,
    ['issueId' in by ? by.issueId : [...by.fixIds]],
  );
  if (rows.length === 0) return [];
  const releases = await db.query<ReleaseRow>(
    `select fix_id, surface, state, version, commit_sha, evidence, observed_at
       from public.improvement_fix_releases
      where fix_id = any($1::uuid[])
      order by surface`,
    [rows.map((row) => row.id)],
  );
  const byFix = new Map<string, ImprovementReleaseView[]>();
  for (const release of releases) {
    const list = byFix.get(release.fix_id) ?? [];
    list.push({
      surface: release.surface,
      state: release.state,
      version: release.version,
      commitSha: release.commit_sha,
      evidence: release.evidence,
      observedAt: iso(release.observed_at),
    });
    byFix.set(release.fix_id, list);
  }
  return rows.map((row) => ({
    id: row.id,
    issueId: row.issue_id,
    issueRef: improvementIssueRef(Number(row.issue_number)),
    taskId: row.task_id,
    branch: row.branch,
    pullRequestNumber: row.pull_request_number,
    pullRequestUrl: row.pull_request_url,
    state: row.state,
    headSha: row.head_sha,
    mergeSha: row.merge_sha,
    mergedAt: isoOrNull(row.merged_at),
    checks: row.checks,
    riskClass: riskNow(row.risk_class, row.issue_kind),
    riskReasons: row.risk_reasons,
    changedFiles: row.changed_files,
    regressionTests: row.regression_tests,
    testsFailWithoutFix: row.tests_fail_without_fix,
    notAsRecorded: row.not_as_recorded,
    mergedOutside: row.merged_outside,
    releases: byFix.get(row.id) ?? [],
  }));
}
