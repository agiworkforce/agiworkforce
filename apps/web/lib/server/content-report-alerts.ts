import 'server-only';

import type { NextRequest } from 'next/server';
import type { CONTENT_REPORT_CATEGORIES } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import type { JobHandlerContext } from '@/lib/jobs/job-drain';
import { PermanentJobError, enqueueJob } from '@/lib/jobs/job-service';
import { escapeHtml } from '@/lib/html-escape';
import { logger } from '@/lib/logger';
import { checkRateLimit } from '@/lib/rate-limit';
import { absoluteUrl } from '@/lib/seo/site';
import { getHandoffConfig } from '@/lib/support/handoff/config';
import { sendSupportEmail, type SendEmailResult } from '@/lib/support/handoff/resend-client';
import {
  CONTENT_REPORT_SLA_HOURS,
  countContentReportsInHourFrom,
  readContentReportCounts,
} from './content-report-triage';

const CONTENT_REPORT_QUEUE_PATH = '/admin#content';
const CONTENT_REPORT_JOB_KIND = 'email.content-report';
const HOUR_MS = 60 * 60 * 1000;
const CONTENT_REPORT_EMAIL_GLOBAL_BUCKET = 'content-report-email:all-reporters';

export interface NewContentReport {
  id: string;
  category: (typeof CONTENT_REPORT_CATEGORIES)[number];
  source: string;
  about: string;
}

type ReviewerEmail = {
  subject: string;
  lines: readonly string[];
  idempotencyKey: string;
};

async function emailReviewers(input: ReviewerEmail): Promise<SendEmailResult> {
  const environment = process.env['VERCEL_ENV'] ?? process.env['NODE_ENV'] ?? 'unknown';
  const text = [
    `Environment: ${environment}`,
    ...input.lines,
    '',
    `Review it at ${absoluteUrl(CONTENT_REPORT_QUEUE_PATH)}`,
  ].join('\n');
  const sent = await sendSupportEmail({
    to: getHandoffConfig().fallbackEmail,
    subject: `[AGI Safety] ${input.subject}`,
    text,
    html: `<pre style="font-family:ui-monospace,monospace;white-space:pre-wrap">${escapeHtml(text)}</pre>`,
    idempotencyKey: input.idempotencyKey,
  });
  if (!sent.delivered) {
    logger.error(
      {
        event: 'content_report_alert_undeliverable',
        alertRef: input.idempotencyKey,
        reason: sent.reason,
      },
      'Content reports are waiting and no reviewer was emailed',
    );
  }
  return sent;
}

async function withinHourlyEmailCap(request: NextRequest): Promise<boolean> {
  try {
    const shared = await checkRateLimit(
      request,
      'content-report-email-global',
      CONTENT_REPORT_EMAIL_GLOBAL_BUCKET,
    );
    return shared.success && shared.countedBySharedStore === true;
  } catch (error) {
    logger.warn({ error }, 'Content report email cap unreadable; the hour gets one summary');
    return false;
  }
}

/**
 * Tells the reviewers a report was stored, never what it quotes. The intake takes signed-out
 * reports, so one bucket every reporter shares caps the mail; reports over the cap, or that the
 * shared store could not count, are covered by one summary at the end of their hour.
 */
export async function alertNewContentReport(
  request: NextRequest,
  db: DatabaseAdapter,
  report: NewContentReport,
  now: Date = new Date(),
): Promise<void> {
  try {
    if (await withinHourlyEmailCap(request)) {
      await enqueueJob(db, {
        kind: CONTENT_REPORT_JOB_KIND,
        idempotencyKey: `content-report:${report.id}`,
        payload: { report },
      });
      return;
    }
    const hour = new Date(Math.floor(now.getTime() / HOUR_MS) * HOUR_MS);
    await enqueueJob(db, {
      kind: CONTENT_REPORT_JOB_KIND,
      idempotencyKey: hourlySummaryKey(hour.toISOString()),
      payload: { hour: hour.toISOString() },
      runAfter: new Date(hour.getTime() + HOUR_MS),
    });
  } catch (error) {
    logger.error({ error, reportId: report.id }, 'Content report stored; its alert was not queued');
  }
}

function hourlySummaryKey(hour: string): string {
  return `content-reports-hour:${hour}`;
}

function newReportEmail(report: Record<string, unknown>): ReviewerEmail {
  return {
    subject: `${report['category']} content report`,
    lines: [
      `Report: ${report['id']}`,
      `Category: ${report['category']}`,
      `About: ${report['about']}`,
      `Sent from: ${report['source']}`,
      `Review within ${CONTENT_REPORT_SLA_HOURS} hours.`,
    ],
    idempotencyKey: `content-report:${report['id']}`,
  };
}

async function hourlySummaryEmail(hour: string): Promise<ReviewerEmail | null> {
  const reports = await countContentReportsInHourFrom(hour);
  if (reports === 0) return null;
  return {
    subject: `${reports} content report${reports === 1 ? '' : 's'} in one hour`,
    lines: [
      `Received in the hour from ${hour}: ${reports}`,
      'Not every one of them had an email of its own.',
      `Review within ${CONTENT_REPORT_SLA_HOURS} hours.`,
    ],
    idempotencyKey: hourlySummaryKey(hour),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** The queued half of the alert: a mail failure that can pass runs again instead of being lost. */
export async function deliverContentReportAlert(
  context: JobHandlerContext,
): Promise<Record<string, unknown>> {
  const { report, hour } = context.job.payload;
  let email: ReviewerEmail | null;
  if (isRecord(report)) email = newReportEmail(report);
  else if (typeof hour === 'string') email = await hourlySummaryEmail(hour);
  else throw new PermanentJobError('Content report alert names neither a report nor an hour');
  if (!email) return { skipped: 'no_reports' };

  const sent = await emailReviewers(email);
  if (sent.delivered) return { delivered: true };
  const failure = `Content report alert was not sent: ${sent.reason}`;
  throw sent.retryable === true ? new Error(failure) : new PermanentJobError(failure);
}

/** One alert a day while any report is past its review time. */
export async function alertOverdueContentReports(now: Date = new Date()): Promise<number> {
  try {
    const { overdue, slaHours } = await readContentReportCounts();
    if (overdue === 0) return 0;
    await emailReviewers({
      subject: `${overdue} content report${overdue === 1 ? '' : 's'} overdue`,
      lines: [`Waiting longer than ${slaHours} hours: ${overdue}`],
      idempotencyKey: `content-reports-overdue:${now.toISOString().slice(0, 10)}`,
    });
    return overdue;
  } catch (error) {
    logger.error({ error }, 'Overdue content reports could not be checked');
    return 0;
  }
}
