import 'server-only';

import type { NextRequest } from 'next/server';

import { logger } from '@/lib/logger';
import { checkRateLimit } from '@/lib/rate-limit';

import { notifyTeamOfBugReport, type BugReportEmailInput } from './escalation-email';

export const BUG_REPORT_EMAIL_GLOBAL_BUCKET = 'bug-report-email:all-reporters';

type MailRefusal = 'reporter' | 'global' | 'limiter-unavailable';

/**
 * Mails a stored bug report only when the reporter's hourly bucket and the
 * bucket every reporter shares both allow it. The reporter's bucket goes first
 * so a capped account spends nothing from the shared one. The shared ceiling
 * fails closed: a refusal, a thrown limiter, and any answer the shared store did
 * not count (no limiter, an exhausted store quota, a fail-open pass) send no
 * mail. The report itself is already stored, so nothing is lost.
 */
export async function mailBugReportWithinLimits(
  request: NextRequest,
  report: BugReportEmailInput,
): Promise<boolean> {
  let refusal: MailRefusal;
  try {
    const reporter = await checkRateLimit(request, 'bug-report-email', `user:${report.userId}`);
    if (!reporter.success) {
      refusal = 'reporter';
    } else {
      const global = await checkRateLimit(
        request,
        'bug-report-email-global',
        BUG_REPORT_EMAIL_GLOBAL_BUCKET,
      );
      if (global.success && global.countedBySharedStore === true) {
        return await notifyTeamOfBugReport(report);
      }
      refusal = global.success ? 'limiter-unavailable' : 'global';
    }
  } catch (error) {
    logger.warn({ userId: report.userId, error }, '[feedback] bug report mail limiter failed');
    refusal = 'limiter-unavailable';
  }
  logger.warn(
    { userId: report.userId, source: report.source, refusal },
    '[feedback] bug report stored; its email to the team was not sent',
  );
  return false;
}
