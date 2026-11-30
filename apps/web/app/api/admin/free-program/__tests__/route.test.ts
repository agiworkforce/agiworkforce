import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }));

const mocks = vi.hoisted(() => ({
  requirePlatformAdmin: vi.fn(),
  recordAuditEvent: vi.fn(async (..._args: unknown[]) => undefined),
  query: vi.fn(),
  execute: vi.fn(async (..._args: unknown[]) => 1),
  lastChanges: vi.fn(async (..._args: unknown[]) => new Map()),
}));

vi.mock('@/lib/auth-guards', () => ({
  requirePlatformAdmin: (...args: unknown[]) => mocks.requirePlatformAdmin(...args),
}));
vi.mock('@/lib/security-audit', () => ({
  recordAuditEvent: (...args: unknown[]) => mocks.recordAuditEvent(...args),
  logRateLimitExceeded: vi.fn(async () => undefined),
  BLOCK_APPEAL_PATH: '/support',
}));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({ query: mocks.query, execute: mocks.execute }),
}));
vi.mock('@/lib/server/audit-last-change', () => ({
  readLastAuditedChanges: (...args: unknown[]) => mocks.lastChanges(...args),
}));

import { createError } from '@/lib/errors';
import { GET, POST } from '../route';

const ROW = {
  cohort_enabled: true,
  cohort_max_accounts: 20,
  cohort_ends_at: '2027-01-31T00:00:00.000Z',
  disabled_providers: [],
  disabled_features: [],
  outside_cohort_mode: null,
  cohort_members: '3',
};

function post(body: unknown): NextRequest {
  return new NextRequest('http://localhost:3000/api/admin/free-program', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requirePlatformAdmin.mockResolvedValue({ userId: 'operator_1' });
  mocks.query.mockResolvedValue([ROW]);
});

describe('Free program admin route', () => {
  it('answers not found to anyone who is not a platform operator', async () => {
    mocks.requirePlatformAdmin.mockRejectedValue(createError.notFound('Not found.'));
    const response = await GET(new NextRequest('http://localhost:3000/api/admin/free-program'));
    expect(response.status).toBe(404);
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('closes the cohort and audits the old and the new value', async () => {
    const response = await POST(post({ action: 'set', settings: { cohortEnabled: false } }));

    expect(response.status).toBe(200);
    const [sql, params] = mocks.execute.mock.calls[0] ?? [];
    expect(String(sql)).toMatch(/update public\.free_usage_controls set cohort_enabled = \$1/);
    expect(params).toEqual([false]);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'operator_1',
        eventType: 'admin_policy_changed',
        detail: expect.objectContaining({
          resourceId: 'free_program',
          changedKeys: ['cohortEnabled'],
          changesBefore: ['cohortEnabled=true'],
          changesAfter: ['cohortEnabled=false'],
        }),
      }),
    );
  });

  it('refuses a field it does not write, such as the provisional allowance, and writes nothing', async () => {
    const response = await POST(
      post({ action: 'set', settings: { provisionalMonthlyMicrousd: 1_000_000 } }),
    );
    expect(response.status).toBe(400);
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it('refuses a feature the table does not know', async () => {
    const response = await POST(
      post({ action: 'set', settings: { disabledFeatures: ['teleport'] } }),
    );
    expect(response.status).toBe(400);
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it('rolls back to the values the last change replaced', async () => {
    mocks.query.mockResolvedValue([{ ...ROW, cohort_enabled: false, cohort_max_accounts: 50 }]);
    mocks.lastChanges.mockResolvedValue(
      new Map([
        [
          'free_program',
          {
            actorId: 'operator_1',
            at: '2026-11-30T10:00:00.000Z',
            status: 'set',
            before: ['cohortEnabled=true', 'cohortMaxAccounts=20'],
            after: ['cohortEnabled=false', 'cohortMaxAccounts=50'],
          },
        ],
      ]),
    );

    const response = await POST(post({ action: 'rollback' }));

    expect(response.status).toBe(200);
    expect(mocks.execute.mock.calls[0]?.[1]).toEqual([true, 20]);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ detail: expect.objectContaining({ status: 'rolled_back' }) }),
    );
  });
});
