import { formatPaymentAmount } from '@/lib/billing/refund-requests';
import type {
  SupportDeskCaseRow,
  SupportDeskView,
  SupportHandler,
  SupportStaffLiveConversationEntry,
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

export function conversationCustomer(entry: SupportStaffLiveConversationEntry): string {
  const { displayName, email, userId } = entry.customer;
  return displayName ?? email ?? (userId ? 'Signed-in customer' : 'Visitor');
}

export function conversationSpeaker(entry: SupportStaffLiveConversationEntry): string {
  switch (entry.lastMessageAuthor) {
    case 'user':
      return 'Customer';
    case 'agent':
      return 'Specialist';
    default:
      return 'Assistant';
  }
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "45 min", "3 h 20 min", "2 d 4 h". */
export function formatDuration(ms: number): string {
  const value = Math.max(0, ms);
  if (value < HOUR) return `${Math.max(1, Math.round(value / MINUTE))} min`;
  if (value < DAY) {
    const hours = Math.floor(value / HOUR);
    const minutes = Math.round((value % HOUR) / MINUTE);
    return minutes > 0 && hours < 10 ? `${hours} h ${minutes} min` : `${hours} h`;
  }
  const days = Math.floor(value / DAY);
  const hours = Math.round((value % DAY) / HOUR);
  return hours > 0 ? `${days} d ${hours} h` : `${days} d`;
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

export function caseEventLabel(eventType: string): string {
  return EVENT_LABEL[eventType] ?? eventType.replace(/_/g, ' ');
}
