import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

type LoggerModule = typeof import('@/lib/logger');
type RateLimitModule = typeof import('@/lib/rate-limit');
type EscalationEmailModule = typeof import('../escalation-email');

const mocks = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  notifyTeamOfBugReport: vi.fn(async (..._args: unknown[]) => true),
  warn: vi.fn(),
}));

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: mocks.warn, error: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  checkRateLimit: mocks.checkRateLimit,
}));

vi.mock('../escalation-email', async (importOriginal) => ({
  ...(await importOriginal<EscalationEmailModule>()),
  notifyTeamOfBugReport: mocks.notifyTeamOfBugReport,
}));

import { BUG_REPORT_EMAIL_GLOBAL_BUCKET, mailBugReportWithinLimits } from '../bug-report-mail';
import type { BugReportEmailInput } from '../escalation-email';

const request = {} as NextRequest;

const report: BugReportEmailInput = {
  userId: 'user_1',
  source: 'web',
  subject: 'Something is broken · Web chat',
  message: 'It broke.',
  appVersion: '1.2.3',
  serverRelease: null,
  pagePath: null,
  conversationId: null,
  screenshotAttached: false,
  diagnostics: null,
};

const counted = { success: true, countedBySharedStore: true };

describe('mailBugReportWithinLimits', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('mails when the reporter and the shared bucket both allow it, as counted by the shared store', async () => {
    mocks.checkRateLimit.mockResolvedValueOnce(counted).mockResolvedValueOnce(counted);

    await expect(mailBugReportWithinLimits(request, report)).resolves.toBe(true);

    expect(mocks.checkRateLimit).toHaveBeenNthCalledWith(
      1,
      request,
      'bug-report-email',
      'user:user_1',
    );
    expect(mocks.checkRateLimit).toHaveBeenNthCalledWith(
      2,
      request,
      'bug-report-email-global',
      BUG_REPORT_EMAIL_GLOBAL_BUCKET,
    );
    expect(mocks.notifyTeamOfBugReport).toHaveBeenCalledWith(report);
  });

  it('spends nothing from the shared bucket when the reporter is capped', async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({ success: false });

    await expect(mailBugReportWithinLimits(request, report)).resolves.toBe(false);

    expect(mocks.checkRateLimit).toHaveBeenCalledTimes(1);
    expect(mocks.notifyTeamOfBugReport).not.toHaveBeenCalled();
  });

  it('sends no mail when the shared hourly bucket is spent', async () => {
    mocks.checkRateLimit.mockResolvedValueOnce(counted).mockResolvedValueOnce({ success: false });

    await expect(mailBugReportWithinLimits(request, report)).resolves.toBe(false);

    expect(mocks.notifyTeamOfBugReport).not.toHaveBeenCalled();
    expect(mocks.warn).toHaveBeenCalledWith(
      expect.objectContaining({ refusal: 'global' }),
      expect.any(String),
    );
  });

  it('sends no mail when the shared bucket was let through without the shared store counting it', async () => {
    mocks.checkRateLimit.mockResolvedValueOnce(counted).mockResolvedValueOnce({ success: true });

    await expect(mailBugReportWithinLimits(request, report)).resolves.toBe(false);

    expect(mocks.notifyTeamOfBugReport).not.toHaveBeenCalled();
    expect(mocks.warn).toHaveBeenCalledWith(
      expect.objectContaining({ refusal: 'limiter-unavailable' }),
      expect.any(String),
    );
  });

  it('sends no mail when the limiter throws', async () => {
    mocks.checkRateLimit.mockRejectedValueOnce(new Error('limiter down'));

    await expect(mailBugReportWithinLimits(request, report)).resolves.toBe(false);

    expect(mocks.notifyTeamOfBugReport).not.toHaveBeenCalled();
  });
});
