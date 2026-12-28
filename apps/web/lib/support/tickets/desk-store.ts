import 'server-only';

import { roleHasCapability } from '@/features/admin/lib/staff-capabilities';
import { readAccountStatus } from '@/lib/auth/account-lifecycle';
import { resolveStaffContext } from '@/lib/server/staff-access';
import { readInstantCursor } from '@/lib/support/conversation/list-cursor';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  buildPage,
  decodeKeysetCursor,
  encodeKeysetCursor,
  type KeysetCursor,
} from '@/lib/identity/pagination';
import {
  FINISHED_TICKET_STATUSES,
  SUPPORT_DESK_PAGE_SIZE,
  SUPPORT_DESK_VIEWS,
  type SupportCaseEvent,
  type SupportCaseNote,
  type SupportConversationListState,
  type SupportDeskCase,
  type SupportDeskCaseRow,
  type SupportDeskConversationView,
  type SupportDeskCustomer,
  type SupportDeskInboxQuery,
  type SupportDeskPerson,
  type SupportDeskView,
  type SupportDiagnostics,
  type SupportRefundRequestSummary,
  type SupportStaffLiveConversationEntry,
  type SupportToolRunView,
  type SupportUnprovenVia,
  type TicketEscalation,
} from '@agiworkforce/cloud-contracts/support';

import {
  PLATFORM_ADMIN_ENV_VAR,
  parsePlatformAdminIds,
} from '@/features/admin/lib/platform-admin-access';

import {
  DESK_VIEW_ORDER,
  DESK_VIEW_PREDICATES,
  OPEN_ENGINEERING_ESCALATION,
  PENDING_REFUND,
  RECENT_SORT_KEY,
  WORK_SORT_KEY,
} from './desk-views';
import { accountOpenedSql, deskViaSql } from './case-words';
import { readHandover } from './handover';
import { entitledPlanLabels } from './customer-plans';

/**
 * Staff reads over the case tables for the support desk. There is no owner
 * predicate here: every caller is a route that has already required the
 * `tickets.manage` capability (or a narrower refund capability) for the actor it
 * passes, and the customer routes never import this module.
 */

type Db = Pick<DatabaseAdapter, 'query'>;

export const LAST_MESSAGE_PREVIEW_CHARS = 160;

/** Who a case or conversation names and who opened it, as both lists select it. */
interface CustomerRow {
  user_id: string | null;
  customer_display_name: string | null;
  /** The address to write to: the one given, else the account's. */
  email: string | null;
  account_email: string | null;
  is_sender: boolean;
}

function toCustomer(
  row: CustomerRow,
  canSeeEmail: boolean,
  plans: ReadonlyMap<string, string | null>,
): SupportDeskCustomer {
  const given = row.email && row.email.toLowerCase() !== row.account_email?.toLowerCase();
  return {
    userId: row.user_id,
    displayName: row.customer_display_name,
    email: canSeeEmail ? (row.is_sender ? row.email : row.account_email) : null,
    plan: row.user_id ? (plans.get(row.user_id) ?? null) : null,
    isSender: row.is_sender,
    senderEmail: canSeeEmail && !row.is_sender && given ? row.email : null,
  };
}

interface CaseRow extends CustomerRow {
  id: string;
  reference_id: string | null;
  handoff_session_id: string;
  subject: string;
  product_surface: SupportDeskCaseRow['productSurface'];
  category: SupportDeskCaseRow['category'];
  priority: SupportDeskCaseRow['priority'];
  status: SupportDeskCaseRow['status'];
  waiting_on: SupportDeskCaseRow['waitingOn'];
  handler: SupportDeskCaseRow['handler'] | null;
  assigned_to_user_id: string | null;
  assignee_name: string | null;
  escalation_reason: SupportDeskCaseRow['escalationReason'];
  tags: string[];
  created_at: string;
  updated_at: string;
  last_customer_message_at: string | null;
  last_staff_message_at: string | null;
  last_customer_message: string | null;
  last_customer_via: SupportUnprovenVia | null;
  first_response_due_at: string | null;
  first_response_at: string | null;
  response_due_at: string | null;
  refund_request_id: string | null;
  refund_amount_cents: string | number | null;
  refund_currency: string | null;
  refund_status: string | null;
  engineering_escalated: boolean;
  version: number;
}

