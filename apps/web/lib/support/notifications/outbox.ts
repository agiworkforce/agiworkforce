import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

/**
 * The support email outbox (`support_notifications`, 0477). A notification is a row
 * written in the same transaction as the change it reports, so a rolled-back change
 * never mails anyone; the dedupe key makes a retried request or a repeated event one
 * row and therefore one email. Delivery is separate (`dispatch.ts`).
 */

export const CUSTOMER_NOTIFICATION_EVENTS = [
  'staff_reply',
  'information_requested',
  'case_resolved',
  'refund_update',
] as const;

export const STAFF_NOTIFICATION_EVENTS = [
  'staff_case_opened',
  /** The customer wrote, reopened the case or asked for a person again after support last acted. */
  'staff_customer_waiting',
  'staff_case_overdue',
] as const;

export type CustomerNotificationEvent = (typeof CUSTOMER_NOTIFICATION_EVENTS)[number];
export type StaffNotificationEvent = (typeof STAFF_NOTIFICATION_EVENTS)[number];
export type SupportNotificationEvent = CustomerNotificationEvent | StaffNotificationEvent;

export function isStaffNotificationEvent(value: string): value is StaffNotificationEvent {
  return (STAFF_NOTIFICATION_EVENTS as readonly string[]).includes(value);
}

export function isSupportNotificationEvent(value: string): value is SupportNotificationEvent {
  return (
    isStaffNotificationEvent(value) ||
    (CUSTOMER_NOTIFICATION_EVENTS as readonly string[]).includes(value)
  );
}

export interface QueueSupportNotificationInput {
  conversationId: string;
  ticketId: string | null;
  eventType: SupportNotificationEvent;
  /** One email per key, ever: name the thing being reported (a message seq, a case version). */
  dedupeKey: string;
}

/** Returns false when the key was already queued, so nothing new will be sent. */
export async function queueSupportNotification(
  tx: Pick<DatabaseAdapter, 'query'>,
  input: QueueSupportNotificationInput,
): Promise<boolean> {
  const rows = await tx.query<{ id: string }>(
    `insert into public.support_notifications (session_id, ticket_id, channel, event_type, dedupe_key)
     values ($1, $2, 'email', $3, $4)
     on conflict (dedupe_key) do nothing
     returning id`,
    [input.conversationId, input.ticketId, input.eventType, input.dedupeKey],
  );
  return rows.length > 0;
}
