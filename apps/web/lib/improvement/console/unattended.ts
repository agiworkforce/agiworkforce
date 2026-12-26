import 'server-only';

import {
  isActiveImprovementTask,
  type ImprovementCheckState,
  type ImprovementFixState,
  type ImprovementIssueStatus,
  type ImprovementTaskState,
} from '@agiworkforce/cloud-contracts/improvement';
import { assessChangeRisk } from '@agiworkforce/cloud-contracts/improvement-risk';

import { ROUND_START } from '../tasks/store';
import type { Db } from './shared';

/**
 * Problems whose work has stopped without failing: the next step is a person's, and no agent
 * and no runner takes it. A failed task is not one of them; it is listed as stopped work.
 */

export const UNATTENDED_REASONS = [
  'not_as_recorded',
  'merge_stuck',
  'checks_failing',
  'refused',
  'pull_request_closed',
  'by_hand',
] as const;
export type UnattendedReason = (typeof UNATTENDED_REASONS)[number];

export interface UnattendedProblem {
  readonly id: string;
  readonly number: number;
  readonly reason: UnattendedReason;
}

const LISTED_MAX = 200;

const IN_REVIEW: readonly ImprovementIssueStatus[] = ['pull_request_open', 'awaiting_approval'];
const BEFORE_REVIEW: readonly ImprovementIssueStatus[] = [
  'awaiting_investigation',
  'confirmed',
  'ready_for_engineering',
];

interface Row {
  id: string;
  number: string | number;
  status: ImprovementIssueStatus;
  likely_files: string[];
  taken: boolean;
  fix_state: ImprovementFixState | null;
  checks: ImprovementCheckState | null;
  not_as_recorded: boolean;
  merge_stuck: boolean;
  task_state: ImprovementTaskState | null;
  refused_last: boolean;
  investigated: boolean;
}

function reasonOf(row: Row): UnattendedReason | null {
  if (IN_REVIEW.includes(row.status)) {
    if (row.fix_state !== 'open') return null;
    if (row.not_as_recorded) return 'not_as_recorded';
    if (row.merge_stuck) return 'merge_stuck';
    return row.checks === 'failing' ? 'checks_failing' : null;
  }
  const working = row.task_state !== null && isActiveImprovementTask(row.task_state);
  const stopped = row.task_state === 'failed' || row.task_state === 'blocked';
  if (row.taken || working || stopped) return null;
  if (row.refused_last) return 'refused';
  if (row.fix_state === 'closed') return 'pull_request_closed';
  const forbidden =
    row.likely_files.length > 0 &&
    assessChangeRisk({ files: row.likely_files }).forbidden.length > 0;
  return forbidden || (row.status === 'confirmed' && row.investigated) ? 'by_hand' : null;
}

export async function readUnattended(db: Db): Promise<UnattendedProblem[]> {
  const rows = await db.query<Row>(
    `select i.id, i.number, i.status, i.likely_files, i.assignee_user_id is not null as taken,
            fix.state as fix_state, fix.checks,
            fix.not_as_recorded is not null as not_as_recorded,
            fix.merge_stuck_at is not null as merge_stuck,
            task.state as task_state,
            coalesce(answer.state = 'rejected'
                     and (task.created_at is null or task.created_at <= answer.decided_at), false)
              as refused_last,
            exists (select 1 from public.improvement_tasks t
                     where t.issue_id = i.id and t.kind = 'investigate' and t.state = 'succeeded'
                       and t.created_at >= round.start) as investigated
       from public.improvement_issues i
      cross join lateral (select ${ROUND_START('i.id')} as start) round
       left join lateral (
         select f.state, f.checks, f.not_as_recorded, f.merge_stuck_at
           from public.improvement_fixes f
          where f.issue_id = i.id and f.created_at >= round.start
          order by f.created_at desc, f.id limit 1) fix on true
       left join lateral (
         select t.state, t.created_at from public.improvement_tasks t
          where t.issue_id = i.id order by t.created_at desc, t.id desc limit 1) task on true
       left join lateral (
         select a.state, a.decided_at from public.improvement_approvals a
          where a.issue_id = i.id and a.action in ('start_fix', 'merge')
            and a.state <> 'superseded' and a.created_at >= round.start
          order by a.created_at desc, a.id limit 1) answer on true
      where i.status = any($1::text[])
      order by i.updated_at desc, i.id
      limit ${LISTED_MAX}`,
    [[...IN_REVIEW, ...BEFORE_REVIEW]],
  );
  return rows.flatMap((row) => {
    const reason = reasonOf(row);
    return reason ? [{ id: row.id, number: Number(row.number), reason }] : [];
  });
}
