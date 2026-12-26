import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { logger } from '@/lib/logger';

import { dispatchSupportNotifications } from '@/lib/support/notifications/dispatch';
import { STAFF_NOTIFICATION_EVENTS } from '@/lib/support/notifications/outbox';

/** How long a form waits for the alert to go out before it answers without that promise. */
const ALERT_WAIT_MS = 4_000;

async function sendAlert(
  db: Pick<DatabaseAdapter, 'query' | 'transaction'>,
  ticketId: string,
): Promise<boolean> {
  const queued = await db.query<{ id: string }>(
    `select id from public.support_notifications
      where ticket_id = $1::uuid and event_type = any($2::text[]) and status <> 'sent'`,
    [ticketId, [...STAFF_NOTIFICATION_EVENTS]],
  );
  if (queued.length > 0) {
    await dispatchSupportNotifications(db, {
      limit: queued.length,
      ids: queued.map((row) => row.id),
    });
  }
  const [latest] = await db.query<{ status: string }>(
    `select status from public.support_notifications
      where ticket_id = $1::uuid and event_type = any($2::text[])
      order by created_at desc, id desc
      limit 1`,
    [ticketId, [...STAFF_NOTIFICATION_EVENTS]],
  );
  return latest?.status === 'sent';
}

/**
 * Sends a case's staff alert now and says whether it was accepted for delivery, so a form
 * tells the customer the team was notified only when that is true. A send still running
 * after the wait answers false and finishes on its own; the row stays queued if it does not.
 */
export async function alertStaffOfCase(
  db: Pick<DatabaseAdapter, 'query' | 'transaction'>,
  ticketId: string,
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), ALERT_WAIT_MS);
  });
  try {
    return await Promise.race([
      sendAlert(db, ticketId).catch((error: unknown) => {
        logger.error({ error, ticketId }, '[support-notify] staff alert did not send');
        return false;
      }),
      late,
    ]);
  } finally {
    clearTimeout(timer);
  }
}
