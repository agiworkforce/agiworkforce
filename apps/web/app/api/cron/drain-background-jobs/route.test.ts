import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { DEFAULT_DATA_REGION } from '@agiworkforce/compliance';

const mocks = vi.hoisted(() => ({
  advance: vi.fn(),
  db: vi.fn(),
  dispatch: vi.fn(),
  drain: vi.fn(),
  lowPower: vi.fn(),
  takeDueJobMarks: vi.fn(),
  markJobDue: vi.fn(),
  deadlines: vi.fn(),
  alerts: vi.fn(),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  getNeonDb: mocks.db,
}));
vi.mock('@/lib/server/project-knowledge-cleanup', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  dispatchProjectKnowledgeCleanup: mocks.dispatch,
}));
vi.mock('@/lib/jobs/job-drain', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  drainBackgroundJobs: mocks.drain,
}));
vi.mock('@/lib/improvement/advance', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  advanceImprovement: mocks.advance,
}));
vi.mock('@/lib/support/sla/sweep', () => ({ recordMissedDeadlines: mocks.deadlines }));
vi.mock('@/lib/support/notifications/dispatch', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  dispatchSupportNotifications: mocks.alerts,
}));
vi.mock('@/lib/improvement/intake', () => ({ sweepUnanalysedReports: vi.fn() }));
vi.mock('@/lib/jobs/job-handlers', () => ({ BACKGROUND_JOB_HANDLERS: {} }));
vi.mock('@/lib/server/cron-low-power', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  lowPowerCronSkip: mocks.lowPower,
}));
vi.mock('@/lib/jobs/due-marks', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  markJobDue: mocks.markJobDue,
  takeDueJobMarks: mocks.takeDueJobMarks,
}));

import { resetCronAuthThrottleForTests } from '@/lib/server/cron-auth';
import { GET } from './route';

const secret = 'cleanup-cron-fixture-key-with-sufficient-entropy';
const db = {};
const request = (authorization?: string) =>
  new NextRequest('https://cron.example.test/api/cron/drain-background-jobs', {
    headers: authorization === undefined ? {} : { authorization },
  });

beforeEach(() => {
  resetCronAuthThrottleForTests();
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('CRON_SECRET', secret);
  mocks.db.mockReturnValue(db);
  mocks.dispatch.mockResolvedValue(0);
  mocks.drain.mockResolvedValue({ drained: true });
  mocks.advance.mockResolvedValue({ enabled: false, failed: [] });
  mocks.lowPower.mockReturnValue(null);
  mocks.takeDueJobMarks.mockResolvedValue(false);
  mocks.markJobDue.mockReset();
  mocks.deadlines.mockResolvedValue({ breached: 0 });
  mocks.alerts.mockResolvedValue({});
});
afterEach(() => vi.unstubAllEnvs());

