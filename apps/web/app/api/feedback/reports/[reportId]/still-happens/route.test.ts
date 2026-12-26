import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type ReporterModule = typeof import('@/lib/improvement/reporter');

const mocks = vi.hoisted(() => ({
  getClerkAuthUser: vi.fn(),
  requireCsrfToken: vi.fn(),
  withRateLimit: vi.fn(),
  listReportedProblems: vi.fn(),
  reportStillHappens: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/api-auth', () => ({ getClerkAuthUser: mocks.getClerkAuthUser }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: mocks.requireCsrfToken }));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: mocks.withRateLimit }));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({ transaction: (run: (tx: unknown) => unknown) => run({}) }),
}));
vi.mock('@/lib/improvement/reporter', async (importOriginal) => ({
  ...(await importOriginal<ReporterModule>()),
  listReportedProblems: mocks.listReportedProblems,
  reportStillHappens: mocks.reportStillHappens,
}));

import {
  FixNotReleasedError,
  ReportedProblemMovedError,
  ReportedProblemNotFoundError,
} from '@/lib/improvement/reporter';
import { POST } from './route';

const ID = '7d3c1f9e-2b4a-4c8e-9f1d-5a6b7c8d9e0f';
const still = (reportId: string) =>
  POST(
    new NextRequest(`https://agiworkforce.com/api/feedback/reports/${reportId}/still-happens`, {
      method: 'POST',
    }),
    { params: Promise.resolve({ reportId }) },
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getClerkAuthUser.mockResolvedValue({ userId: 'user_ana' });
  mocks.requireCsrfToken.mockResolvedValue(null);
  mocks.withRateLimit.mockResolvedValue(null);
  mocks.listReportedProblems.mockResolvedValue([]);
  mocks.reportStillHappens.mockResolvedValue({ reopened: true });
});

describe('a reported problem that was said to be fixed', () => {
  it('can be said to still happen, as the caller and nobody else', async () => {
    const reopened = { reportId: ID, status: 'investigating' };
    mocks.listReportedProblems.mockResolvedValue([{ reportId: 'other' }, reopened]);
    const response = await still(ID);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ problem: reopened });
    expect(mocks.reportStillHappens).toHaveBeenCalledWith(expect.anything(), {
      reportId: ID,
      userId: 'user_ana',
    });
  });

  it('refuses without CSRF, for a malformed id, for another person’s and before a release', async () => {
    mocks.requireCsrfToken.mockResolvedValueOnce(new Response(null, { status: 403 }));
    expect((await still(ID)).status).toBe(403);
    expect((await still('nope')).status).toBe(404);
    expect(mocks.reportStillHappens).not.toHaveBeenCalled();

    mocks.reportStillHappens.mockRejectedValueOnce(new ReportedProblemNotFoundError());
    expect((await still(ID)).status).toBe(404);
    mocks.reportStillHappens.mockRejectedValueOnce(new FixNotReleasedError());
    const early = await still(ID);
    expect(early.status).toBe(409);
    expect(JSON.stringify(await early.json())).toContain('still being worked on');
    mocks.reportStillHappens.mockRejectedValueOnce(new ReportedProblemMovedError());
    const moved = await still(ID);
    expect(moved.status).toBe(409);
    expect(JSON.stringify(await moved.json())).toContain('Try again');
  });
});
