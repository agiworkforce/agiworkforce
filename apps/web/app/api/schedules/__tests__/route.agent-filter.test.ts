import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
type ScheduleServiceModule = typeof import('@/lib/services/schedule-service');

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  withRateLimit: vi.fn(),
  getUserScopedDb: vi.fn(),
  listSchedules: vi.fn(),
}));

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/rate-limit')>()),
  withRateLimit: mocks.withRateLimit,
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/csrf')>()),
  requireCsrfToken: vi.fn(),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/logger')>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/server/rls-db')>()),
  getUserScopedDb: mocks.getUserScopedDb,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/server/neon-db')>()),
  getNeonDb: vi.fn(() => ({})),
}));
vi.mock('@/lib/managed-compute-gate', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/managed-compute-gate')>()),
  buildWorkspaceAccessGateResponse: vi.fn(async () => null),
  buildWorkspaceFeatureGateResponse: vi.fn(async () => null),
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/entitlement-resolution')>()),
  resolveEntitledPlanTier: vi.fn(async () => 'pro'),
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/managed-usage-request-service')>()),
  UPGRADE_HREF: '/pricing',
}));
vi.mock('@/lib/services/schedule-service', async (importOriginal) => ({
  ...(await importOriginal<ScheduleServiceModule>()),
  listSchedules: mocks.listSchedules,
}));

const { GET } = await import('../route');

const AGENT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const db = {};

function get(query: string) {
  return GET(new NextRequest(`https://agiworkforce.com/api/schedules${query}`));
}

describe('GET /api/schedules for an agent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.getUserScopedDb.mockResolvedValue({ db, userId: 'user-1', surface: 'web' });
    mocks.listSchedules.mockResolvedValue([]);
  });

  it("lists one agent's schedules for its Upcoming tab", async () => {
    const response = await get(`?agentId=${AGENT}`);

    expect(response.status).toBe(200);
    expect(mocks.listSchedules).toHaveBeenCalledWith(
      db,
      'user-1',
      expect.objectContaining({ agentId: AGENT }),
    );
  });

  it('lists every schedule when no agent is named', async () => {
    await get('');
    expect(mocks.listSchedules).toHaveBeenCalledWith(
      db,
      'user-1',
      expect.objectContaining({ agentId: null }),
    );
  });

  it('refuses an agent id that is not one', async () => {
    const response = await get('?agentId=everyone');

    expect(response.status).toBe(400);
    expect(mocks.listSchedules).not.toHaveBeenCalled();
  });
});
