import 'server-only';

import { IMPROVEMENT_LINK_CONFIDENCE_KEY } from '@/features/admin/lib/settings-definitions';
import type { JobHandler } from '@/lib/jobs/job-drain';
import { PermanentJobError } from '@/lib/jobs/job-service';
import { logger } from '@/lib/logger';
import { checkRateLimit } from '@/lib/rate-limit';
import { notifyIncident } from '@/lib/server/incident/dispatch';
import { readSetting } from '@/lib/server/settings-registry';

import { readAgentPolicy } from '../agents';
import { improvementEngineOn } from '../settings';
import { analysisCeilingMicrousd } from './analyst';
import type { SecurityAlert } from './apply-verdict';
import { releaseReservation, reserveForReport, settleReport } from './budget';
import { enqueueAnalysis } from './queue-report';
import {
  applyEarlierReading,
  applyUnreadable,
  newSpending,
  ReadingFailedError,
  readWithModel,
  type ReadingFacts,
} from './read-report';
import { failReport, findSortedText, readReport, rememberText } from './report-store';
import { prepareReport } from './report-text';
import { readSourceText } from './sources';

/**
 * Sorts one report (docs/specs/product-improvement-engine/README.md, "From report to issue").
 * Work that has to wait, because the engine is off or the day's money is spent, ends the job
 * and leaves the report pending: the sweep queues it again, and no attempt is used. One whose
 * author has had a day's worth of readings goes back in line for when the next is due.
 */

/** Readings of one report over all of its jobs, so one that kills its worker is not read forever. */
export const REPORT_ATTEMPTS_MAX = 5;

const UNEXPECTED = 'Something failed while the report was being sorted.';
const GAVE_UP = 'The report was read several times without a result.';
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** The page names the problem and nothing it says: channels keep what they are sent. */
async function raiseAlert(alert: SecurityAlert): Promise<void> {
  const level = alert.critical ? 'critical' : 'warning';
  try {
    await notifyIncident({
      key: `improvement-security:${alert.issueRef}`,
      severity: level,
      subject: `[AGI ${level.toUpperCase()}] ${alert.issueRef} was reported as a security problem`,
      text: [
        `Problem: ${alert.issueRef}`,
        '',
        'A report was sorted as a security problem. Its description is only in the console, under Product improvement.',
        'Follow docs/runbooks/incident-response.md.',
      ].join('\n'),
      source: 'product-improvement',
      publishStatus: false,
    });
  } catch (error) {
    // The problem is stored and shown in the console; reading the report again would change nothing.
    logger.error({ error, issueRef: alert.issueRef }, '[improvement] security alert not sent');
  }
}

export const analyzeReportJob: JobHandler = async ({ job, db, signal, isFinalAttempt }) => {
  const reportId = job.payload['reportId'];
  if (typeof reportId !== 'string' || !UUID.test(reportId)) {
    throw new PermanentJobError('The job names no report');
  }
  if (!(await improvementEngineOn(db))) return { waiting: 'engine_off' };
  const policy = await readAgentPolicy(db, 'feedback_analyst');
  if (!policy.enabled) return { waiting: 'analyst_off' };

  const report = await readReport(db, reportId);
  if (!report) return { skipped: 'gone' };
  if (report.state !== 'pending') return { skipped: 'settled' };
  if (report.attempts >= REPORT_ATTEMPTS_MAX) {
    await failReport(db, reportId, GAVE_UP);
    return { failed: 'gave_up' };
  }

  let attempt = report.attempts;
  try {
    const source = await readSourceText(db, report);
    if (!source) return { skipped: 'gone' };
    const prepared = prepareReport(source, report);
    const facts: ReadingFacts = {
      db,
      report,
      writtenAt: source.writtenAt,
      threshold: await readSetting(IMPROVEMENT_LINK_CONFIDENCE_KEY),
      fresh: report.correctedByPerson,
    };
    if (!prepared) {
      await applyUnreadable(facts);
      return { verdict: 'unclassified', read: 'nothing' };
    }

    await rememberText(db, reportId, prepared.fingerprint);
    const reading = { ...facts, prepared };
    const earlier = facts.fresh
      ? null
      : await findSortedText(db, { fingerprint: prepared.fingerprint, exceptReportId: reportId });
    if (earlier) {
      const applied = await applyEarlierReading(reading, earlier);
      if (applied.status !== 'applied') return { skipped: applied.status };
      if (applied.alert) await raiseAlert(applied.alert);
      return { verdict: applied.verdict, read: 'earlier' };
    }

    const reserved = await reserveForReport(db, {
      reportId,
      amountMicrousd: analysisCeilingMicrousd(policy.modelTier),
      dailyBudgetMicrousd: policy.dailyBudgetMicrousd,
    });
    if (reserved.status === 'settled') return { skipped: 'settled' };
    if (reserved.status !== 'reserved') return { waiting: reserved.status };
    const share = source.userId
      ? await checkRateLimit(null, 'improvement-reading-account-day', `user:${source.userId}`)
      : await checkRateLimit(null, 'improvement-reading-signed-out-day', 'signed-out');
    if (!share.success) {
      await releaseReservation(db, reportId);
      await enqueueAnalysis(db, {
        reportId,
        again: `share-${share.reset}`,
        runAfter: new Date(share.reset),
      });
      return { waiting: source.userId ? 'account_share' : 'signed_out_share' };
    }
    attempt = reserved.attempt;

    const spending = newSpending();
    try {
      const applied = await readWithModel(
        reading,
        {
          reportId,
          reading: reserved.reading,
          userId: source.userId,
          modelTier: policy.modelTier,
          instructions: policy.instructions,
          signal,
        },
        spending,
      );
      if (applied.status !== 'applied') return { skipped: applied.status };
      if (applied.alert) await raiseAlert(applied.alert);
      return { verdict: applied.verdict, read: 'model', costMicrousd: spending.costMicrousd };
    } finally {
      await settleReport(db, { reportId, costMicrousd: spending.costMicrousd });
    }
  } catch (error) {
    if (!isFinalAttempt && attempt < REPORT_ATTEMPTS_MAX) throw error;
    const known = error instanceof ReadingFailedError;
    await failReport(db, reportId, known ? error.message : UNEXPECTED);
    if (known) return { failed: 'no_answer' };
    throw error;
  }
};
