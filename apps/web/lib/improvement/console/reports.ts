import 'server-only';

import {
  improvementIssueRef,
  type ImprovementIssueKind,
  type ImprovementReportQuestion,
  type ImprovementReportState,
  type ImprovementSeverity,
  type ImprovementSurface,
  type ImprovementVerdict,
} from '@agiworkforce/cloud-contracts/improvement';

import { buildPage } from '@/lib/identity/pagination';
import { FEEDBACK_COUNTS_SQL, TICKET_COUNTS_SQL } from '@/lib/improvement/intake/sources';
import { redactReportText } from '@/lib/support/handoff/transcript';
import { caseWrittenAtSql, engineeringWordsSql } from '@/lib/support/tickets/case-words';
import { REPORT_ASKS_TO_RAISE, REPORT_ASKS_TO_REOPEN } from '@/lib/improvement/issue-service';

import {
  REPORT_GROUPS,
  type ConsoleReportView,
  type ReportGroup,
  type ReportListPage,
  type ReportListQuery,
  type ReportSource,
} from './contract';
import {
  Binds,
  asCounts,
  timeCursor,
  iso,
  isoOrNull,
  sortableTime,
  type ConsoleViewer,
  type Db,
} from './shared';

export const REPORT_PAGE_SIZE = 25;

export interface ReportRow {
  id: string;
  feedback_id: string | null;
  ticket_id: string | null;
  state: ImprovementReportState;
  surface: ImprovementSurface;
  app_version: string | null;
  kind: ImprovementIssueKind | null;
  severity: ImprovementSeverity | null;
  confidence: string | number | null;
  observed: string | null;
  expected: string | null;
  proposed_by_customer: string | null;
  verdict: ImprovementVerdict | null;
  verdict_reason: string | null;
  issue_id: string | null;
  issue_number: string | number | null;
  issue_title: string | null;
  issue_kind: ImprovementIssueKind | null;
  suspicious: boolean;
  asks_to_reopen: boolean;
  asks_to_raise: boolean;
  failure_reason: string | null;
  cost_microusd: string | number;
  customer_notified_at: Date | string | null;
  created_at: Date | string;
  analyzed_at: Date | string | null;
}

export const REPORT_COLUMNS = `r.id, r.feedback_id, r.ticket_id, r.state, r.surface, r.app_version,
  r.kind, r.severity, r.confidence, r.observed, r.expected, r.proposed_by_customer, r.verdict,
  r.verdict_reason, r.issue_id, ri.number as issue_number, ri.title as issue_title,
  ri.kind as issue_kind, r.suspicious, ${REPORT_ASKS_TO_REOPEN} is true as asks_to_reopen,
  ${REPORT_ASKS_TO_RAISE} is true as asks_to_raise,
  r.failure_reason, r.cost_microusd, r.customer_notified_at, r.created_at, r.analyzed_at`;

function questionsOf(row: ReportRow): ImprovementReportQuestion[] {
  return [
    ...(row.asks_to_reopen ? (['reopen'] as const) : []),
    ...(row.asks_to_raise ? (['raise_kind'] as const) : []),
  ];
}

export function toReportView(row: ReportRow, source: ReportSource | null): ConsoleReportView {
  return {
    id: row.id,
    origin: row.feedback_id ? 'feedback' : 'support_case',
    feedbackId: row.feedback_id,
    ticketId: row.ticket_id,
    state: row.state,
    surface: row.surface,
    appVersion: row.app_version,
    kind: row.kind,
    severity: row.severity,
    confidence: row.confidence === null ? null : Number(row.confidence),
    observed: row.observed,
    expected: row.expected,
    proposedByCustomer: row.proposed_by_customer,
    verdict: row.verdict,
    verdictReason: row.verdict_reason,
    issueId: row.issue_id,
    issueRef: row.issue_number === null ? null : improvementIssueRef(Number(row.issue_number)),
    issueTitle: row.issue_title,
    issueKind: row.issue_kind,
    suspicious: row.suspicious,
    questions: questionsOf(row),
    failureReason: row.failure_reason,
    costMicrousd: Number(row.cost_microusd),
    customerNotifiedAt: isoOrNull(row.customer_notified_at),
    createdAt: iso(row.created_at),
    analyzedAt: isoOrNull(row.analyzed_at),
    source,
  };
}

/** What the analyst could not place, so it stays where it is until a person decides. */
export const REPORT_NEEDS_PERSON = `(r.state in ('failed', 'needs_information')
  or (r.state = 'analyzed' and r.verdict = 'unclassified' and r.issue_id is null))`;

const GROUP_PREDICATES: Readonly<Record<ReportGroup, string>> = {
  all: 'true',
  needs_person: REPORT_NEEDS_PERSON,
  waiting: `r.state = 'pending'`,
  sorted: `(r.state = 'analyzed' and r.issue_id is not null)`,
  skipped: `r.state = 'skipped'`,
};

