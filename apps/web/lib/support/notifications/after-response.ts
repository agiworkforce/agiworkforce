import 'server-only';

import { after } from 'next/server';

import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';

import { dispatchSupportNotifications } from './dispatch';

/**
 * Sends what a request queued in the support outbox once its response has gone out,
 * so a customer or a specialist never waits on the email provider. Call it from any
 * route whose transaction queued a notification (a desk write, an escalation, a
 * refund decision); the daily sweep retries anything left.
 */
export function dispatchSupportNotificationsAfterResponse(): void {
  after(async () => {
    try {
      await dispatchSupportNotifications(getNeonDb(), { limit: 10 });
    } catch (error) {
      logger.error({ error }, '[support-notify] dispatch after response failed');
    }
  });
}
