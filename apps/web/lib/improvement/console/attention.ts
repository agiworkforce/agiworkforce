import 'server-only';

import {
  IMPROVEMENT_ATTENTION_KINDS,
  IMPROVEMENT_CLOSED_STATUSES,
  improvementIssueRef,
  type ImprovementApprovalAction,
  type ImprovementAttentionItem,
  type ImprovementRiskClassName,
} from '@agiworkforce/cloud-contracts/improvement';
import { riskNow } from '@agiworkforce/cloud-contracts/improvement-risk';

import { REPORT_ASKS_TO_RAISE, REPORT_ASKS_TO_REOPEN } from '@/lib/improvement/issue-service';
import { MAX_ATTEMPTS as SUPPORT_EMAIL_ATTEMPTS } from '@/lib/support/notifications/dispatch';
import { DESK_VIEW_PREDICATES } from '@/lib/support/tickets/desk-views';

import { approvalCapability } from './approvals';
import { consoleHref, issueHref } from './paths';
import { REPORT_NEEDS_PERSON } from './reports';
import type { ConsoleViewer, Db } from './shared';
import { readUnattended, UNATTENDED_REASONS, type UnattendedReason } from './unattended';

const SUPPORT_DESK_PATH = '/admin/support';
/** An email that never went out is news for this long; an older one no longer helps anybody. */
const UNSENT_EMAIL_DAYS = 7;
/** A runner asks for work every half minute, so this much silence means that none is running. */
const RUNNER_SILENT_MINUTES = 10;
const REFS_NAMED = 3;

const LEVEL_ORDER: Readonly<Record<ImprovementAttentionItem['level'], number>> = {
  critical: 0,
  warning: 1,
  normal: 2,
};

const ACTION_WORDS: Readonly<Record<ImprovementApprovalAction, string>> = {
  start_fix: 'to start',
  merge: 'to merge',
  deploy: 'to go live',
};

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

function named(entries: readonly string[], total: number): string {
  const shown = entries.slice(0, REFS_NAMED);
  const rest = total - shown.length;
  return rest > 0 ? `${shown.join(', ')} and ${rest} more` : shown.join(', ');
}

const refs = (numbers: readonly (string | number)[] | null) =>
  (numbers ?? []).map((number) => improvementIssueRef(Number(number)));

type Item = Omit<ImprovementAttentionItem, 'count'> & { count?: number };

async function supportItems(db: Db): Promise<Item[]> {
  const [row] = await db.query<{
    overdue: number;
    unassigned: number;
    unsent: number;
    assistant_failures: number;
  }>(
    `select
       (select count(*)::int from public.support_tickets t
         where ${DESK_VIEW_PREDICATES.overdue}) as overdue,
       (select count(*)::int from public.support_tickets t
         where ${DESK_VIEW_PREDICATES.unassigned} and not ${DESK_VIEW_PREDICATES.overdue}) as unassigned,
       (select count(*)::int from public.support_notifications n
         where n.created_at > now() - make_interval(days => $1)
           and (n.status = 'blocked' or (n.status = 'failed' and n.attempts >= $2))) as unsent,
       (select count(*)::int from public.support_review_items v
         where v.reviewed_at is null
           and v.kind in ('ai_unable_escalation', 'tool_failure', 'knowledge_conflict')) as assistant_failures`,
    [UNSENT_EMAIL_DAYS, SUPPORT_EMAIL_ATTEMPTS],
  );
  if (!row) return [];
  const items: Item[] = [];
  if (row.overdue > 0) {
    items.push({
      kind: 'support',
      level: 'critical',
      count: row.overdue,
      title: `${row.overdue} support ${plural(row.overdue, 'case is', 'cases are')} past the reply deadline`,
      detail: 'A customer is waiting for a person.',
      href: `${SUPPORT_DESK_PATH}?view=overdue`,
    });
  }
  if (row.unassigned > 0) {
    items.push({
      kind: 'support',
      level: 'warning',
      count: row.unassigned,
      title: `${row.unassigned} support ${plural(row.unassigned, 'case has', 'cases have')} nobody assigned`,
      detail: 'Take it or give it to a specialist.',
      href: `${SUPPORT_DESK_PATH}?view=unassigned`,
    });
  }
  if (row.unsent > 0) {
    items.push({
      kind: 'support',
      level: 'warning',
      count: row.unsent,
      title: `${row.unsent} support ${plural(row.unsent, 'email was', 'emails were')} never delivered`,
      detail: `From the last ${UNSENT_EMAIL_DAYS} days. The people have not been told.`,
      href: SUPPORT_DESK_PATH,
    });
  }
  if (row.assistant_failures > 0) {
    items.push({
      kind: 'support',
      level: 'normal',
      count: row.assistant_failures,
      title: `The assistant could not help in ${row.assistant_failures} ${plural(row.assistant_failures, 'conversation', 'conversations')}`,
      detail: 'Failed checks, conflicting articles and questions it gave up on.',
      href: `${SUPPORT_DESK_PATH}?pane=review`,
    });
  }
  return items;
}

