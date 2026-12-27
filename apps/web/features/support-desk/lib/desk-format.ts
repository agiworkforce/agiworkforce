import { formatPaymentAmount } from '@/lib/billing/refund-requests';
import type {
  SupportCaseEvent,
  SupportDeskCaseDetail,
  SupportDeskCaseRow,
  SupportDeskCustomer,
  SupportDeskView,
  SupportHandler,
  SupportStaffLiveConversationEntry,
  SupportUnprovenVia,
} from '@agiworkforce/cloud-contracts/support';

export const DESK_VIEW_LABEL: Readonly<Record<SupportDeskView, string>> = {
  all_open: 'All open',
  new: 'New',
  unassigned: 'Unassigned',
  mine: 'Assigned to me',
  waiting_support: 'Waiting for support',
  waiting_customer: 'Waiting for customer',
  escalated: 'Escalated to engineering',
  refund_review: 'Refund review',
  overdue: 'Overdue',
  resolved: 'Resolved',
  closed: 'Closed',
};

/** The rail's order: work first, then the finished views. */
export const DESK_VIEW_ORDER: readonly SupportDeskView[] = [
  'all_open',
  'mine',
  'unassigned',
  'new',
  'overdue',
  'waiting_support',
  'waiting_customer',
  'refund_review',
  'escalated',
  'resolved',
  'closed',
];

export const HANDLER_LABEL: Readonly<Record<SupportHandler, string>> = {
  ai: 'Assistant answering',
  human_requested: 'Waiting for a person',
  human: 'Specialist answering',
};

/** What stands in place of the customer on words nobody signed in wrote. */
export const UNPROVEN_LABEL: Readonly<Record<SupportUnprovenVia, string>> = {
  access_link: 'Sent from an email link',
  signed_out: 'Sent while signed out, not verified',
};

/** Who wrote a `user` message: the customer only when somebody signed in to the account did. */
export function writerName(via: SupportUnprovenVia | null, visitor: boolean): string {
  if (via) return 'Someone not signed in';
  return visitor ? 'Visitor' : 'Customer';
}

/** Who wrote last on a case, inside or at the start of a sentence about them. */
export function lastWriter(detail: SupportDeskCaseDetail, article: 'the' | 'The'): string {
  const via = detail.case.lastCustomerMessageVia;
  if (via) return article === 'The' ? 'Someone not signed in' : 'someone not signed in';
  return `${article} ${writerName(null, detail.conversation.visitor).toLowerCase()}`;
}

/** The account's name, or that the case is only about it when somebody else opened it. */
export function nameOrAbout(customer: SupportDeskCustomer, name: string): string {
  return customer.isSender ? name : `About ${name}`;
}

export function conversationCustomer(entry: SupportStaffLiveConversationEntry): string {
  const { displayName, email, userId } = entry.customer;
  return nameOrAbout(
    entry.customer,
    displayName ?? email ?? (userId ? 'Signed-in customer' : 'Visitor'),
  );
}

export function conversationSpeaker(entry: SupportStaffLiveConversationEntry): string {
  switch (entry.lastMessageAuthor) {
    case 'user':
      return entry.lastMessageVia
        ? UNPROVEN_LABEL[entry.lastMessageVia]
        : writerName(null, entry.customer.userId === null);
    case 'agent':
      return 'Specialist';
    default:
      return 'Assistant';
  }
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** "45 min", "3 h 20 min", "2 d 4 h". */
export function formatDuration(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / MINUTE));
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 24 * 60) {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest > 0 && hours < 10 ? `${hours} h ${rest} min` : `${hours} h`;
  }
  const hours = Math.round(ms / HOUR);
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return rest > 0 ? `${days} d ${rest} h` : `${days} d`;
}

export function formatAgo(iso: string | null, now: number): string {
  if (!iso) return '';
  const delta = now - Date.parse(iso);
  if (!Number.isFinite(delta)) return '';
  if (delta < MINUTE) return 'just now';
  return `${formatDuration(delta)} ago`;
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export type SlaState =
  | { kind: 'none'; text: string }
  | { kind: 'due'; text: string; soon: boolean }
  | { kind: 'overdue'; text: string };

/** Within this much of the deadline a case is shown as due soon. */
export const DUE_SOON_MS = 4 * HOUR;

/** What the response clock says for a case, from its stored deadline. */
export function slaState(
  row: Pick<SupportDeskCaseRow, 'waitingOn' | 'responseDueAt' | 'status'>,
  now: number,
): SlaState {
  if (row.status === 'resolved' || row.status === 'closed') return { kind: 'none', text: '' };
  if (row.waitingOn === 'customer') return { kind: 'none', text: 'Waiting for the customer' };
  if (row.waitingOn !== 'support' || !row.responseDueAt)
    return { kind: 'none', text: 'No deadline' };
  const delta = Date.parse(row.responseDueAt) - now;
  if (!Number.isFinite(delta)) return { kind: 'none', text: 'No deadline' };
  if (delta <= 0) return { kind: 'overdue', text: `Overdue by ${formatDuration(-delta)}` };
  return { kind: 'due', text: `Reply due in ${formatDuration(delta)}`, soon: delta <= DUE_SOON_MS };
}

/** An amount in the currency's minor units, with its own number of decimals. */
export function formatMoney(amountMinor: number, currency: string): string {
  return formatPaymentAmount(amountMinor, currency);
}

const EVENT_LABEL: Readonly<Record<string, string>> = {
  case_opened: 'Case opened',
  case_reopened: 'Case reopened',
  case_escalated_again: 'Customer asked for a person again',
  case_assigned: 'Assignment changed',
  case_status_changed: 'Status changed',
  priority_changed: 'Priority changed',
  category_changed: 'Category changed',
  tags_changed: 'Tags changed',
  handler_changed: 'Who answers changed',
  staff_replied: 'Public reply sent',
  note_added: 'Internal note added',
  customer_replied: 'Customer replied',
  refund_update: 'Refund update',
  refund_decided: 'Refund decided',
  sla_breached: 'Response deadline passed',
};

/** The same lines when it was not somebody signed in to the account. */
const NOT_THE_CUSTOMER_LABEL: Readonly<Record<string, string>> = {
  case_escalated_again: 'Asked for a person again',
  customer_replied: 'Reply received',
};

const ACTOR_LABEL: Readonly<Record<Exclude<SupportCaseEvent['actorKind'], 'customer'>, string>> = {
  ai: 'Assistant',
  staff: 'Support',
  system: 'System',
};

/** A history line and who it names. One from before unproven words were marked is told by its case. */
export function caseEventText(
  event: SupportCaseEvent,
  opened: { isSender: boolean; visitor: boolean },
): { label: string; actor: string } {
  const label = EVENT_LABEL[event.eventType] ?? event.eventType.replace(/_/g, ' ');
  const notTheCustomer = NOT_THE_CUSTOMER_LABEL[event.eventType] ?? label;
  if (event.actor) return { label: notTheCustomer, actor: event.actor.displayName };
  if (event.actorKind !== 'customer') {
    return { label: notTheCustomer, actor: ACTOR_LABEL[event.actorKind] };
  }
  const unproven =
    typeof event.detail['via'] === 'string' ||
    (event.eventType === 'case_opened' && !opened.isSender);
  return {
    label: unproven || opened.visitor ? notTheCustomer : label,
    actor: unproven ? 'Someone not signed in' : writerName(null, opened.visitor),
  };
}