interface CaseDetailRow extends CaseRow {
  handover: unknown;
  assigned_at: string | null;
  reopened_count: number;
  reopened_at: string | null;
  resolved_at: string | null;
  closed_at: string | null;
  diagnostics: SupportDiagnostics | null;
}

/**
 * The columns of an inbox row. The latest customer message and the pending refund
 * are lateral reads so the list stays one statement.
 */
const CASE_SELECT = `
  t.id, s.reference_id, t.handoff_session_id, t.subject, t.user_id,
  p.display_name as customer_display_name,
  coalesce(nullif(t.email, ''), s.contact_email, p.email) as email, p.email as account_email,
  (t.user_id is null or s.id is null
    or (s.owner_user_id is not null and ${accountOpenedSql('t', 's.id')})) as is_sender,
  coalesce(t.product_surface, s.product_surface) as product_surface, t.category, t.priority,
  t.status, t.waiting_on, s.handler,
  t.assigned_to_user_id,
  coalesce(ap.display_name, ap.email) as assignee_name,
  t.escalation_reason, t.tags, t.created_at, t.updated_at,
  t.last_customer_message_at, t.last_staff_message_at,
  lm.body as last_customer_message, lm.via as last_customer_via,
  t.first_response_due_at, t.first_response_at, t.response_due_at,
  rr.id as refund_request_id,
  coalesce(rr.assessed_refund_cents, rr.charge_amount_cents) as refund_amount_cents,
  rr.charge_currency as refund_currency, rr.status as refund_status,
  ${OPEN_ENGINEERING_ESCALATION} as engineering_escalated,
  t.version`;

const CASE_FROM = `
  from public.support_tickets t
  left join public.support_handoff_sessions s on s.id = t.handoff_session_id
  left join public.profiles p on p.id = t.user_id
  left join public.profiles ap on ap.id = t.assigned_to_user_id
  left join lateral (
    select m.body, ${deskViaSql('m')} as via from public.support_handoff_messages m
     where m.session_id = t.handoff_session_id and m.author = 'user'
     order by m.seq desc limit 1
  ) lm on true
  left join lateral (
    select r.id, r.assessed_refund_cents, r.charge_amount_cents, r.charge_currency, r.status
      from public.billing_refund_requests r
     where r.status = 'pending'
       and (r.support_ticket_id = t.id
            or (t.handoff_session_id is not null and r.support_session_id = t.handoff_session_id))
     order by r.created_at desc limit 1
  ) rr on true`;

function preview(text: string | null): string | null {
  if (!text) return null;
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length <= LAST_MESSAGE_PREVIEW_CHARS
    ? flat
    : `${flat.slice(0, LAST_MESSAGE_PREVIEW_CHARS - 1)}…`;
}

function iso(value: string | Date | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toCaseRow(
  row: CaseRow,
  canSeeEmail: boolean,
  plans: ReadonlyMap<string, string | null>,
): SupportDeskCaseRow {
  return {
    ticketId: row.id,
    reference: row.reference_id ?? row.id,
    conversationId: row.handoff_session_id,
    title: row.subject,
    customer: toCustomer(row, canSeeEmail, plans),
    productSurface: row.product_surface,
    category: row.category,
    priority: row.priority,
    status: row.status,
    waitingOn: row.waiting_on,
    handler: row.handler ?? 'human',
    assignee: row.assigned_to_user_id
      ? {
          userId: row.assigned_to_user_id,
          displayName: row.assignee_name ?? 'Support specialist',
        }
      : null,
    escalationReason: row.escalation_reason,
    tags: row.tags ?? [],
    createdAt: iso(row.created_at) as string,
    updatedAt: iso(row.updated_at) as string,
    lastCustomerMessageAt: iso(row.last_customer_message_at),
    lastStaffMessageAt: iso(row.last_staff_message_at),
    lastCustomerMessagePreview: preview(row.last_customer_message),
    lastCustomerMessageVia: row.last_customer_via,
    firstResponseDueAt: iso(row.first_response_due_at),
    firstResponseAt: iso(row.first_response_at),
    responseDueAt: iso(row.response_due_at),
    pendingRefund: row.refund_request_id
      ? {
          requestId: row.refund_request_id,
          amountMinor: Number(row.refund_amount_cents ?? 0),
          currency: row.refund_currency ?? 'usd',
          status: row.refund_status ?? 'pending',
        }
      : null,
    openEngineeringEscalation: row.engineering_escalated,
    version: row.version,
  };
}

// --- Inbox ------------------------------------------------------------------------

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class InvalidDeskCursorError extends Error {
  constructor() {
    super('The inbox cursor is not valid');
    this.name = 'InvalidDeskCursorError';
  }
}

/** The cursor of the list of all conversations, which pages on a time rather than a work key. */
export function decodeConversationCursor(cursor: string | undefined): KeysetCursor | null {
  if (!cursor) return null;
  const decoded = readInstantCursor(cursor);
  if (!decoded) throw new InvalidDeskCursorError();
  return decoded;
}

/** An inbox cursor: the sort key and id of the last row returned. Refuses what it did not issue. */
export function decodeDeskCursor(cursor: string | undefined): KeysetCursor | null {
  if (!cursor) return null;
  const decoded = decodeKeysetCursor(cursor);
  if (!decoded || !UUID_PATTERN.test(decoded.id) || decoded.sortValue.length > 120) {
    throw new InvalidDeskCursorError();
  }
  return decoded;
}

export { encodeKeysetCursor as encodeDeskCursor };

function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (match) => `\\${match}`);
}

