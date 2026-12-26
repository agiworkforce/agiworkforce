import { beforeEach, describe, expect, it, vi } from 'vitest';
type ModuleLibServerCronAuth = typeof import('@/lib/server/cron-auth');
type ModuleLibServerNeonDb = typeof import('@/lib/server/neon-db');
type ModuleLibSupportNotificationsDispatch = typeof import('@/lib/support/notifications/dispatch');
type ModuleLibLogger = typeof import('@/lib/logger');
type ModuleLibServerContentReportAlerts = typeof import('@/lib/server/content-report-alerts');

const mocks = vi.hoisted(() => ({
  verifyCronRequest: vi.fn(),
  recordMissedDeadlines: vi.fn(),
  dispatchSupportNotifications: vi.fn(),
  purgeExpiredConversations: vi.fn(),
  alertOverdueContentReports: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/cron-auth', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibServerCronAuth>()),
  verifyCronRequest: mocks.verifyCronRequest,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibServerNeonDb>()),
  getNeonDb: () => ({}),
}));
vi.mock('@/lib/support/sla/sweep', () => ({ recordMissedDeadlines: mocks.recordMissedDeadlines }));
vi.mock('@/lib/support/notifications/dispatch', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibSupportNotificationsDispatch>()),
  dispatchSupportNotifications: mocks.dispatchSupportNotifications,
}));
vi.mock('@/lib/support/conversation/retention', () => ({
  purgeExpiredConversations: mocks.purgeExpiredConversations,
}));
vi.mock('@/lib/server/content-report-alerts', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibServerContentReportAlerts>()),
  alertOverdueContentReports: mocks.alertOverdueContentReports,
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibLogger>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { GET } from './route';

function req() {
  return new Request('http://localhost/api/cron/expire-support-handoffs') as never;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.verifyCronRequest.mockReturnValue(true);
  mocks.recordMissedDeadlines.mockResolvedValue({ breached: 2 });
  mocks.dispatchSupportNotifications.mockResolvedValue({
    sent: 0,
    blocked: 3,
    suppressed: 1,
    failed: 0,
  });
  mocks.alertOverdueContentReports.mockResolvedValue(1);
  mocks.purgeExpiredConversations.mockResolvedValue({ conversations: 4, cases: 1, skipped: [] });
});

describe('GET /api/cron/expire-support-handoffs', () => {
  it('401s and does nothing without cron authorization', async () => {
    mocks.verifyCronRequest.mockReturnValue(false);

    const response = await GET(req());

    expect(response.status).toBe(401);
    expect(mocks.recordMissedDeadlines).not.toHaveBeenCalled();
    expect(mocks.dispatchSupportNotifications).not.toHaveBeenCalled();
  });

  it('records missed deadlines, sends the outbox, applies retention, and reports all three', async () => {
    const response = await GET(req());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      breached: 2,
      sent: 0,
      blocked: 3,
      suppressed: 1,
      failed: 0,
      purged: { conversations: 4, cases: 1, skipped: [] },
      overdueContentReports: 1,
    });
    expect(mocks.recordMissedDeadlines.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.dispatchSupportNotifications.mock.invocationCallOrder[0] as number,
    );
  });

  it('answers 500 without crashing the schedule when the sweep fails', async () => {
    mocks.recordMissedDeadlines.mockRejectedValue(new Error('database down'));

    const response = await GET(req());

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'Internal server error' });
  });

  it('still alerts about overdue content reports when a support step fails', async () => {
    mocks.dispatchSupportNotifications.mockRejectedValue(new Error('outbox down'));

    expect((await GET(req())).status).toBe(500);

    expect(mocks.alertOverdueContentReports).toHaveBeenCalledTimes(1);
  });
});
