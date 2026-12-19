import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(() => null) }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(() => null) }));
vi.mock('@/lib/server/rls-db', () => ({ getUserScopedDb: vi.fn() }));
vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: { getSubscription: vi.fn() },
}));
type ScheduleServiceModule = typeof import('@/lib/services/schedule-service');
vi.mock('@/lib/services/schedule-service', async (importOriginal) => ({
  ...(await importOriginal<ScheduleServiceModule>()),
  deleteSchedule: vi.fn(),
  getSchedule: vi.fn(),
  setScheduleEnabled: vi.fn(),
  updateSchedule: vi.fn(),
}));

import { getUserScopedDb } from '@/lib/server/rls-db';
import {
  ScheduleLimitError,
  ScheduleNotFoundError,
  deleteSchedule,
  getSchedule,
  setScheduleEnabled,
  updateSchedule,
} from '@/lib/services/schedule-service';
import { SubscriptionService } from '@/lib/services/subscription-service';
import { DELETE, GET, PATCH, PUT } from '@/app/api/schedules/[id]/route';

const db = { query: vi.fn() };
const context = { params: Promise.resolve({ id: 'task-1' }) };
const schedule = { id: 'task-1', userId: 'user-1' };

describe('/api/schedules/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getUserScopedDb).mockResolvedValue({ db, userId: 'user-1' } as never);
    vi.mocked(getSchedule).mockResolvedValue(schedule as never);
    vi.mocked(updateSchedule).mockResolvedValue(schedule as never);
    vi.mocked(setScheduleEnabled).mockResolvedValue(schedule as never);
    vi.mocked(deleteSchedule).mockResolvedValue();
    vi.mocked(SubscriptionService.getSubscription).mockResolvedValue({
      plan_tier: 'premium',
      status: 'active',
    } as never);
  });

  it('loads through an owner-scoped lookup', async () => {
    const response = await GET(new NextRequest('http://localhost/api/schedules/task-1'), context);
    expect(response.status).toBe(200);
    expect(getSchedule).toHaveBeenCalledWith(db, 'user-1', 'task-1');
  });

  it('does not disclose another user task', async () => {
    vi.mocked(getSchedule).mockRejectedValueOnce(new ScheduleNotFoundError('not found'));
    const response = await GET(new NextRequest('http://localhost/api/schedules/task-1'), context);
    expect(response.status).toBe(404);
  });

  it('updates through the canonical service', async () => {
    const response = await PUT(
      new NextRequest('http://localhost/api/schedules/task-1', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Updated' }),
      }),
      context,
    );
    expect(response.status).toBe(200);
    expect(updateSchedule).toHaveBeenCalledWith(
      db,
      'user-1',
      'task-1',
      { name: 'Updated' },
      {
        planTier: 'premium',
      },
    );
  });

  // WEB-SCHEDULE-RESUME-PLAN-QUOTA-01: an edit that turns a schedule back on is
  // refused with the same answer the create route gives for the same limit.
  it.each([
    ['premium', 10, 'schedule_limit_reached'],
    ['free', 0, 'schedules_not_in_plan'],
  ] as const)(
    'refuses a %s re-enable over the plan allowance as the create route does',
    async (planTier, limit, code) => {
      vi.mocked(updateSchedule).mockRejectedValueOnce(
        new ScheduleLimitError('Over the plan allowance.', planTier, limit),
      );
      const response = await PUT(
        new NextRequest('http://localhost/api/schedules/task-1', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ isEnabled: true }),
        }),
        context,
      );
      expect(response.status).toBe(403);
      const body = await response.json();
      expect(body.error).toMatchObject({
        message: 'Over the plan allowance.',
        details: { code, limit, recovery: { action: 'upgrade', href: '/pricing' } },
      });
    },
  );

  it('requires a boolean isActive toggle', async () => {
    const response = await PATCH(
      new NextRequest('http://localhost/api/schedules/task-1', {
        method: 'PATCH',
        body: JSON.stringify({ isActive: 'yes' }),
      }),
      context,
    );
    expect(response.status).toBe(400);
    expect(setScheduleEnabled).not.toHaveBeenCalled();
  });

  it('deletes only through an owner predicate', async () => {
    const response = await DELETE(
      new NextRequest('http://localhost/api/schedules/task-1', { method: 'DELETE' }),
      context,
    );
    expect(response.status).toBe(200);
    expect(deleteSchedule).toHaveBeenCalledWith(db, 'user-1', 'task-1');
  });
});
