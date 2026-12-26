import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  improvementIssueRef,
  type ImprovementReleaseState,
  type ImprovementSurface,
} from '@agiworkforce/cloud-contracts/improvement';

import { pauseAreasOfIssue } from '../delivery';
import { canonicalIssueId, ENGINE_ACTOR, lockIssue, transitionIssue } from '../issue-service';
import { customerStatusOf, fixIsWithReporter, REPORT_PROGRESS_SQL } from './reported-problems';

/** Not this person's report, or no such report: the two are never told apart. */
export class ReportedProblemNotFoundError extends Error {
  constructor() {
    super('No such reported problem');
    this.name = 'ReportedProblemNotFoundError';
  }
}

/** The fix has not reached their app, so what they see is what is already known. */
export class FixNotReleasedError extends Error {
  constructor() {
    super('No fix has been released for this problem yet');
    this.name = 'FixNotReleasedError';
  }
}

/** The report, only when it is this person's: `$1` names the report and `$2` the account. */
const THEIR_REPORT_SQL = `public.improvement_reports r
       left join public.feedback f on f.id = r.feedback_id
       left join public.support_tickets t on t.id = r.ticket_id`;
const IS_THEIRS_SQL = `r.id = $1::uuid and coalesce(f.user_id, t.user_id) = $2`;

interface ReportRow {
  issue_id: string | null;
  surface: ImprovementSurface;
  suspicious: boolean;
}

/**
 * The person who reported a problem says the released fix did not help. The problem reopens
 * and, when the fix was ours, agents stop working in its area until a person looks. Saying it
 * twice, or after somebody else did, changes nothing more.
 */
export async function reportStillHappens(
  tx: DatabaseAdapter,
  input: { reportId: string; userId: string },
): Promise<{ reopened: boolean }> {
  const [report] = await tx.query<ReportRow>(
    `select r.issue_id, r.surface, r.suspicious
       from ${THEIR_REPORT_SQL}
      where ${IS_THEIRS_SQL} and r.state = 'analyzed'
      for update of r`,
    [input.reportId, input.userId],
  );
  if (!report) throw new ReportedProblemNotFoundError();
  if (!report.issue_id) throw new FixNotReleasedError();

  const issue = await lockIssue(tx, await canonicalIssueId(tx, report.issue_id));
  if (issue.status === 'reopened') return { reopened: false };
  const [progress] = await tx.query<{
    fix_merged: boolean;
    release_state: ImprovementReleaseState | null;
  }>(
    `select fix.id is not null as fix_merged, live.state as release_state
       from ${THEIR_REPORT_SQL} ${REPORT_PROGRESS_SQL}
      where ${IS_THEIRS_SQL}`,
    [input.reportId, input.userId],
  );
  const status = customerStatusOf({
    surface: report.surface,
    issueStatus: issue.status,
    fixMerged: progress?.fix_merged === true,
    releaseState: progress?.release_state ?? null,
  });
  // A report that tried to direct an agent decides nothing by itself; staff see it in the console.
  if (!fixIsWithReporter(status) || report.suspicious) throw new FixNotReleasedError();

  const reopened = await transitionIssue(tx, {
    issueId: issue.id,
    to: 'reopened',
    actor: ENGINE_ACTOR,
    note: 'A person who reported it says it still happens with the fix released.',
    detail: { reportId: input.reportId, surface: report.surface },
  });
  if (progress?.fix_merged) {
    await pauseAreasOfIssue(tx, {
      issue: reopened,
      reason: `A person who reported ${improvementIssueRef(issue.number)} says the fix did not help.`,
      actor: ENGINE_ACTOR,
    });
  }
  return { reopened: true };
}
