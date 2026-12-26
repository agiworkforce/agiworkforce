import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  IMPROVEMENT_CUSTOMER_STATUS,
  type ImprovementCustomerStatus,
  type ImprovementIssueKind,
  type ImprovementIssueStatus,
  type ImprovementReleaseState,
  type ImprovementSurface,
  type ReportedProblem,
} from '@agiworkforce/cloud-contracts/improvement';
import { isFeedbackSource } from '@agiworkforce/cloud-contracts';

import { releaseReachingSql } from '../delivery/surfaces';

/**
 * What a person reported and where it stands, as they may see it: their own words and one
 * public status. Nothing here names another reporter, the problem's internal text or its
 * number, and no status says "fixed" unless a build with the fix was seen live on their app.
 * A status that moves tells whoever guessed a weakness that they were right, so a security
 * problem reads as received until its fix has reached them.
 */

const LIST_MAX = 50;

/** Reports a person writes about the product. A rating of an answer is not a problem to follow. */
const FOLLOWED_FEEDBACK_SQL = `(coalesce(f.metadata->>'feedback_context', '') = ''
    and coalesce(f.metadata->>'type', 'general') in ('bug', 'feature', 'general'))`;

/**
 * The problem a report belongs to, read through a merge, and what became of its newest merged
 * fix on the app the report came from. Expects a report aliased `r`.
 */
export const REPORT_PROGRESS_SQL = `
  left join public.improvement_issues own on own.id = r.issue_id
  left join public.improvement_issues i on i.id = coalesce(own.duplicate_of, own.id)
  left join lateral (
    select fix.id from public.improvement_fixes fix
     where fix.issue_id = i.id and fix.state = 'merged'
     order by fix.merged_at desc, fix.id limit 1) fix on true
  left join ${releaseReachingSql({ app: 'r.surface', fix: 'fix.id', alias: 'live' })} on true`;

/** For a report that names no app, a fix is out once every app it was made for serves it. */
export const RELEASE_STATE_SQL = `coalesce(live.state, case when r.surface = 'other' and (
    select bool_and(every_app.state = 'released') from public.improvement_fix_releases every_app
     where every_app.fix_id = fix.id) then 'released' end)`;

export interface ReportProgress {
  readonly issueKind: ImprovementIssueKind | null;
  readonly issueStatus: ImprovementIssueStatus | null;
  readonly fixMerged: boolean;
  /** Of the release that brings the fix to the app the report came from. */
  readonly releaseState: ImprovementReleaseState | null;
}

/**
 * The status one person may be told. The problem's own status speaks for every app at once,
 * so what a release row says of theirs decides: a fix live elsewhere still waits for them, one
 * live for them is released although another app still waits, and with no fix of ours on
 * record nothing is called fixed.
 */
export function customerStatusOf(progress: ReportProgress): ImprovementCustomerStatus {
  const status = deliveredStatusOf(progress);
  return progress.issueKind === 'security' && !fixIsWithReporter(status) ? 'received' : status;
}

function deliveredStatusOf(progress: ReportProgress): ImprovementCustomerStatus {
  if (!progress.issueStatus) return 'received';
  const status = IMPROVEMENT_CUSTOMER_STATUS[progress.issueStatus];
  if (status !== 'fix_waiting_for_release' && !fixIsWithReporter(status)) return status;
  if (!progress.fixMerged) return fixIsWithReporter(status) ? 'closed' : status;
  if (progress.releaseState !== 'released') return 'fix_waiting_for_release';
  return status === 'fixed' ? 'fixed' : 'fix_released';
}

export function fixIsWithReporter(status: ImprovementCustomerStatus): boolean {
  return status === 'fix_released' || status === 'fixed';
}

interface ProblemRow {
  id: string;
  report_id: string | null;
  message: string;
  source: string | null;
  reported_at: Date | string;
  issue_status: ImprovementIssueStatus | null;
  issue_kind: ImprovementIssueKind | null;
  fix_merged: boolean;
  release_state: ImprovementReleaseState | null;
  released_version: string | null;
}

const SUBJECT_MAX = 120;

/**
 * The subject line of a case, or the start of what the person wrote. A feedback report has no
 * subject of its own: the apps fill it with the kind of report and the app.
 */
export function reportSubject(subject: string | null, message: string): string {
  const line = (subject?.trim() || message.trim().split('\n')[0]?.trim() || 'Your report').replace(
    /\s+/g,
    ' ',
  );
  return line.length > SUBJECT_MAX ? `${line.slice(0, SUBJECT_MAX - 1)}…` : line;
}

/**
 * The caller's own reports, newest first. `db` is the service connection, since the engine's
 * tables are closed to a customer's, so the account is named in the query itself.
 */
export async function listReportedProblems(
  db: Pick<DatabaseAdapter, 'query'>,
  userId: string,
): Promise<ReportedProblem[]> {
  const rows = await db.query<ProblemRow>(
    `select f.id, r.id as report_id, f.message, f.metadata->>'source' as source,
            least(coalesce(f.written_at, f.created_at), f.created_at) as reported_at,
            i.status as issue_status, i.kind as issue_kind, fix.id is not null as fix_merged,
            ${RELEASE_STATE_SQL} as release_state,
            case when live.state = 'released' and live.surface = r.surface then live.version end
              as released_version
       from (select * from public.feedback f
              where f.user_id = $1 and ${FOLLOWED_FEEDBACK_SQL}
              order by f.created_at desc
              limit ${LIST_MAX}) f
       left join public.improvement_reports r on r.feedback_id = f.id and r.state = 'analyzed'
       ${REPORT_PROGRESS_SQL}
      order by f.created_at desc, f.id`,
    [userId],
  );
  return rows.map((row) => {
    const surface: ImprovementSurface = isFeedbackSource(row.source) ? row.source : 'other';
    const status = customerStatusOf({
      issueKind: row.issue_kind,
      issueStatus: row.issue_status,
      fixMerged: row.fix_merged,
      releaseState: row.release_state,
    });
    return {
      reportId: row.report_id ?? row.id,
      subject: reportSubject(null, row.message),
      surface,
      reportedAt: new Date(row.reported_at).toISOString(),
      status,
      releasedVersion: fixIsWithReporter(status) ? row.released_version : null,
      mayReportStillHappening: row.report_id !== null && fixIsWithReporter(status),
    };
  });
}