/**
 * Filter clauses from the query, with their parameters numbered after `$1` (the
 * viewer). Search matches a reference, a case id, an account id, the contact email, the
 * account's email or the subject; never message text, so a search cannot read a thread.
 */
function filterClauses(
  query: SupportDeskInboxQuery,
  viewerId: string,
): { clauses: string[]; params: unknown[] } {
  const params: unknown[] = [viewerId];
  const clauses: string[] = [];
  const bind = (value: unknown): string => {
    params.push(value);
    return `$${params.length}`;
  };

  if (query.status) clauses.push(`t.status = ${bind(query.status)}`);
  if (query.category) clauses.push(`t.category = ${bind(query.category)}`);
  if (query.priority) clauses.push(`t.priority = ${bind(query.priority)}`);
  if (query.assignee === 'me') clauses.push('t.assigned_to_user_id = $1');
  else if (query.assignee === 'none') clauses.push('t.assigned_to_user_id is null');
  else if (query.assignee) clauses.push(`t.assigned_to_user_id = ${bind(query.assignee)}`);
  if (query.refund === 'pending') clauses.push(PENDING_REFUND);
  else if (query.refund === 'none') clauses.push(`not ${PENDING_REFUND}`);
  else if (query.refund === 'any') {
    clauses.push(`(t.escalation_reason = 'refund_review' or exists (
      select 1 from public.billing_refund_requests r2
       where r2.support_ticket_id = t.id
          or (t.handoff_session_id is not null and r2.support_session_id = t.handoff_session_id)))`);
  }
  if (query.createdFrom) clauses.push(`t.created_at >= ${bind(query.createdFrom)}::timestamptz`);
  if (query.createdTo) clauses.push(`t.created_at < ${bind(query.createdTo)}::timestamptz`);

  const q = query.q?.trim();
  if (q) {
    const exact = bind(q);
    const like = bind(`%${escapeLike(q.toLowerCase())}%`);
    const parts = [
      `upper(s.reference_id) = upper(${exact})`,
      `t.user_id = ${exact}`,
      `lower(t.email) like ${like} escape '\\'`,
      `lower(s.contact_email) like ${like} escape '\\'`,
      // A case about an account can hold another address, the one its sender gave.
      `exists (select 1 from public.profiles about
                where about.id = t.user_id and lower(about.email) like ${like} escape '\\')`,
      `lower(t.subject) like ${like} escape '\\'`,
      `upper(s.reference_id) like upper(${like}) escape '\\'`,
    ];
    if (UUID_PATTERN.test(q)) parts.push(`t.id = ${exact}::uuid`);
    clauses.push(`(${parts.join(' or ')})`);
  }
  return { clauses, params };
}

