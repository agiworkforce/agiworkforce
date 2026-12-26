import type { ImprovementSeverity } from '@agiworkforce/cloud-contracts/improvement';

const RANK: Readonly<Record<ImprovementSeverity, number>> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

/** The order work is planned and claimed in: how bad it is, then how many people have it. */
export const SEVERITY_RANK = (column: string) =>
  `case ${column} ${Object.entries(RANK)
    .map(([severity, rank]) => `when '${severity}' then ${rank}`)
    .join(' ')} end`;

export function compareUrgency(
  left: { severity: ImprovementSeverity; accounts: number },
  right: { severity: ImprovementSeverity; accounts: number },
): number {
  return RANK[left.severity] - RANK[right.severity] || right.accounts - left.accounts;
}

/** The person behind a report, through the row their words are in. Null for a signed-out one. */
const REPORT_ACCOUNT = `coalesce(
    (select f.user_id from public.feedback f where f.id = r.feedback_id),
    (select t.user_id from public.support_tickets t where t.id = r.ticket_id))`;

/** How many different signed-in people reported an issue, reports that look made up left out. */
export const TRUSTED_ACCOUNTS = (issue: string) =>
  `(select count(distinct ${REPORT_ACCOUNT})::int from public.improvement_reports r
     where r.issue_id = ${issue} and not r.suspicious)`;