async function approvalItems(db: Db, viewer: ConsoleViewer): Promise<Item[]> {
  const rows = await db.query<{
    action: ImprovementApprovalAction;
    risk_class: ImprovementRiskClassName;
    number: string | number | null;
    kind: string | null;
  }>(
    `select a.action, a.risk_class, i.number, i.kind
       from public.improvement_approvals a
       left join public.improvement_issues i on i.id = a.issue_id
      where a.state = 'pending'
      order by a.created_at, a.id
      limit 100`,
  );
  const mine = rows.filter((row) =>
    viewer.holds(
      approvalCapability({
        action: row.action,
        riskClass: row.kind === null ? row.risk_class : riskNow(row.risk_class, row.kind),
      }),
    ),
  );
  if (mine.length === 0) return [];
  const entries = mine.map((row) =>
    row.number === null
      ? `a release ${ACTION_WORDS[row.action]}`
      : `${improvementIssueRef(Number(row.number))} ${ACTION_WORDS[row.action]}`,
  );
  return [
    {
      kind: 'approval',
      level: 'warning',
      count: mine.length,
      title: `${mine.length} ${plural(mine.length, 'change waits', 'changes wait')} for your decision`,
      detail: named(entries, mine.length),
      href: consoleHref('approvals'),
    },
  ];
}

const UNATTENDED_WORDS: Readonly<
  Record<UnattendedReason, { title: (count: number) => string; next: string }>
> = {
  not_as_recorded: {
    title: (count) =>
      `${count} pull ${plural(count, 'request is', 'requests are')} not what the agent handed in`,
    next: 'The engine will not merge it. Read it on GitHub, then merge or close it there.',
  },
  merge_stuck: {
    title: (count) => `${count} allowed ${plural(count, 'merge', 'merges')} did not happen`,
    next: 'Look at the pull request on GitHub, then decide again.',
  },
  checks_failing: {
    title: (count) => `${count} ${plural(count, 'fix fails', 'fixes fail')} a required check`,
    next: 'No agent goes on with it. Repair the pull request or close it.',
  },
  refused: {
    title: (count) =>
      `${count} refused ${plural(count, 'change needs', 'changes need')} a next step`,
    next: 'Start another fix, take it over or close the problem.',
  },
  pull_request_closed: {
    title: (count) =>
      `${count} pull ${plural(count, 'request was', 'requests were')} closed and the problem is still open`,
    next: 'Start another fix, take it over or close the problem.',
  },
  by_hand: {
    title: (count) =>
      `${count} ${plural(count, 'problem needs', 'problems need')} a change that no agent makes`,
    next: 'The files are closed to agents, or the cause came without a proposal. Take it over.',
  },
};

/** One problem opens itself; several open the list they are in. */
function problemsHref(ids: readonly string[], filters: Readonly<Record<string, string>>): string {
  return ids.length === 1 ? issueHref(ids[0]!) : consoleHref('problems', filters);
}

async function unattendedItems(db: Db): Promise<Item[]> {
  const problems = await readUnattended(db);
  return UNATTENDED_REASONS.flatMap((reason) => {
    const found = problems.filter((problem) => problem.reason === reason);
    if (found.length === 0) return [];
    const numbers = refs(found.map((problem) => problem.number));
    return [
      {
        kind: 'task' as const,
        level: 'warning' as const,
        count: found.length,
        title: UNATTENDED_WORDS[reason].title(found.length),
        detail: `${named(numbers, found.length)}. ${UNATTENDED_WORDS[reason].next}`,
        href: problemsHref(
          found.map((problem) => problem.id),
          { group: reason === 'by_hand' ? 'open' : 'fixing' },
        ),
      },
    ];
  });
}

