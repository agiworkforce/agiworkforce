import type { SupportDeskView, TicketStatus } from '@agiworkforce/cloud-contracts/support';

/**
 * The desk's inbox views as SQL predicates over real columns. Each runs against
 * `support_tickets t` with `$1` bound to the viewing staff member's id (every query
 * names `$1` so its type is known even when the view does not use it), and the
 * counts query uses the same text, so a view's count and its list cannot disagree.
 */

export const ACTIVE_CASE_STATUSES: readonly TicketStatus[] = [
  'open',
  'in_progress',
  'awaiting_customer',
];

const ACTIVE = `t.status in ('open', 'in_progress', 'awaiting_customer')`;

const OPEN_ENGINEERING_ESCALATION = `exists (
  select 1 from public.support_ticket_escalations e
   where e.ticket_id = t.id and e.resolved_at is null)`;

/** A pending refund request that names this case or its conversation. */
export const PENDING_REFUND = `exists (
  select 1 from public.billing_refund_requests r
   where r.status = 'pending'
     and (r.support_ticket_id = t.id
          or (t.handoff_session_id is not null and r.support_session_id = t.handoff_session_id)))`;

export const OVERDUE = `(${ACTIVE} and t.waiting_on = 'support' and t.response_due_at is not null
  and t.response_due_at < now())`;

export const DESK_VIEW_PREDICATES: Readonly<Record<SupportDeskView, string>> = {
  all_open: ACTIVE,
  new: `(t.status = 'open' and t.first_response_at is null and t.assigned_to_user_id is null)`,
  unassigned: `(${ACTIVE} and t.assigned_to_user_id is null)`,
  mine: `(${ACTIVE} and t.assigned_to_user_id = $1::text)`,
  waiting_support: `(${ACTIVE} and t.waiting_on = 'support')`,
  waiting_customer: `(${ACTIVE} and t.waiting_on = 'customer')`,
  escalated: `(${ACTIVE} and ${OPEN_ENGINEERING_ESCALATION})`,
  refund_review: `(${ACTIVE} and (t.escalation_reason = 'refund_review' or ${PENDING_REFUND}))`,
  overdue: OVERDUE,
  resolved: `t.status = 'resolved'`,
  closed: `t.status = 'closed'`,
};

/**
 * Work views put the case that is due soonest first; the finished views put the
 * most recently changed first.
 */
export const DESK_VIEW_ORDER: Readonly<Record<SupportDeskView, string>> = {
  all_open: 'work',
  new: 'work',
  unassigned: 'work',
  mine: 'work',
  waiting_support: 'work',
  waiting_customer: 'recent',
  escalated: 'work',
  refund_review: 'work',
  overdue: 'work',
  resolved: 'recent',
  closed: 'recent',
} as const satisfies Record<SupportDeskView, 'work' | 'recent'>;

const UTC_MICROS = `'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'`;

/**
 * One sortable text per case for keyset paging: fixed-width UTC timestamps and a
 * single-digit priority rank, so comparing the text compares the order. A case with no
 * deadline sorts after every dated one.
 */
export const WORK_SORT_KEY = `concat(
  coalesce(to_char(t.response_due_at at time zone 'UTC', ${UTC_MICROS}), '9999-12-31T23:59:59.999999Z'),
  '|',
  case t.priority when 'urgent' then '0' when 'high' then '1' when 'normal' then '2' else '3' end,
  '|',
  to_char(t.created_at at time zone 'UTC', ${UTC_MICROS}))`;

export const RECENT_SORT_KEY = `to_char(t.updated_at at time zone 'UTC', ${UTC_MICROS})`;

export { OPEN_ENGINEERING_ESCALATION };
