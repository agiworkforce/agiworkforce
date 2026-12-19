import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { getBillingPlanPricing } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule5>()),
  withRateLimit: vi.fn(() => null),
  getClientIpForRateLimit: vi.fn(() => '203.0.113.7'),
}));

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule4>()),
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('@/lib/cors', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule3>()),
  handleCorsPreflightRequest: vi.fn(() => null),
  withCorsRoute: (handler: (...args: unknown[]) => unknown) => handler,
}));

const { mockGetClerkAuthUser } = vi.hoisted(() => ({
  mockGetClerkAuthUser: vi.fn(),
}));

vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule2>()),
  getClerkAuthUser: mockGetClerkAuthUser,
}));

vi.mock('@/lib/neon-db', () => ({
  getServiceClient: vi.fn(() => ({})),
}));

const mockNeonQuery = vi.fn();

const ROUTING_PREFERENCES_COLUMN = 'routing_preferences';
const SCOPE_ROLE_STATEMENT = 'set local role app_rls';

function routeQuery(sql: string, params: unknown[]) {
  if (typeof sql === 'string' && sql.includes(ROUTING_PREFERENCES_COLUMN)) {
    return mockNeonQuery(sql, params);
  }
  return Promise.resolve([]);
}

vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule1>()),
  getNeonDb: vi.fn(() => ({
    query: routeQuery,
    execute: vi.fn().mockResolvedValue(1),
    transaction: vi.fn(async (fn: (db: unknown) => unknown) =>
      fn({
        query: routeQuery,
        execute: (sql: string) => {
          if (sql === SCOPE_ROLE_STATEMENT) {
            return Promise.resolve(0);
          }
          return Promise.resolve(1);
        },
      }),
    ),
    withUser: vi.fn(() => ({})),
    dispose: vi.fn(),
  })),
}));

const { mockMeGetSubscription, mockMeGetBalance } = vi.hoisted(() => ({
  mockMeGetSubscription: vi.fn(),
  mockMeGetBalance: vi.fn(),
}));

vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: {
    getSubscription: mockMeGetSubscription,
  },
}));

vi.mock('@/lib/services/credit-service', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  MICROUSD_PER_LEDGER_CENT: 10_000,
  microusdFromLedgerCents: (cents: number) => Math.round(cents) * 10_000,
  ledgerCentsFromMicrousd: (microusd: number) => Math.floor((microusd + 5_000) / 10_000),

  CreditService: {
    getBalance: mockMeGetBalance,
  },
}));

import { GET, OPTIONS } from '@/app/api/me/route';
import { createError } from '@/lib/errors';

