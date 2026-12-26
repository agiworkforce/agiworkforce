import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { verifyCronRequest } from '@/lib/server/cron-auth';
import { alertOverdueContentReports } from '@/lib/server/content-report-alerts';
import { getNeonDb } from '@/lib/server/neon-db';
import { dispatchSupportNotifications } from '@/lib/support/notifications/dispatch';
import { purgeExpiredConversations } from '@/lib/support/conversation/retention';
import { recordMissedDeadlines } from '@/lib/support/sla/sweep';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * The support sweep: alerts the reviewers about content reports past their review time,
 * records response deadlines that passed (and queues the overdue alert), sends what the
 * notification outbox still holds (including failed sends under the attempt limit), then
 * applies the support retention windows. The live-wait timeout email this route used to send is
 * retired (D-2026-12-13-04): a case now waits in the desk instead of timing out.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!verifyCronRequest(request)) {
    logger.warn('Unauthorized support sweep cron request');
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Ahead of the support steps, so one of them failing cannot cost the reviewers their alert.
  const overdueContentReports = await alertOverdueContentReports();
  try {
    const db = getNeonDb();
    const deadlines = await recordMissedDeadlines(db);
    const notifications = await dispatchSupportNotifications(db, { limit: 100 });
    const purged = await purgeExpiredConversations(db);
    const summary = {
      breached: deadlines.breached,
      ...notifications,
      purged,
      overdueContentReports,
    };
    logger.info(summary, 'Support sweep completed');
    return NextResponse.json(summary);
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : String(error) },
      'Support sweep cron failed',
    );
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