export async function listDeskInbox(
  db: Db,
  input: {
    viewerId: string;
    canSeeEmail: boolean;
    query: SupportDeskInboxQuery;
  },
): Promise<{
  cases: SupportDeskCaseRow[];
  nextCursor: string | null;
  counts: Record<SupportDeskView, number>;
}> {
  const view = input.query.view;
  const cursor = decodeDeskCursor(input.query.cursor);
  const { clauses, params } = filterClauses(input.query, input.viewerId);
  const filters = clauses.length > 0 ? `and ${clauses.join(' and ')}` : '';
  const ascending = DESK_VIEW_ORDER[view] === 'work';
  const sortKey = ascending ? WORK_SORT_KEY : RECENT_SORT_KEY;
  const direction = ascending ? 'asc' : 'desc';

  const listParams: unknown[] = [...params];
  let after = '';
  if (cursor) {
    listParams.push(cursor.sortValue, cursor.id);
    after = `and (${sortKey}, t.id) ${ascending ? '>' : '<'} ($${listParams.length - 1}::text, $${listParams.length}::uuid)`;
  }
  listParams.push(SUPPORT_DESK_PAGE_SIZE + 1);

  const [rows, countRows] = await Promise.all([
    db.query<CaseRow & { sort_key: string }>(
      `select ${CASE_SELECT}, ${sortKey} as sort_key
         ${CASE_FROM}
        where $1::text is not null and ${DESK_VIEW_PREDICATES[view]} ${filters} ${after}
        order by sort_key ${direction}, t.id ${direction}
        limit $${listParams.length}`,
      listParams,
    ),
    db.query<Record<SupportDeskView, string | number>>(
      `select ${SUPPORT_DESK_VIEWS.map(
        (name) => `count(*) filter (where ${DESK_VIEW_PREDICATES[name]}) as "${name}"`,
      ).join(',\n')}
         from public.support_tickets t
         left join public.support_handoff_sessions s on s.id = t.handoff_session_id
        where $1::text is not null ${filters}`,
      params,
    ),
  ]);

  const counts = Object.fromEntries(
    SUPPORT_DESK_VIEWS.map((name) => [name, Number(countRows[0]?.[name] ?? 0)]),
  ) as Record<SupportDeskView, number>;
  const page = buildPage(rows, SUPPORT_DESK_PAGE_SIZE, (row) => ({
    sortValue: row.sort_key,
    id: row.id,
  }));
  const plans = await entitledPlanLabels(page.items.map((row) => row.user_id));
  return {
    cases: page.items.map((row) => toCaseRow(row, input.canSeeEmail, plans)),
    nextCursor: page.nextCursor,
    counts,
  };
}

// --- One case ---------------------------------------------------------------------

export async function readDeskCase(
  db: Db,
  ticketId: string,
  canSeeEmail: boolean,
): Promise<SupportDeskCase | null> {
  const rows = await db.query<CaseDetailRow>(
    `select ${CASE_SELECT}, t.handover, t.assigned_at, t.reopened_count, t.reopened_at,
            t.resolved_at, t.closed_at, t.diagnostics
       ${CASE_FROM}
      where t.id = $1`,
    [ticketId],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    ...toCaseRow(row, canSeeEmail, await entitledPlanLabels([row.user_id])),
    handover: readHandover(row.handover),
    assignedAt: iso(row.assigned_at),
    reopenedCount: row.reopened_count,
    reopenedAt: iso(row.reopened_at),
    resolvedAt: iso(row.resolved_at),
    closedAt: iso(row.closed_at),
    diagnostics: row.diagnostics,
  };
}

interface ConversationRow {
  id: string;
  status: string;
  handler: SupportDeskConversationView['handler'];
  handler_changed_at: string | null;
  resolution: SupportDeskConversationView['resolution'];
  visitor: boolean;
  surface: string;
  created_at: string;
  last_activity_at: string;
  message_seq: string | number;
}

export async function readDeskConversation(
  db: Db,
  conversationId: string,
): Promise<SupportDeskConversationView | null> {
  const rows = await db.query<ConversationRow>(
    `select id, status, handler, handler_changed_at, resolution, owner_user_id is null as visitor,
            surface, created_at, last_activity_at, message_seq
       from public.support_handoff_sessions
      where id = $1`,
    [conversationId],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    status: row.status === 'closed' ? 'closed' : 'active',
    handler: row.handler,
    handlerChangedAt: iso(row.handler_changed_at),
    resolution: row.resolution,
    visitor: row.visitor,
    surface: row.surface,
    createdAt: iso(row.created_at) as string,
    lastActivityAt: iso(row.last_activity_at) as string,
    messageSeq: Number(row.message_seq),
  };
}