/** What a report started and may not finish: its text is unread, or it asks something. */
async function heldItems(db: Db): Promise<Item[]> {
  const [held, questions] = await Promise.all([
    db.query<{ id: string; number: string | number }>(
      `select id, number from public.improvement_issues
        where agents_wait_for_person and status <> all($1::text[])
        order by number desc limit 100`,
      [[...IMPROVEMENT_CLOSED_STATUSES]],
    ),
    db.query<{ issue_id: string; number: string | number; raises: boolean; reports: number }>(
      `select ri.id as issue_id, ri.number, bool_or(${REPORT_ASKS_TO_RAISE}) as raises,
              count(*)::int as reports
         from public.improvement_reports r
         join public.improvement_issues ri on ri.id = r.issue_id
        where r.waits_for_person and (${REPORT_ASKS_TO_REOPEN} or ${REPORT_ASKS_TO_RAISE})
        group by ri.id, ri.number
        order by ri.number desc limit 100`,
    ),
  ]);
  const items: Item[] = [];
  if (held.length > 0) {
    items.push({
      kind: 'issue',
      level: 'normal',
      count: held.length,
      title: `Agents wait until you have read ${held.length} ${plural(held.length, 'problem', 'problems')}`,
      detail: `${named(refs(held.map((row) => row.number)), held.length)}. The report behind it tries to direct an agent.`,
      href: problemsHref(
        held.map((row) => row.id),
        { group: 'open' },
      ),
    });
  }
  for (const raises of [true, false]) {
    const asked = questions.filter((row) => row.raises === raises);
    if (asked.length === 0) continue;
    const numbers = named(refs(asked.map((row) => row.number)), asked.length);
    items.push({
      kind: 'report',
      level: 'warning',
      count: asked.length,
      title: raises
        ? `${asked.length} ${plural(asked.length, 'problem', 'problems')} may be about security or money`
        : `${asked.length} finished ${plural(asked.length, 'problem', 'problems')} may have come back`,
      detail: `${numbers}. The report came from nobody signed in or tries to direct an agent, so you decide.`,
      href: problemsHref(
        asked.map((row) => row.issue_id),
        { group: 'all' },
      ),
    });
  }
  return items;
}

interface EngineRow {
  bad_deployment: string | null;
  bad_deployment_evidence: string | null;
  critical_count: number;
  critical_numbers: (string | number)[] | null;
  returned_count: number;
  returned_numbers: (string | number)[] | null;
  stopped_count: number;
  stopped_numbers: (string | number)[] | null;
  reproduce_count: number;
  unsorted_reports: number;
  paused_count: number;
  paused_areas: string[] | null;
  waiting_work: number;
  runner_recent: boolean;
}

function readEngineRow(db: Db): Promise<EngineRow[]> {
  return db.query<EngineRow>(
    `with latest_deployment as (
       select state, evidence from public.improvement_deployments
        where state in ('verified', 'failed', 'rolled_back', 'rollback_failed')
        order by coalesce(finished_at, updated_at) desc, id desc limit 1
     ), critical as (
       select number from public.improvement_issues
        where severity = 'critical'
          and status in ('new', 'awaiting_investigation', 'investigating', 'confirmed',
                         'awaiting_reproduction', 'ready_for_engineering')
     ), returned as (
       select number from public.improvement_issues where status = 'reopened'
     ), stopped as (
       select i.number
         from public.improvement_issues i
         join lateral (
           select t.state from public.improvement_tasks t
            where t.issue_id = i.id order by t.created_at desc, t.id desc limit 1
         ) newest on newest.state in ('failed', 'blocked')
        where i.status in ('awaiting_investigation', 'investigating', 'confirmed',
                           'awaiting_reproduction', 'ready_for_engineering', 'in_progress',
                           'awaiting_verification', 'reopened')
     ), paused as (
       select area from public.improvement_area_pauses where closed_at is null
     )
     select (select state from latest_deployment where state <> 'verified') as bad_deployment,
            (select evidence from latest_deployment) as bad_deployment_evidence,
            (select count(*)::int from critical) as critical_count,
            (select array_agg(number order by number desc) from critical) as critical_numbers,
            (select count(*)::int from returned) as returned_count,
            (select array_agg(number order by number desc) from returned) as returned_numbers,
            (select count(*)::int from stopped) as stopped_count,
            (select array_agg(number order by number desc) from stopped) as stopped_numbers,
            (select count(*)::int from public.improvement_issues
              where status = 'awaiting_reproduction') as reproduce_count,
            (select count(*)::int from public.improvement_reports r
              where ${REPORT_NEEDS_PERSON}) as unsorted_reports,
            (select count(*)::int from paused) as paused_count,
            (select array_agg(area order by area) from paused) as paused_areas,
            (select count(*)::int from public.improvement_tasks where state = 'queued')
              + (select count(*)::int from public.improvement_deployments where state = 'approved')
              as waiting_work,
            exists (select 1 from public.improvement_runners
              where last_seen_at > now() - make_interval(mins => $1)) as runner_recent`,
    [RUNNER_SILENT_MINUTES],
  );
}

const DEPLOYMENT_TITLE: Readonly<Record<string, string>> = {
  failed: 'The last deployment failed',
  rolled_back: 'The last deployment was undone',
  rollback_failed: 'The last deployment failed and could not be undone',
};