describe('Me API', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockGetClerkAuthUser.mockResolvedValue({ userId: 'user-123', email: null });

    mockNeonQuery.mockResolvedValue([{ routing_preferences: null }]);

    mockMeGetSubscription.mockResolvedValue({
      id: 'sub-test',
      user_id: 'user-123',
      plan_tier: 'premium',
      status: 'active',
      current_period_start: new Date('2024-12-01T00:00:00Z'),
      current_period_end: new Date('2024-12-31T00:00:00Z'),
      stripe_subscription_id: 'sub_test123',
      stripe_price_id: 'price_pro_monthly',
    });
    mockMeGetBalance.mockResolvedValue({
      available_cents: 1000,
      used_cents: 200,
      total_cents: 1200,
    });
  });

  describe('GET /api/me', () => {
    describe('Authentication', () => {
      it('should return 200 for authenticated request', async () => {
        const request = new NextRequest('http://localhost/api/me', {
          method: 'GET',
        });

        const response = await GET(request);
        expect(response.status).toBe(200);

        const data = await response.json();
        expect(data.id).toBe('user-123');
      });

      it('should return 401 for unauthenticated request', async () => {
        mockGetClerkAuthUser.mockRejectedValueOnce(createError.unauthorized());

        const request = new NextRequest('http://localhost/api/me', {
          method: 'GET',
        });

        const response = await GET(request);
        expect(response.status).toBe(401);
      });

      it('should return user id from Clerk', async () => {
        const request = new NextRequest('http://localhost/api/me', {
          method: 'GET',
        });

        const response = await GET(request);
        const data = await response.json();

        expect(data.id).toBe('user-123');
      });
    });

    describe('Plan Information', () => {
      it('should include plan information', async () => {
        const request = new NextRequest('http://localhost/api/me', {
          method: 'GET',
        });

        const response = await GET(request);
        const data = await response.json();

        expect(data.plan).toBeDefined();
        expect(data.plan.tier).toBe('premium');
        expect(data.plan.status).toBe('active');
        expect(data.plan.display_name).toBe(getBillingPlanPricing('premium').label);
      });

      it('should default to free tier when subscription is missing', async () => {
        mockMeGetSubscription.mockResolvedValueOnce(null);

        const request = new NextRequest('http://localhost/api/me', {
          method: 'GET',
        });

        const response = await GET(request);
        const data = await response.json();

        expect(data.plan.tier).toBe('free');
        expect(data.plan.status).toBe('none');
      });
    });

    describe('Feature Flags', () => {
      it('should include feature flags', async () => {
        const request = new NextRequest('http://localhost/api/me', {
          method: 'GET',
        });

        const response = await GET(request);
        const data = await response.json();

        expect(data.feature_flags).toBeDefined();
        expect(data.feature_flags.advanced_model_access).toBe(true);
      });

      it('should set advanced_model_access true for the basic tier (2026-07-16 ladder: basic carries pro policy)', async () => {
        mockMeGetSubscription.mockResolvedValueOnce({
          id: 'sub-test',
          user_id: 'user-123',
          plan_tier: 'basic',
          status: 'active',
          current_period_start: new Date('2024-12-01T00:00:00Z'),
          current_period_end: new Date('2024-12-31T00:00:00Z'),
          stripe_subscription_id: 'sub_test123',
          stripe_price_id: 'price_basic_monthly',
        });

        const request = new NextRequest('http://localhost/api/me', {
          method: 'GET',
        });

        const response = await GET(request);
        const data = await response.json();

        expect(data.feature_flags.advanced_model_access).toBe(true);
      });

      it('should enable advanced_model_access for max tier', async () => {
        mockMeGetSubscription.mockResolvedValueOnce({
          id: 'sub-test-max',
          user_id: 'user-123',
          plan_tier: 'max',
          status: 'active',
          current_period_start: new Date('2024-12-01T00:00:00Z'),
          current_period_end: new Date('2024-12-31T00:00:00Z'),
          stripe_subscription_id: 'sub_test_max',
          stripe_price_id: 'price_max_monthly',
        });

        const request = new NextRequest('http://localhost/api/me', {
          method: 'GET',
        });

        const response = await GET(request);
        const data = await response.json();

        expect(data.feature_flags.advanced_model_access).toBe(true);
      });
    });

    describe('Managed usage privacy', () => {
      it('does not expose private credit balance operands', async () => {
        const request = new NextRequest('http://localhost/api/me', {
          method: 'GET',
        });

        const response = await GET(request);
        const data = await response.json();

        expect(data).not.toHaveProperty('credits');
        expect(mockMeGetBalance).not.toHaveBeenCalled();
      });
    });

    describe('Error Handling', () => {
      it('fails closed when subscription entitlement cannot be verified', async () => {
        mockMeGetSubscription.mockRejectedValueOnce(new Error('Subscription fetch failed'));

        const request = new NextRequest('http://localhost/api/me', {
          method: 'GET',
        });

        const response = await GET(request);
        expect(response.status).toBe(500);
        const data = await response.json();
        expect(data).not.toHaveProperty('plan');
      });
    });

    describe('Routing Preferences', () => {
      it('should include routing_preferences from Neon', async () => {
        mockNeonQuery.mockResolvedValueOnce([{ routing_preferences: { us_only: true } }]);

        const request = new NextRequest('http://localhost/api/me', {
          method: 'GET',
        });

        const response = await GET(request);
        const data = await response.json();

        expect(data.routing_preferences).toEqual({ us_only: true });
      });

      it('fails the request rather than answer with an empty profile when the profile read fails', async () => {
        mockNeonQuery.mockRejectedValueOnce(new Error('DB error'));

        const request = new NextRequest('http://localhost/api/me', {
          method: 'GET',
        });

        const response = await GET(request);
        const data = await response.json();

        expect(response.status).toBe(500);
        expect(data.routing_preferences).toBeUndefined();
      });
    });
  });

  describe('OPTIONS /api/me', () => {
    it('should handle CORS preflight', async () => {
      const request = new NextRequest('http://localhost/api/me', {
        method: 'OPTIONS',
      });

      const response = await OPTIONS(request);
      expect(response.status).toBe(204);
    });
  });
});

type ImportedModule5 = typeof import('@/lib/rate-limit');
type ImportedModule4 = typeof import('@/lib/logger');
type ImportedModule3 = typeof import('@/lib/cors');
type ImportedModule2 = typeof import('@/lib/api-auth');
type ImportedModule1 = typeof import('@/lib/server/neon-db');
type ImportedModule0 = typeof import('@/lib/services/credit-service');