function personName(name: string | null, email: string | null): string {
  return name?.trim() || email?.trim() || 'Support specialist';
}

export async function listDeskNotes(db: Db, ticketId: string): Promise<SupportCaseNote[]> {
  const rows = await db.query<{
    id: string;
    author_user_id: string;
    display_name: string | null;
    email: string | null;
    body: string;
    created_at: string;
  }>(
    `select n.id, n.author_user_id, p.display_name, p.email, n.body, n.created_at
       from public.support_ticket_notes n
       left join public.profiles p on p.id = n.author_user_id
      where n.ticket_id = $1
      order by n.created_at asc, n.id asc`,
    [ticketId],
  );
  return rows.map((row) => ({
    id: row.id,
    author: { userId: row.author_user_id, displayName: personName(row.display_name, row.email) },
    body: row.body,
    createdAt: iso(row.created_at) as string,
  }));
}

/**
 * What a visitor did names no account. Once their conversation belongs to one, that is said of
 * it, so the history does not read as the account's.
 */
export async function listDeskEvents(db: Db, ticketId: string): Promise<SupportCaseEvent[]> {
  const rows = await db.query<{
    id: string;
    actor_kind: SupportCaseEvent['actorKind'];
    actor_user_id: string | null;
    display_name: string | null;
    email: string | null;
    event_type: string;
    detail: Record<string, unknown>;
    created_at: string;
  }>(
    `select e.id, e.actor_kind, e.actor_user_id, p.display_name, p.email, e.event_type,
            case when e.actor_kind = 'customer' and e.actor_user_id is null
                  and not e.detail ? 'via'
                  and exists (select 1 from public.support_tickets t
                                join public.support_handoff_messages claim
                                  on claim.session_id = t.handoff_session_id
                               where t.id = e.ticket_id
                                 and claim.event_type = 'conversation_claimed')
                 then e.detail || '{"via":"signed_out"}'::jsonb
                 else e.detail end as detail, e.created_at
       from public.support_ticket_events e
       left join public.profiles p on p.id = e.actor_user_id
      where e.ticket_id = $1
      order by e.created_at asc, e.id asc`,
    [ticketId],
  );
  return rows.map((row) => ({
    id: row.id,
    actorKind: row.actor_kind,
    actor:
      row.actor_kind === 'staff' && row.actor_user_id
        ? { userId: row.actor_user_id, displayName: personName(row.display_name, row.email) }
        : null,
    eventType: row.event_type,
    detail: row.detail ?? {},
    createdAt: iso(row.created_at) as string,
  }));
}

export async function listDeskToolRuns(
  db: Db,
  conversationId: string,
): Promise<SupportToolRunView[]> {
  const rows = await db.query<{
    id: string;
    tool: string;
    kind: SupportToolRunView['kind'];
    actor_kind: SupportToolRunView['actorKind'];
    status: SupportToolRunView['status'];
    summary: string;
    findings: Record<string, unknown>;
    error_code: string | null;
    started_at: string;
    finished_at: string | null;
  }>(
    `select id, tool, kind, actor_kind, status, summary, findings, error_code, started_at,
            finished_at
       from public.support_tool_runs
      where session_id = $1
      order by started_at asc, id asc`,
    [conversationId],
  );
  return rows.map((row) => ({
    id: row.id,
    tool: row.tool,
    kind: row.kind,
    actorKind: row.actor_kind,
    status: row.status,
    summary: row.summary,
    findings: row.findings ?? {},
    errorCode: row.error_code,
    startedAt: iso(row.started_at) as string,
    finishedAt: iso(row.finished_at),
  }));
}

