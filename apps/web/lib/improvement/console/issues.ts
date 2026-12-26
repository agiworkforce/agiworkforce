import 'server-only';

import type {
  ImprovementIssueKind,
  ImprovementIssueStatus,
  ImprovementRiskClassName,
  ImprovementSeverity,
  ImprovementSurface,
} from '@agiworkforce/cloud-contracts/improvement';
import {
  IMPROVEMENT_ISSUE_PREFIX,
  improvementIssueRef,
} from '@agiworkforce/cloud-contracts/improvement';
import { isHighRiskKind } from '@agiworkforce/cloud-contracts/improvement-risk';

import { buildPage } from '@/lib/identity/pagination';
import { resolveActorLabels } from '@/lib/server/audit-last-change';

import {
  ISSUE_GROUPS,
  ISSUE_GROUP_STATUSES,
  type ConsoleIssueRow,
  type IssueListPage,
  type IssueListQuery,
} from './contract';
import {
  Binds,
  asCounts,
  consoleCursor,
  iso,
  isoOrNull,
  sortableTime,
  type ConsoleViewer,
  type Db,
} from './shared';

export const ISSUE_PAGE_SIZE = 40;

export interface IssueListRow {
  id: string;
  number: string | number;
  title: string;
  kind: ImprovementIssueKind;
  severity: ImprovementSeverity;
  status: ImprovementIssueStatus;
  surfaces: ImprovementSurface[];
  components: string[];
  risk_class: ImprovementRiskClassName | null;
  assignee_user_id: string | null;
  assigned_agent: string | null;
  agents_wait_for_person: boolean;
  reopened_count: number;
  updated_at: Date | string;
  version: number;
  report_count: number;
  account_count: number;
  last_reported_at: Date | string | null;
}

export const ISSUE_ROW_COLUMNS = `i.id, i.number, i.title, i.kind, i.severity, i.status, i.surfaces,
  i.components, i.risk_class, i.assignee_user_id, i.assigned_agent, i.agents_wait_for_person,
  i.reopened_count, i.updated_at, i.version`;

/**
 * How many reports and how many different accounts describe the problem. A report without
 * an account counts as a report and as no account, never as a guess at who sent it.
 */
export const ISSUE_REPORT_TOTALS = `
  left join lateral (
    select count(*)::int as report_count,
           count(distinct coalesce(f.user_id, t.user_id))::int as account_count,
           max(r.created_at) as last_reported_at
      from public.improvement_reports r
      left join public.feedback f on f.id = r.feedback_id
      left join public.support_tickets t on t.id = r.ticket_id
     where r.issue_id = i.id
  ) totals on true`;

export function toIssueRow(row: IssueListRow, names: ReadonlyMap<string, string>): ConsoleIssueRow {
  return {
    id: row.id,
    ref: improvementIssueRef(Number(row.number)),
    title: row.title,
    kind: row.kind,
    severity: row.severity,
    status: row.status,
    surfaces: row.surfaces,
    components: row.components,
    riskClass: isHighRiskKind(row.kind) ? 'high' : row.risk_class,
    reportCount: row.report_count,
    accountCount: row.account_count,
    assigneeUserId: row.assignee_user_id,
    assigneeName: row.assignee_user_id ? (names.get(row.assignee_user_id) ?? 'Staff') : null,
    assignedAgent: row.assigned_agent,
    agentsWaitForPerson: row.agents_wait_for_person,
    reopenedCount: row.reopened_count,
    lastReportedAt: isoOrNull(row.last_reported_at),
    updatedAt: iso(row.updated_at),
    version: row.version,
  };
}

/** Worst first, then the one that changed last. Fixed width, so the text sorts as the pair does. */
const ISSUE_SORT_KEY = `concat(
  case i.severity when 'critical' then '4' when 'high' then '3' when 'medium' then '2' else '1' end,
  '|', ${sortableTime('i.updated_at')})`;

const ISSUE_NUMBER = new RegExp(`^(?:${IMPROVEMENT_ISSUE_PREFIX}-|#)?(\\d{1,12})$`, 'iu');

/** A reference finds its problem; anything else searches the title, the description and the cause. */
function searchClause(text: string, binds: Binds): string {
  const number = ISSUE_NUMBER.exec(text)?.[1];
  if (number) return `i.number = ${binds.add(number)}::bigint`;
  return `i.search @@ websearch_to_tsquery('english', ${binds.add(text)})`;
}

function filterClauses(query: IssueListQuery, binds: Binds): string[] {
  const clauses: string[] = [];
  if (query.q) clauses.push(searchClause(query.q, binds));
  if (query.status) clauses.push(`i.status = ${binds.add(query.status)}`);
  if (query.kind) clauses.push(`i.kind = ${binds.add(query.kind)}`);
  if (query.severity) clauses.push(`i.severity = ${binds.add(query.severity)}`);
  if (query.surface) clauses.push(`${binds.add(query.surface)} = any(i.surfaces)`);
  return clauses;
}

const where = (clauses: readonly string[]) =>
  clauses.length > 0 ? `where ${clauses.join(' and ')}` : '';

export async function listIssues(
  db: Db,
  query: IssueListQuery,
  viewer: ConsoleViewer,
): Promise<IssueListPage> {
  const cursor = consoleCursor(query.cursor);
  const list = new Binds();
  const clauses = filterClauses(query, list);
  clauses.push(`i.status = any(${list.add([...ISSUE_GROUP_STATUSES[query.group]])}::text[])`);
  if (cursor) {
    clauses.push(
      `(${ISSUE_SORT_KEY}, i.id) < (${list.add(cursor.sortValue)}::text, ${list.add(cursor.id)}::uuid)`,
    );
  }
  const limit = list.add(ISSUE_PAGE_SIZE + 1);

  const totals = new Binds();
  const totalClauses = filterClauses(query, totals);
  const counted = ISSUE_GROUPS.map(
    (group) =>
      `count(*) filter (where i.status = any(${totals.add([...ISSUE_GROUP_STATUSES[group]])}::text[])) as "${group}"`,
  ).join(', ');

  const [rows, countRows] = await Promise.all([
    db.query<IssueListRow & { sort_key: string }>(
      `with i as (
         select i.*, ${ISSUE_SORT_KEY} as sort_key
           from public.improvement_issues i
          ${where(clauses)}
          order by sort_key desc, i.id desc
          limit ${limit}
       )
       select ${ISSUE_ROW_COLUMNS}, i.sort_key, totals.report_count, totals.account_count,
              totals.last_reported_at
         from i ${ISSUE_REPORT_TOTALS}
        order by i.sort_key desc, i.id desc`,
      list.values,
    ),
    db.query<Record<string, string | number>>(
      `select ${counted} from public.improvement_issues i ${where(totalClauses)}`,
      totals.values,
    ),
  ]);
  const page = buildPage(rows, ISSUE_PAGE_SIZE, (row) => ({
    sortValue: row.sort_key,
    id: row.id,
  }));
  const names = await resolveActorLabels(
    page.items.map((row) => row.assignee_user_id),
    db,
    viewer,
  );
  return {
    issues: page.items.map((row) => toIssueRow(row, names)),
    nextCursor: page.nextCursor,
    counts: asCounts(ISSUE_GROUPS, countRows[0]),
  };
}
