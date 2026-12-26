import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type ReporterModule = typeof import('@/lib/improvement/reporter');

const mocks = vi.hoisted(() => ({
  getClerkAuthUser: vi.fn(),
  withRateLimit: vi.fn(),
  listReportedProblems: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/api-auth', () => ({ getClerkAuthUser: mocks.getClerkAuthUser }));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: mocks.withRateLimit }));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({ transaction: (run: (tx: unknown) => unknown) => run({}) }),
}));
vi.mock('@/lib/improvement/reporter', async (importOriginal) => ({
  ...(await importOriginal<ReporterModule>()),
  listReportedProblems: mocks.listReportedProblems,
}));

import { createError } from '@/lib/errors';
import { GET } from './route';

const list = () => GET(new NextRequest('https://agiworkforce.com/api/feedback/reports'));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getClerkAuthUser.mockResolvedValue({ userId: 'user_ana' });
  mocks.withRateLimit.mockResolvedValue(null);
  mocks.listReportedProblems.mockResolvedValue([]);
});

describe('the problems a person reported', () => {
  it('are read for the signed-in account only, and never cached', async () => {
    const response = await list();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(mocks.listReportedProblems).toHaveBeenCalledWith(expect.anything(), 'user_ana');

    mocks.getClerkAuthUser.mockRejectedValue(createError.unauthorized());
    expect((await list()).status).toBe(401);
  });
});