describe('background cleanup cron admission', () => {
  it.each([undefined, 'Bearer wrong', 'Basic wrong'])(
    'refuses %s without admitting database work',
    async (authorization) => {
      expect((await GET(request(authorization))).status).toBe(401);
      expect(mocks.db).not.toHaveBeenCalled();
      expect(mocks.dispatch).not.toHaveBeenCalled();
      expect(mocks.advance).not.toHaveBeenCalled();
      expect(mocks.drain).not.toHaveBeenCalled();
    },
  );

  it('honors low-power admission before opening the database', async () => {
    mocks.lowPower.mockReturnValue(NextResponse.json({ skipped: true }));
    expect((await GET(request(`Bearer ${secret}`))).status).toBe(200);
    expect(mocks.db).not.toHaveBeenCalled();
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it('drains outside the low-power window when a queued job is due, so nobody waits for the hour', async () => {
    mocks.lowPower.mockReturnValue(NextResponse.json({ skipped: true }));
    mocks.takeDueJobMarks.mockResolvedValue(true);
    expect(await (await GET(request(`Bearer ${secret}`))).json()).toEqual({ drained: true });
    expect(mocks.drain).toHaveBeenCalledOnce();
  });

  it('sends support alerts after it recorded what is overdue, and drains when that fails', async () => {
    const order: string[] = [];
    mocks.deadlines.mockImplementation(async () => {
      order.push('deadlines');
      return { breached: 1 };
    });
    mocks.alerts.mockImplementation(async () => {
      order.push('alerts');
      throw new Error('email provider down');
    });
    expect((await GET(request(`Bearer ${secret}`))).status).toBe(200);
    expect(order).toEqual(['deadlines', 'alerts']);
    expect(mocks.alerts).toHaveBeenCalledWith(db, { limit: 20 });
    expect(mocks.drain).toHaveBeenCalledOnce();
  });

  it('dispatches the home-region outbox before claiming existing queue work', async () => {
    const order: string[] = [];
    mocks.dispatch.mockImplementation(async () => {
      order.push('dispatch');
      return 1;
    });
    mocks.drain.mockImplementation(async () => {
      order.push('drain');
      return { drained: true };
    });
    expect((await GET(request(`Bearer ${secret}`))).status).toBe(200);
    expect(order).toEqual(['dispatch', 'drain']);
    expect(mocks.dispatch).toHaveBeenCalledWith(db, { region: DEFAULT_DATA_REGION });
    expect(mocks.drain).toHaveBeenCalledWith(expect.objectContaining({ db }));
  });

  it('runs the product improvement tick before the drain, so its jobs go in this invocation', async () => {
    const order: string[] = [];
    mocks.advance.mockImplementation(async () => {
      order.push('advance');
      return { enabled: true, failed: [] };
    });
    mocks.drain.mockImplementation(async () => {
      order.push('drain');
      return { drained: true };
    });
    expect((await GET(request(`Bearer ${secret}`))).status).toBe(200);
    expect(order).toEqual(['advance', 'drain']);
    expect(mocks.advance).toHaveBeenCalledWith(db);
  });

  it('drains all the same when the product improvement tick fails', async () => {
    mocks.advance.mockRejectedValue(new Error('no such table'));
    expect((await GET(request(`Bearer ${secret}`))).status).toBe(200);
    expect(mocks.drain).toHaveBeenCalled();
  });

  it('drains only the region whose database it is connected to', async () => {
    expect((await GET(request(`Bearer ${secret}`))).status).toBe(200);
    expect(mocks.drain).toHaveBeenCalledWith(
      expect.objectContaining({ region: DEFAULT_DATA_REGION }),
    );
  });

  it('drains all the same when the cleanup cannot be queued', async () => {
    mocks.dispatch.mockRejectedValue(new Error('fixture-private-storage-detail'));
    const response = await GET(request(`Bearer ${secret}`));
    expect(response.status).toBe(200);
    expect(JSON.stringify(await response.json())).not.toContain('fixture-private-storage-detail');
    expect(mocks.drain).toHaveBeenCalled();
  });

  it('marks the work again when a drain that had due jobs fails, without exposing why', async () => {
    mocks.takeDueJobMarks.mockResolvedValue(true);
    mocks.drain.mockRejectedValue(new Error('fixture-private-storage-detail'));
    const before = Date.now();
    const response = await GET(request(`Bearer ${secret}`));
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain('fixture-private-storage-detail');
    expect(mocks.markJobDue).toHaveBeenCalledOnce();
    const [, dueAt] = mocks.markJobDue.mock.calls[0]!;
    expect(dueAt - before).toBeGreaterThanOrEqual(10 * 60_000);
    expect(dueAt - before).toBeLessThan(11 * 60_000);
  });

  it('marks nothing when a drain fails that had no due job', async () => {
    mocks.drain.mockRejectedValue(new Error('down'));
    expect((await GET(request(`Bearer ${secret}`))).status).toBe(500);
    expect(mocks.markJobDue).not.toHaveBeenCalled();
  });
});