function engineItems(row: EngineRow, viewer: ConsoleViewer, engineOn: boolean): Item[] {
  const items: Item[] = [];
  const engineers = viewer.holds('improvement.engineer');
  if (row.bad_deployment) {
    items.push({
      kind: 'production',
      level: row.bad_deployment === 'rollback_failed' ? 'critical' : 'warning',
      title: DEPLOYMENT_TITLE[row.bad_deployment] ?? 'The last deployment did not finish',
      detail: row.bad_deployment_evidence ?? 'No reason was recorded.',
      href: consoleHref('approvals'),
    });
  }
  if (row.critical_count > 0) {
    items.push({
      kind: 'issue',
      level: 'critical',
      count: row.critical_count,
      title: `${row.critical_count} critical ${plural(row.critical_count, 'problem is', 'problems are')} not being fixed yet`,
      detail: named(refs(row.critical_numbers), row.critical_count),
      href: consoleHref('problems', { severity: 'critical' }),
    });
  }
  if (row.returned_count > 0) {
    items.push({
      kind: 'issue',
      level: 'warning',
      count: row.returned_count,
      title: `${row.returned_count} finished ${plural(row.returned_count, 'problem', 'problems')} came back`,
      detail: named(refs(row.returned_numbers), row.returned_count),
      href: consoleHref('problems', { group: 'looking' }),
    });
  }
  if (engineers && row.stopped_count > 0) {
    items.push({
      kind: 'task',
      level: 'warning',
      count: row.stopped_count,
      title: `Work stopped on ${row.stopped_count} ${plural(row.stopped_count, 'problem', 'problems')}`,
      detail: `${named(refs(row.stopped_numbers), row.stopped_count)}. Try again or take it over.`,
      href: consoleHref('engineering', { tasks: 'stopped' }),
    });
  }
  if (engineers && engineOn && row.waiting_work > 0 && !row.runner_recent) {
    items.push({
      kind: 'runner',
      level: 'warning',
      count: row.waiting_work,
      title: 'Engineering work is waiting and no runner is taking it',
      detail: `No runner has asked for work in the last ${RUNNER_SILENT_MINUTES} minutes.`,
      href: consoleHref('engineering'),
    });
  }
  if (engineers && row.paused_count > 0) {
    items.push({
      kind: 'paused',
      level: 'warning',
      count: row.paused_count,
      title: `Agents are stopped in ${row.paused_count} ${plural(row.paused_count, 'area', 'areas')}`,
      detail: named(row.paused_areas ?? [], row.paused_count),
      href: consoleHref('engineering'),
    });
  }
  if (viewer.holds('feedback.read') && row.unsorted_reports > 0) {
    items.push({
      kind: 'report',
      level: 'normal',
      count: row.unsorted_reports,
      title: `${row.unsorted_reports} ${plural(row.unsorted_reports, 'report needs', 'reports need')} a person to sort`,
      detail: 'The analyst failed or could not tell what they are about.',
      href: consoleHref('reports', { reports: 'needs_person' }),
    });
  }
  if (row.reproduce_count > 0) {
    items.push({
      kind: 'issue',
      level: 'normal',
      count: row.reproduce_count,
      title: `${row.reproduce_count} ${plural(row.reproduce_count, 'problem needs', 'problems need')} someone to reproduce ${plural(row.reproduce_count, 'it', 'them')}`,
      detail: 'Nobody has made it happen again yet.',
      href: consoleHref('problems', { status: 'awaiting_reproduction' }),
    });
  }
  return items;
}

/**
 * What needs this person, worst first. An entry they could not act on is left out, so the
 * list of somebody who answers support holds no approval and no runner.
 */
export async function readAttention(
  db: Db,
  viewer: ConsoleViewer,
  engineOn: boolean,
): Promise<ImprovementAttentionItem[]> {
  const [engine, unattended, held, approvals, support] = await Promise.all([
    readEngineRow(db),
    viewer.holds('improvement.engineer') ? unattendedItems(db) : [],
    viewer.holds('improvement.triage') ? heldItems(db) : [],
    approvalItems(db, viewer),
    viewer.holds('tickets.manage') ? supportItems(db) : [],
  ]);
  const items = [
    ...(engine[0] ? engineItems(engine[0], viewer, engineOn) : []),
    ...unattended,
    ...held,
    ...approvals,
    ...support,
  ];
  return items
    .map((item) => ({ ...item, count: item.count ?? 1 }))
    .sort(
      (left, right) =>
        LEVEL_ORDER[left.level] - LEVEL_ORDER[right.level] ||
        IMPROVEMENT_ATTENTION_KINDS.indexOf(left.kind) -
          IMPROVEMENT_ATTENTION_KINDS.indexOf(right.kind),
    );
}
