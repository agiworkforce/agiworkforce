import 'server-only';

import { improvementIssueRef } from '@agiworkforce/cloud-contracts/improvement';

import type { AreaPauseView } from './contract';
import { iso, type Db } from './shared';

/** The areas where agents do nothing on their own until a person resumes them. */
export async function readPausedAreas(db: Db): Promise<AreaPauseView[]> {
  const rows = await db.query<{
    area: string;
    reason: string;
    opened_at: Date | string;
    issue_id: string | null;
    issue_number: string | number | null;
    issue_title: string | null;
  }>(
    `select p.area, p.reason, p.opened_at, p.issue_id, pi.number as issue_number,
            pi.title as issue_title
       from public.improvement_area_pauses p
       left join public.improvement_issues pi on pi.id = p.issue_id
      where p.closed_at is null
      order by p.opened_at desc, p.id desc
      limit 200`,
  );
  return rows.map((row) => ({
    area: row.area,
    reason: row.reason,
    openedAt: iso(row.opened_at),
    issueId: row.issue_id,
    issueRef: row.issue_number === null ? null : improvementIssueRef(Number(row.issue_number)),
    issueTitle: row.issue_title,
  }));
}
