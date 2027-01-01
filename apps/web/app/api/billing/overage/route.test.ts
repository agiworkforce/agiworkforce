import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { mockGetUserScopedDb, mockQuery, mockAudit, mockReleased } = vi.hoisted(() => ({
  mockReleased: vi.fn(async () => false),
  mockGetUserScopedDb: vi.fn(),
  mockQuery: vi.fn(),
  mockAudit: vi.fn(async () => {}),
}));

type PlatformLeversModule = typeof import('@/lib/feature-flags/platform-levers');
vi.mock('@/lib/feature-flags/platform-levers', async (importOriginal) => ({
  ...(await importOriginal<PlatformLeversModule>()),
  platformLeverOn: mockReleased,
}));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: (...args: unknown[]) => mockGetUserScopedDb(...args),
}));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/security-audit', () => ({
  recordAuditEvent: mockAudit,
  BLOCK_APPEAL_PATH: '/support',
  logRateLimitExceeded: vi.fn(),
}));

import { GET, PUT } from './route';

function req(method: 'GET' | 'PUT' = 'GET', body?: unknown) {
  return new Request('http://localhost:3000/api/billing/overage', {
    method,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  }) as never;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetUserScopedDb.mockResolvedValue({
    db: { query: mockQuery },
    userId: 'user-1',
    organizationId: null,
  });
});

const row = (state: Record<string, unknown> = {}) => ({
  overage_enabled: false,
  on_hold: false,
  available_microusd: 0,
  plan_tier: 'premium',
  status: 'active',
  stripe_customer_id: 'cus_1',
  stripe_subscription_id: 'sub_1',
  apple_original_transaction_id: null,
  google_purchase_token: null,
  ...state,
});

describe('GET /api/billing/overage', () => {
  it('reads the switch, the balance and the hold through the rls-scoped connection', async () => {
    mockQuery.mockResolvedValue([row({ overage_enabled: true, available_microusd: 5_000_000 })]);

    const response = await GET(req());

    expect(response.status).toBe(200);
    expect(mockQuery.mock.calls[0]?.[1]).toEqual(['user-1']);
    expect(await response.json()).toEqual({
      enabled: true,
      available_microusd: 5_000_000,
      on_hold: false,
      self_serve: true,
    });
  });

  it('says the balance is not available instead of reporting none', async () => {
    mockQuery.mockRejectedValue(new Error('ledger down'));

    expect((await GET(req())).status).toBe(503);
  });

  it.each([true, false])('offers credits on Free only once released (%s)', async (released) => {
    mockReleased.mockResolvedValue(released);
    mockQuery.mockResolvedValue([row({ plan_tier: null, status: null, on_hold: true })]);

    expect(await (await GET(req())).json()).toMatchObject({ on_hold: true, self_serve: released });
  });
});

describe('PUT /api/billing/overage', () => {
  it.each([true, false])(
    'sets the account switch, with or without a plan (%s)',
    async (enabled) => {
      mockQuery
        .mockResolvedValueOnce([{ id: 'user-1' }])
        .mockResolvedValueOnce([row({ plan_tier: null, status: null, overage_enabled: enabled })]);

      const response = await PUT(req('PUT', { enabled }));

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ enabled });
      expect(mockQuery.mock.calls[0]?.[0]).toContain('update public.profiles');
      expect(mockQuery.mock.calls[0]?.[1]).toEqual(['user-1', enabled]);
      expect(mockAudit).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-1', eventType: 'plan_changed' }),
      );
    },
  );

  it('keeps a saved switch when the balance cannot be read after it', async () => {
    mockQuery.mockResolvedValueOnce([{ id: 'user-1' }]).mockRejectedValue(new Error('ledger down'));

    const response = await PUT(req('PUT', { enabled: true }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ enabled: true });
  });

  it('says so when the account could not be updated, and records no change', async () => {
    mockQuery.mockResolvedValueOnce([]);

    const response = await PUT(req('PUT', { enabled: true }));

    expect(response.status).toBe(503);
    expect(mockAudit).not.toHaveBeenCalled();
  });
});
