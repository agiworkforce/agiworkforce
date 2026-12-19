// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  setEnabled: vi.fn(),
  planTier: vi.fn(),
}));

vi.mock('server-only', () => ({}));
type LoggerOriginalModule = typeof import('@/lib/logger');
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerOriginalModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
type RateLimitOriginalModule = typeof import('@/lib/rate-limit');
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitOriginalModule>()),
  withRateLimit: vi.fn(async () => null),
}));
type CsrfOriginalModule = typeof import('@/lib/csrf');
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfOriginalModule>()),
  requireCsrfToken: vi.fn(async () => null),
}));
type RlsDbOriginalModule = typeof import('@/lib/server/rls-db');
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbOriginalModule>()),
  getUserScopedDb: vi.fn(async () => ({ db: {}, userId: 'user-1', organizationId: null })),
}));
type EntitlementResolutionOriginalModule = typeof import('@/lib/services/entitlement-resolution');
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementResolutionOriginalModule>()),
  resolveEntitledPlanTier: mocks.planTier,
}));
vi.mock('@/lib/services/schedule-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  setScheduleEnabled: mocks.setEnabled,
}));

import { ScheduleLimitError } from '@/lib/services/schedule-service';
import { PATCH } from '../route';

const context = { params: Promise.resolve({ id: 'task-1' }) };

function toggle(isActive: boolean): NextRequest {
  return new NextRequest('http://localhost:3000/api/schedules/task-1', {
    method: 'PATCH',
    body: JSON.stringify({ isActive }),
    headers: { 'content-type': 'application/json' },
  });
}

beforeEach(() => {
  mocks.planTier.mockResolvedValue('premium');
  mocks.setEnabled.mockResolvedValue({ id: 'task-1' });
});

// WEB-SCHEDULE-RESUME-PLAN-QUOTA-01: resuming asks the account's current plan.
describe('PATCH /api/schedules/[id]', () => {
  it('resumes against the plan the account holds now', async () => {
    const response = await PATCH(toggle(true), context);
    expect(response.status).toBe(200);
    expect(mocks.setEnabled).toHaveBeenCalledWith({}, 'user-1', 'task-1', true, {
      planTier: 'premium',
    });
  });

  it('answers a resume over the plan allowance with the create route refusal', async () => {
    mocks.setEnabled.mockRejectedValueOnce(
      new ScheduleLimitError('Premium plans can have up to 10 scheduled tasks.', 'premium', 10),
    );
    const response = await PATCH(toggle(true), context);
    expect(response.status).toBe(403);
    const body = await response.json();
    expect(JSON.stringify(body)).toContain('schedule_limit_reached');
  });

  it('answers a resume on a plan with no schedules with schedules_not_in_plan', async () => {
    mocks.planTier.mockResolvedValueOnce('free');
    mocks.setEnabled.mockRejectedValueOnce(
      new ScheduleLimitError('Free plans do not include scheduled tasks.', 'free', 0),
    );
    const response = await PATCH(toggle(true), context);
    expect(response.status).toBe(403);
    expect(JSON.stringify(await response.json())).toContain('schedules_not_in_plan');
  });
});