export async function listDeskRefundRequests(
  db: Db,
  input: { ticketId: string; conversationId: string },
): Promise<SupportRefundRequestSummary[]> {
  const rows = await db.query<{
    id: string;
    status: SupportRefundRequestSummary['status'];
    charge_kind: SupportRefundRequestSummary['chargeKind'];
    charge_amount_cents: string | number;
    charge_currency: string;
    assessment: SupportRefundRequestSummary['assessment'];
    assessed_refund_cents: string | number | null;
    refund_amount_cents: string | number | null;
    requested_via: SupportRefundRequestSummary['requestedVia'];
    created_at: string;
    decided_at: string | null;
  }>(
    `select id, status, charge_kind, charge_amount_cents, charge_currency, assessment,
            assessed_refund_cents, refund_amount_cents, requested_via, created_at, decided_at
       from public.billing_refund_requests
      where support_ticket_id = $1 or support_session_id = $2
      order by created_at desc`,
    [input.ticketId, input.conversationId],
  );
  const toNumber = (value: string | number | null): number | null =>
    value === null ? null : Number(value);
  return rows.map((row) => ({
    id: row.id,
    status: row.status,
    chargeKind: row.charge_kind,
    chargeAmountCents: Number(row.charge_amount_cents),
    currency: row.charge_currency,
    assessment: row.assessment,
    assessedRefundCents: toNumber(row.assessed_refund_cents),
    refundAmountCents: toNumber(row.refund_amount_cents),
    requestedVia: row.requested_via,
    createdAt: iso(row.created_at) as string,
    decidedAt: iso(row.decided_at),
  }));
}

export async function listDeskEngineeringEscalations(
  db: Db,
  ticketId: string,
): Promise<TicketEscalation[]> {
  const rows = await db.query<{
    id: string;
    ticket_id: string;
    reference_id: string;
    severity: TicketEscalation['severity'];
    summary: string;
    escalated_by_user_id: string;
    tracker: TicketEscalation['tracker'];
    paged_at: string | null;
    page_outcome: TicketEscalation['pageOutcome'];
    responders: string[] | null;
    resolved_at: string | null;
    created_at: string;
  }>(
    `select id, ticket_id, reference_id, severity, summary, escalated_by_user_id, tracker,
            paged_at, page_outcome, responders, resolved_at, created_at
       from public.support_ticket_escalations
      where ticket_id = $1
      order by created_at desc`,
    [ticketId],
  );
  return rows.map((row) => ({
    id: row.id,
    ticketId: row.ticket_id,
    referenceId: row.reference_id,
    severity: row.severity,
    summary: row.summary,
    escalatedByUserId: row.escalated_by_user_id,
    tracker: row.tracker,
    pagedAt: iso(row.paged_at),
    pageOutcome: row.page_outcome,
    responders: row.responders ?? [],
    resolvedAt: iso(row.resolved_at),
    createdAt: iso(row.created_at) as string,
  }));
}

export async function listPreviousCases(
  db: Db,
  input: { userId: string; excludeTicketId: string },
): Promise<
  {
    ticketId: string;
    reference: string;
    title: string;
    status: SupportDeskCase['status'];
    createdAt: string;
  }[]
> {
  const rows = await db.query<{
    id: string;
    reference_id: string | null;
    subject: string;
    status: SupportDeskCase['status'];
    created_at: string;
  }>(
    `select t.id, s.reference_id, t.subject, t.status, t.created_at
       from public.support_tickets t
       left join public.support_handoff_sessions s on s.id = t.handoff_session_id
      where t.user_id = $1 and t.id <> $2
      order by t.created_at desc
      limit 10`,
    [input.userId, input.excludeTicketId],
  );
  return rows.map((row) => ({
    ticketId: row.id,
    reference: row.reference_id ?? row.id,
    title: row.subject,
    status: row.status,
    createdAt: iso(row.created_at) as string,
  }));
}

/**
 * Who a case may be assigned to: every account holding the Support role now, and the
 * platform operators. The same list is the check on an assignment, so a case cannot
 * be given to someone who cannot open it.
 */
export async function listAssignableStaff(db: Db): Promise<SupportDeskPerson[]> {
  const operatorIds = parsePlatformAdminIds(process.env[PLATFORM_ADMIN_ENV_VAR]);
  const rows = await db.query<{ id: string; display_name: string | null; email: string | null }>(
    `select p.id, p.display_name, p.email
       from public.profiles p
      where p.id in (
              select r.user_id from public.staff_roles r
               where r.role = 'support' and r.revoked_at is null)
         or p.id = any($1::text[])
      order by coalesce(p.display_name, p.email, p.id)`,
    [operatorIds],
  );
  // The same live checks the staff routes apply on every request: a role holding
  // tickets.manage (or the CEO), an active account, and for staff a verified company
  // email with two-factor on. A check that cannot be read leaves that person out.
  const eligible = await Promise.all(
    rows.map(async (row) => {
      try {
        const staff = await resolveStaffContext(row.id, row.id);
        if (!staff) return false;
        if (staff.kind === 'staff' && !roleHasCapability(staff.role, 'tickets.manage'))
          return false;
        return (await readAccountStatus(row.id)) === 'active';
      } catch {
        return false;
      }
    }),
  );
  return rows
    .filter((_, index) => eligible[index])
    .map((row) => ({
      userId: row.id,
      displayName: personName(row.display_name, row.email),
    }));
}

