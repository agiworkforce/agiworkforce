import 'server-only';

import {
  IMPROVEMENT_ISSUE_TRANSITIONS,
  improvementIssueRef,
  type ImprovementHistoryKind,
  type ImprovementIssueStatus,
} from '@agiworkforce/cloud-contracts/improvement';
import { isHighRiskKind } from '@agiworkforce/cloud-contracts/improvement-risk';

import { pausedAreasOf, readPausedAreas } from '@/lib/improvement/delivery/areas';
import { resolveActorLabels } from '@/lib/server/audit-last-change';

import { readIssueApprovals } from './approvals';
import {
  endsWork,
  mayStaffSetStatus,
  type ConsoleIssueDetail,
  type ConsoleIssueEvent,
} from './contract';
import { readFixes } from './fixes';
import { ISSUE_REPORT_TOTALS, ISSUE_ROW_COLUMNS, toIssueRow, type IssueListRow } from './issues';
import { REPORT_COLUMNS, toReportView, type ReportRow } from './reports';
import { iso, type ConsoleViewer, type Db } from './shared';
import { TASK_COLUMNS, readSteps, toTaskView, type TaskRow } from './tasks';

const REPORTS_SHOWN = 50;
const EVENTS_SHOWN = 100;
const TASKS_SHOWN = 20;
const RELATED_SHOWN = 10;

interface DetailRow extends IssueListRow {
  problem: string;
  expected: string | null;
  reproduction: string | null;
  root_cause: string | null;
  resolution: string | null;
  duplicate_of: string | null;
  duplicate_number: string | number | null;
  duplicate_title: string | null;
  notified_reports: number;
}

interface EventRow {
  id: string | number;
  kind: string;
  actor_kind: ConsoleIssueEvent['actorKind'];
  actor_id: string | null;
  from_status: ImprovementIssueStatus | null;
  to_status: ImprovementIssueStatus | null;
  note: string | null;
  created_at: Date | string;
}

interface RelatedRow {
  kind: ImprovementHistoryKind;
  ref: string;
  title: string;
  state: string;
}

/** The records of earlier work the analyst matched a report of this problem with. */
function readRelated(db: Db, issueId: string): Promise<RelatedRow[]> {
  return db.query<RelatedRow>(
    `select distinct h.kind, h.ref, h.title, h.state
       from public.improvement_issue_events e
       join public.improvement_history h
         on h.kind = e.detail->>'recordKind' and h.ref = e.detail->>'recordRef'
      where e.issue_id = $1::uuid and e.kind = 'history_matched'
      order by h.kind, h.ref
      limit ${RELATED_SHOWN}`,
    [issueId],
  );
}

/** Closing a high-risk problem ends what the CEO decides, so it is offered only to them. */
function mayClose(row: DetailRow, status: ImprovementIssueStatus, viewer: ConsoleViewer): boolean {
  return !endsWork(status) || !isHighRiskKind(row.kind) || viewer.holds('improvement.approve_high');
}

export async function readIssueDetail(
  db: Db,
  issueId: string,
  viewer: ConsoleViewer,
): Promise<ConsoleIssueDetail | null> {
  const [row] = await db.query<DetailRow>(
    `select ${ISSUE_ROW_COLUMNS}, i.problem, i.expected, i.reproduction, i.root_cause, i.resolution,
            i.duplicate_of, d.number as duplicate_number, d.title as duplicate_title,
            totals.report_count, totals.account_count, totals.last_reported_at,
            (select count(*)::int from public.improvement_reports n
              where n.issue_id = i.id and n.customer_notified_at is not null) as notified_reports
       from public.improvement_issues i
       left join public.improvement_issues d on d.id = i.duplicate_of
       ${ISSUE_REPORT_TOTALS}
      where i.id = $1::uuid`,
    [issueId],
  );
  if (!row) return null;

  const [duplicates, related, reports, events, tasks, fixes, approvals, paused] = await Promise.all(
    [
      db.query<{ id: string; number: string | number; title: string }>(
        `select id, number, title from public.improvement_issues
        where duplicate_of = $1::uuid order by number limit 50`,
        [issueId],
      ),
      readRelated(db, issueId),
      db.query<ReportRow>(
        `select ${REPORT_COLUMNS}
         from public.improvement_reports r
         left join public.improvement_issues ri on ri.id = r.issue_id
        where r.issue_id = $1::uuid
        order by r.created_at desc, r.id desc
        limit ${REPORTS_SHOWN}`,
        [issueId],
      ),
      db.query<EventRow>(
        `select id, kind, actor_kind, actor_id, from_status, to_status, note, created_at
         from public.improvement_issue_events
        where issue_id = $1::uuid
        order by id desc
        limit ${EVENTS_SHOWN}`,
        [issueId],
      ),
      db.query<TaskRow>(
        `select ${TASK_COLUMNS}
         from public.improvement_tasks t
         join public.improvement_issues ti on ti.id = t.issue_id
        where t.issue_id = $1::uuid
        order by t.created_at desc, t.id desc
        limit ${TASKS_SHOWN}`,
        [issueId],
      ),
      readFixes(db, { issueId }),
      readIssueApprovals(db, issueId, viewer),
      readPausedAreas(db),
    ],
  );
  const [steps, names] = await Promise.all([
    readSteps(
      db,
      tasks.map((task) => task.id),
      viewer,
      { fullOutput: true },
    ),
    resolveActorLabels(
      [
        row.assignee_user_id,
        ...events.flatMap((event) => (event.actor_kind === 'staff' ? [event.actor_id] : [])),
      ],
      db,
      viewer,
    ),
  ]);

  return {
    ...toIssueRow(row, names),
    problem: row.problem,
    expected: row.expected,
    reproduction: row.reproduction,
    rootCause: row.root_cause,
    resolution: row.resolution,
    duplicateOf:
      row.duplicate_of && row.duplicate_number !== null
        ? {
            id: row.duplicate_of,
            ref: improvementIssueRef(Number(row.duplicate_number)),
            title: row.duplicate_title ?? '',
          }
        : null,
    duplicates: duplicates.map((entry) => ({
      id: entry.id,
      ref: improvementIssueRef(Number(entry.number)),
      title: entry.title,
    })),
    relatedRecords: related,
    // The analyst's own description. The person's words are read in Reports, which records it.
    reports: reports.map((report) => toReportView(report, null)),
    events: events.map((event) => ({
      id: Number(event.id),
      kind: event.kind,
      actorKind: event.actor_kind,
      actorId: event.actor_id,
      actorName:
        event.actor_kind === 'staff' && event.actor_id
          ? (names.get(event.actor_id) ?? 'Staff')
          : null,
      fromStatus: event.from_status,
      toStatus: event.to_status,
      note: event.note,
      createdAt: iso(event.created_at),
    })),
    tasks: tasks.map((task) => toTaskView(task, steps.get(task.id) ?? [])),
    fixes,
    approvals,
    allowedStatuses: IMPROVEMENT_ISSUE_TRANSITIONS[row.status].filter(
      (status) => mayStaffSetStatus(status) && mayClose(row, status, viewer),
    ),
    pausedComponents: pausedAreasOf({ components: row.components, surfaces: [] }, paused),
    notifiedReports: row.notified_reports,
  };
}