interface SourcedReportRow extends ReportRow {
  sort_key: string;
  feedback_subject: string | null;
  feedback_message: string | null;
  feedback_written_at: Date | string | null;
  ticket_subject: string | null;
  ticket_message: string | null;
  ticket_written_at: Date | string | null;
}

/**
 * What the report says, only for a reader who holds the capability of that inbox. A row from
 * before reports were cleared of secrets is cleared as it is read.
 */
function sourceOf(row: SourcedReportRow, viewer: ConsoleViewer): ReportSource | null {
  if (row.feedback_message !== null && row.feedback_written_at !== null) {
    if (!viewer.holds('feedback.read')) return null;
    return {
      subject: row.feedback_subject,
      message: redactReportText(row.feedback_message),
      writtenAt: iso(row.feedback_written_at),
    };
  }
  if (row.ticket_message !== null && row.ticket_written_at !== null) {
    if (!viewer.holds('tickets.manage')) return null;
    return {
      subject: row.ticket_subject,
      message: redactReportText(row.ticket_message),
      writtenAt: iso(row.ticket_written_at),
    };
  }
  return null;
}

function filterClauses(query: ReportListQuery, binds: Binds): string[] {
  const clauses: string[] = [];
  if (query.surface) clauses.push(`r.surface = ${binds.add(query.surface)}`);
  if (query.verdict) clauses.push(`r.verdict = ${binds.add(query.verdict)}`);
  if (query.origin) clauses.push(`r.origin = ${binds.add(query.origin)}`);
  if (query.issueId) clauses.push(`r.issue_id = ${binds.add(query.issueId)}::uuid`);
  return clauses;
}

/** Reports in the inboxes that no row describes yet: the engine was off, or has not come to them. */
async function countNotTaken(db: Db): Promise<number> {
  const [row] = await db.query<{ waiting: string | number }>(
    `select (select count(*) from public.feedback f
              where ${FEEDBACK_COUNTS_SQL}
                and not exists (select 1 from public.improvement_reports r where r.feedback_id = f.id))
          + (select count(*) from public.support_tickets t
              where ${TICKET_COUNTS_SQL}
                and not exists (select 1 from public.improvement_reports r where r.ticket_id = t.id))
            as waiting`,
  );
  return Number(row?.waiting ?? 0);
}

const SORT_KEY = sortableTime('r.created_at');
/** What the analyst was given, so an account's figures and proof of identity stay in the desk. */
const caseWords = engineeringWordsSql('t');

export async function listReports(
  db: Db,
  query: ReportListQuery,
  viewer: ConsoleViewer,
): Promise<ReportListPage> {
  const cursor = timeCursor(query.cursor);
  const list = new Binds();
  const clauses = [GROUP_PREDICATES[query.group], ...filterClauses(query, list)];
  if (cursor) {
    // Compared as a timestamp, not as its text, so the paging uses the table's own index.
    clauses.push(
      `(r.created_at, r.id) < (${list.add(cursor.sortValue)}::timestamptz, ${list.add(cursor.id)}::uuid)`,
    );
  }
  const limit = list.add(REPORT_PAGE_SIZE + 1);
  const totals = new Binds();
  const totalClauses = ['true', ...filterClauses(query, totals)];

  const filtered = Boolean(query.surface || query.verdict || query.origin || query.issueId);
  const [notTaken, rows, countRows] = await Promise.all([
    filtered ? 0 : countNotTaken(db),
    db.query<SourcedReportRow>(
      `select ${REPORT_COLUMNS}, ${SORT_KEY} as sort_key,
              f.subject as feedback_subject, f.message as feedback_message,
              coalesce(f.written_at, f.created_at) as feedback_written_at,
              ${caseWords.subject} as ticket_subject, ${caseWords.message} as ticket_message,
              ${caseWrittenAtSql('t')} as ticket_written_at
         from public.improvement_reports r
         left join public.improvement_issues ri on ri.id = r.issue_id
         left join public.feedback f on f.id = r.feedback_id
         left join public.support_tickets t on t.id = r.ticket_id
        where ${clauses.join(' and ')}
        order by r.created_at desc, r.id desc
        limit ${limit}`,
      list.values,
    ),
    db.query<Record<string, string | number>>(
      `select ${REPORT_GROUPS.map(
        (group) => `count(*) filter (where ${GROUP_PREDICATES[group]}) as "${group}"`,
      ).join(', ')}
         from public.improvement_reports r
        where ${totalClauses.join(' and ')}`,
      totals.values,
    ),
  ]);
  const page = buildPage(rows, REPORT_PAGE_SIZE, (row) => ({
    sortValue: row.sort_key,
    id: row.id,
  }));
  return {
    reports: page.items.map((row) => toReportView(row, sourceOf(row, viewer))),
    nextCursor: page.nextCursor,
    counts: asCounts(REPORT_GROUPS, countRows[0]),
    notTaken,
  };
}