// --- Conversations -----------------------------------------------------------------

/**
 * What `supportConversationStatus` reads as active, unless its case is finished: closing a case
 * leaves the conversation open for the customer to write again, and nobody answers it until then.
 */
const OPEN_CONVERSATION_SQL = `(s.status in ('active', 'waiting', 'connected')
  and coalesce(t.status, '') not in (${FINISHED_TICKET_STATUSES.map((status) => `'${status}'`).join(', ')}))`;

const CONVERSATION_STATE_SQL: Record<SupportConversationListState, string> = {
  active: OPEN_CONVERSATION_SQL,
  finished: `not (${OPEN_CONVERSATION_SQL})`,
  all: 'true',
};

/**
 * Support conversations, newest activity first, whoever answers them and whether or not
 * they became a case. Only the preview of the latest message is read, never the thread.
 */
export async function listStaffConversations(
  db: Db,
  input: {
    state: SupportConversationListState;
    handler: SupportStaffLiveConversationEntry['handler'] | undefined;
    canSeeEmail: boolean;
    limit: number;
    cursor: KeysetCursor | null;
  },
): Promise<(SupportStaffLiveConversationEntry & { sortKey: string })[]> {
  const rows = await db.query<
    CustomerRow & {
      id: string;
      reference_id: string;
      title: string | null;
      handler: SupportStaffLiveConversationEntry['handler'];
      open: boolean;
      ticket_id: string | null;
      last_body: string | null;
      last_author: SupportStaffLiveConversationEntry['lastMessageAuthor'];
      last_via: SupportUnprovenVia | null;
      last_activity_at: string;
      sort_key: string;
      message_seq: string | number;
    }
  >(
    `select s.id, s.reference_id, s.title, s.handler, ${OPEN_CONVERSATION_SQL} as open,
            s.owner_user_id as user_id,
            p.display_name as customer_display_name, coalesce(s.contact_email, p.email) as email,
            p.email as account_email,
            (s.owner_user_id is null or ${accountOpenedSql('t', 's.id')}) as is_sender,
            t.id as ticket_id, lm.body as last_body, lm.author as last_author, lm.via as last_via,
            s.last_activity_at, s.message_seq,
            to_char(s.last_activity_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as sort_key
       from public.support_handoff_sessions s
       left join public.profiles p on p.id = s.owner_user_id
       left join public.support_tickets t on t.handoff_session_id = s.id
       left join lateral (
         select m.body, m.author, ${deskViaSql('m')} as via
           from public.support_handoff_messages m
          where m.session_id = s.id and m.kind = 'message'
          order by m.seq desc limit 1
       ) lm on true
      where ${CONVERSATION_STATE_SQL[input.state]}
        and ($1::text is null or s.handler = $1)
        and ($3::timestamptz is null
             or (s.last_activity_at, s.id) < ($3::timestamptz, $4::uuid))
      order by s.last_activity_at desc, s.id desc
      limit $2`,
    [input.handler ?? null, input.limit, input.cursor?.sortValue ?? null, input.cursor?.id ?? null],
  );
  const plans = await entitledPlanLabels(rows.map((row) => row.user_id));
  return rows.map((row) => ({
    conversationId: row.id,
    referenceId: row.reference_id,
    title: row.title,
    handler: row.handler,
    status: row.open ? 'active' : 'closed',
    customer: toCustomer(row, input.canSeeEmail, plans),
    ticketId: row.ticket_id,
    lastMessagePreview: preview(row.last_body),
    lastMessageAuthor: row.last_author,
    lastMessageVia: row.last_via,
    lastActivityAt: iso(row.last_activity_at) as string,
    lastSeq: Number(row.message_seq),
    sortKey: row.sort_key,
  }));
}
