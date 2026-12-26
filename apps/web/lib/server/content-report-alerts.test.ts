import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

type RateLimitModule = typeof import('@/lib/rate-limit');
type ResendModule = typeof import('@/lib/support/handoff/resend-client');
type TriageModule = typeof import('./content-report-triage');
type LoggerModule = typeof import('@/lib/logger');
type JobServiceModule = typeof import('@/lib/jobs/job-service');

const mocks = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  sendSupportEmail: vi.fn(),
  readContentReportCounts: vi.fn(),
  countContentReportsInHourFrom: vi.fn(),
  enqueueJob: vi.fn(),
  error: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: mocks.error, debug: vi.fn() },
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  checkRateLimit: mocks.checkRateLimit,
}));
vi.mock('@/lib/support/handoff/resend-client', async (importOriginal) => ({
  ...(await importOriginal<ResendModule>()),
  sendSupportEmail: mocks.sendSupportEmail,
}));
vi.mock('@/lib/jobs/job-service', async (importOriginal) => ({
  ...(await importOriginal<JobServiceModule>()),
  enqueueJob: mocks.enqueueJob,
}));
vi.mock('./content-report-triage', async (importOriginal) => ({
  ...(await importOriginal<TriageModule>()),
  readContentReportCounts: mocks.readContentReportCounts,
  countContentReportsInHourFrom: mocks.countContentReportsInHourFrom,
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { JobHandlerContext } from '@/lib/jobs/job-drain';
import { PermanentJobError } from '@/lib/jobs/job-service';
import {
  alertNewContentReport,
  alertOverdueContentReports,
  deliverContentReportAlert,
} from './content-report-alerts';

const request = {} as NextRequest;
const db = {} as DatabaseAdapter;
const report = { id: 'report-1', category: 'privacy' as const, source: 'web', about: 'project' };
const arrivedAt = new Date('2026-12-26T03:20:00.000Z');

function jobContext(payload: Record<string, unknown>): JobHandlerContext {
  return {
    db,
    signal: new AbortController().signal,
    isFinalAttempt: false,
    job: { payload },
  } as unknown as JobHandlerContext;
}

/** Runs the one job the intake queued, the way the queue's worker would. */
async function runQueuedJob() {
  expect(mocks.enqueueJob).toHaveBeenCalledTimes(1);
  return deliverContentReportAlert(jobContext(mocks.enqueueJob.mock.calls[0]![1].payload));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.checkRateLimit.mockResolvedValue({ success: true, countedBySharedStore: true });
  mocks.sendSupportEmail.mockResolvedValue({ delivered: true });
  mocks.enqueueJob.mockResolvedValue({ id: 'job-1', status: 'queued', created: true });
  mocks.countContentReportsInHourFrom.mockResolvedValue(3);
});

describe('alertNewContentReport', () => {
  it('queues one email to the support inbox with the kind of report and where to review it', async () => {
    await alertNewContentReport(request, db, report, arrivedAt);

    expect(mocks.enqueueJob).toHaveBeenCalledExactlyOnceWith(
      db,
      expect.objectContaining({
        kind: 'email.content-report',
        idempotencyKey: 'content-report:report-1',
      }),
    );
    await runQueuedJob();
    const mail = mocks.sendSupportEmail.mock.calls[0]?.[0];
    expect(mail).toMatchObject({ idempotencyKey: 'content-report:report-1' });
    expect(mail.text).toContain('privacy');
    expect(mail.text).toContain('project');
    expect(mail.text).toContain('/admin#content');
  });

  it('runs again after a mail failure that can pass, and stops on one that cannot', async () => {
    await alertNewContentReport(request, db, report, arrivedAt);

    mocks.sendSupportEmail.mockResolvedValueOnce({
      delivered: false,
      reason: 'rejected',
      retryable: true,
    });
    const passing = await runQueuedJob().catch((error: unknown) => error);
    expect(passing).toBeInstanceOf(Error);
    expect(passing).not.toBeInstanceOf(PermanentJobError);

    mocks.sendSupportEmail.mockResolvedValueOnce({ delivered: false, reason: 'not_configured' });
    await expect(runQueuedJob()).rejects.toBeInstanceOf(PermanentJobError);
  });

  it.each([
    ['the shared hourly cap is spent', async () => ({ success: false })],
    ['the shared store did not count the request', async () => ({ success: true })],
    [
      'the limiter fails',
      async () => {
        throw new Error('limiter down');
      },
    ],
  ])('sends one summary for the hour when %s', async (_label, answer) => {
    mocks.checkRateLimit.mockImplementation(answer);

    await alertNewContentReport(request, db, report, arrivedAt);

    expect(mocks.enqueueJob).toHaveBeenCalledExactlyOnceWith(
      db,
      expect.objectContaining({
        kind: 'email.content-report',
        idempotencyKey: 'content-reports-hour:2026-12-26T03:00:00.000Z',
        runAfter: new Date('2026-12-26T04:00:00.000Z'),
      }),
    );
    await runQueuedJob();
    expect(mocks.countContentReportsInHourFrom).toHaveBeenCalledWith('2026-12-26T03:00:00.000Z');
    const mail = mocks.sendSupportEmail.mock.calls[0]?.[0];
    expect(mail.subject).toContain('3 content reports');
    expect(mail).toMatchObject({
      idempotencyKey: 'content-reports-hour:2026-12-26T03:00:00.000Z',
    });
  });

  it('never fails the report when its alert cannot be queued', async () => {
    mocks.enqueueJob.mockRejectedValueOnce(new Error('queue down'));

    await expect(alertNewContentReport(request, db, report, arrivedAt)).resolves.toBeUndefined();
    expect(mocks.error).toHaveBeenCalled();
  });

  it('refuses a job that names neither a report nor an hour', async () => {
    await expect(deliverContentReportAlert(jobContext({}))).rejects.toBeInstanceOf(
      PermanentJobError,
    );
    expect(mocks.sendSupportEmail).not.toHaveBeenCalled();
  });
});

describe('alertOverdueContentReports', () => {
  const now = new Date('2026-12-26T09:00:00.000Z');

  it('sends one alert a day while a report is past its review time', async () => {
    mocks.readContentReportCounts.mockResolvedValue({ overdue: 2, slaHours: 24 });

    expect(await alertOverdueContentReports(now)).toBe(2);

    const mail = mocks.sendSupportEmail.mock.calls[0]?.[0];
    expect(mail).toMatchObject({ idempotencyKey: 'content-reports-overdue:2026-12-26' });
    expect(mail.subject).toContain('2');
    expect(mail.text).toContain('24 hours');
  });

  it('stays quiet when nothing is overdue, and never fails the sweep it runs in', async () => {
    mocks.readContentReportCounts.mockResolvedValue({ overdue: 0, slaHours: 24 });
    expect(await alertOverdueContentReports(now)).toBe(0);
    expect(mocks.sendSupportEmail).not.toHaveBeenCalled();

    mocks.readContentReportCounts.mockRejectedValue(new Error('database down'));
    expect(await alertOverdueContentReports(now)).toBe(0);
  });
});
