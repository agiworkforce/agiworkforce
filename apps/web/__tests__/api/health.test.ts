import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NextRequest } from 'next/server';

import { PRODUCTION_DEPENDENCIES } from '@/lib/config/dependency-readiness';
import { logger } from '@/lib/logger';
import { recordConfigurationState } from '@/lib/observability/metrics';
type ScanModule0 = typeof import('@agiworkforce/types');
type ScanModule1 = typeof import('@/lib/server/key-value');
type ScanModule2 = typeof import('@/lib/server/render-cache');

const cacheMocks = vi.hoisted(() => ({ entry: null as unknown }));

vi.mock('@/lib/server/render-cache', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  cachedRenderInput:
    (compute: (...args: unknown[]) => Promise<unknown>) =>
    async (...args: unknown[]) =>
      cacheMocks.entry ?? compute(...args),
}));

const stripeMocks = vi.hoisted(() => ({
  listProducts: vi.fn(),
  // be483f0bbf: the check reads the account's prices into the lookup-key
  // registry with prices.list, active and archived, instead of retrieving
  // configured price ids.
  listPrices: vi.fn((_params: { active: boolean }): readonly StripePriceLike[] => []),
}));

const originalEnv = { ...process.env };

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule7>()),
  withRateLimit: vi.fn(() => null),
}));

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule6>()),
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule4>()),
  getIdentityProvider: () => ({
    canVerifySessionTokens: () => Boolean(process.env['CLERK_SECRET_KEY']),
    checkReachable: async () => undefined,
  }),
}));

vi.mock('stripe', () => ({
  default: class MockStripe {
    products = {
      list: stripeMocks.listProducts,
    };
    prices = {
      list: (params: { active: boolean }) =>
        (async function* () {
          yield* stripeMocks.listPrices(params);
        })(),
    };
  },
}));

const mockNeonQuery = vi.fn().mockResolvedValue([{ '?column?': 1 }]);
vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  getDefaultModelFor: () => 'model-under-test',
  getModelMetadataById: () => ({ id: 'model-under-test' }),
  isModelLive: () => true,
  listManagedRoutesForModel: () => [{ routeId: 'route-a', provider: 'provider-under-test' }],
}));
vi.mock('@/lib/services/provider-adapter-service', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule3>()),
  listAvailableManagedProviderIds: () => new Set(['provider-under-test']),
}));
vi.mock('@/lib/services/provider-availability-service', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule2>()),
  getProviderAvailabilityMap: async () => ({}),
}));
vi.mock('@/lib/jobs/job-service', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule1>()),
  readJobQueueStats: async () => [
    { queue: 'default', queued: 0, running: 0, dead: 0, oldestQueuedAgeMs: 0, stuck: 0 },
  ],
}));
// The cache check is a real round trip, so without a store this suite would be
// measuring whether a test host can reach a Redis that does not exist.
vi.mock('@/lib/server/key-value', async (importOriginal) => {
  const { createMemoryKeyValueStore } = await import('@agiworkforce/key-value');
  const store = createMemoryKeyValueStore();
  return {
    ...(await importOriginal<ScanModule1>()),
    getKeyValueStore: () => store,
  };
});
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  getNeonDb: vi.fn(() => ({
    query: mockNeonQuery,
    execute: vi.fn().mockResolvedValue(1),
    transaction: vi.fn((fn: (db: unknown) => unknown) => fn({})),
    withUser: vi.fn(() => ({})),
    dispose: vi.fn(),
  })),
}));

import { GET, redactPublicCapabilityCheck } from '@/app/api/health/route';
import { READINESS_REFRESH_TIMEOUT_MS, type HealthCheckResult } from '@/lib/server/health-check';
import { LIVE_SIGNAL_STALE_AFTER_SECONDS } from '@/lib/server/render-cache';
import {
  installStripePriceRegistrySnapshot,
  type StripePriceLike,
} from '@/lib/stripe-price-registry';
import { catalogStripePrice, retiredStripePrice } from '@/test/stripe-catalog-prices';
import { CATALOG_PRICE_POINTS } from '@agiworkforce/types';

const CATALOG_PRICES: readonly StripePriceLike[] = CATALOG_PRICE_POINTS.map((point, index) =>
  catalogStripePrice(point.key, `price_fixture_${index}`),
);

describe('Health Check API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cacheMocks.entry = null;
    process.env['DATABASE_URL'] = 'postgresql://test:test@localhost/test';
    process.env['UPSTASH_REDIS_REST_URL'] = 'https://redis.example.test';
    process.env['UPSTASH_REDIS_REST_TOKEN'] = 'test-token';
    process.env['NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY'] = 'pk_test_health';
    process.env['CLERK_SECRET_KEY'] = 'sk_test_health';
    process.env['STRIPE_SECRET_KEY'] = 'sk_test_123';
    installStripePriceRegistrySnapshot(null);
    stripeMocks.listProducts.mockResolvedValue({ data: [] });
    process.env['RESEND_API_KEY'] = 're_test_key';
    process.env['AGI_NOTIFICATIONS_FROM_EMAIL'] = 'notices@agiworkforce.com';
    stripeMocks.listPrices.mockImplementation(({ active }) => (active ? CATALOG_PRICES : []));
    mockNeonQuery.mockImplementation(async (sql: string) =>
      sql.includes('missing_relations')
        ? [
            {
              missing_relations: 0,
              full_text_index: true,
              embedding_index: true,
              vector_extension: true,
            },
          ]
        : [{ '?column?': 1 }],
    );
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  describe('GET /api/health', () => {
    it('should return healthy status when all checks pass', async () => {
      const request = new NextRequest('http://localhost/api/health', {
        method: 'GET',
      });

      const response = await GET(request);
      expect(response.status).toBe(200);

      const data = await response.json();
      expect(data.status).toBe('healthy');
      expect(data.timestamp).toBeDefined();
      expect(data.checks).toBeDefined();
      expect(data.checks.database.status).toBe('healthy');
      expect(data.checks.stripe.status).toBe('healthy');
      expect(data.checks.environment.status).toBe('healthy');
    });

    it('should return unhealthy status when database check fails', async () => {
      mockNeonQuery.mockRejectedValueOnce(new Error('Connection failed'));

      const request = new NextRequest('http://localhost/api/health', {
        method: 'GET',
      });

      const response = await GET(request);
      expect(response.status).toBe(503);

      const data = await response.json();
      expect(data.status).toBe('unhealthy');
      expect(data.checks.database.status).toBe('unhealthy');
      expect(data.checks.database.message).toBe('unavailable');
    });

    it('should return unhealthy status when Stripe check fails', async () => {
      delete process.env['STRIPE_SECRET_KEY'];

      const request = new NextRequest('http://localhost/api/health', {
        method: 'GET',
      });

      const response = await GET(request);

      const data = await response.json();
      expect(data.checks.stripe.status).toBe('unhealthy');
      expect(data.checks.stripe.message).toBe('unavailable');
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ step: 'client' }),
        'Stripe health check failed',
      );
    });

    it('logs the products.list step when listing products is rejected', async () => {
      stripeMocks.listProducts.mockRejectedValueOnce(new Error('boom'));

      const data = await (
        await GET(new NextRequest('http://localhost/api/health', { method: 'GET' }))
      ).json();

      expect(data.checks.stripe).toEqual({ status: 'unhealthy', message: 'unavailable' });
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ step: 'products.list' }),
        'Stripe health check failed',
      );
    });

    it('reports Stripe degraded when the price list cannot be read', async () => {
      stripeMocks.listPrices.mockImplementation(() => {
        throw new Error('No such price list for this Stripe account or mode');
      });

      const response = await GET(new NextRequest('http://localhost/api/health', { method: 'GET' }));
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.status).toBe('degraded');
      expect(data.checks.stripe).toEqual({ status: 'unhealthy', message: 'unavailable' });
      expect(JSON.stringify(data)).not.toContain('No such price');
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ step: 'prices.list' }),
        'Stripe health check failed',
      );
    });

    it('reports Stripe degraded when the read fails after an earlier one succeeded', async () => {
      await GET(new NextRequest('http://localhost/api/health', { method: 'GET' }));
      stripeMocks.listPrices.mockImplementation(() => {
        throw new Error('stripe down');
      });

      const data = await (
        await GET(new NextRequest('http://localhost/api/health', { method: 'GET' }))
      ).json();

      expect(data.checks.stripe).toEqual({ status: 'unhealthy', message: 'unavailable' });
    });

    it('treats an archived earlier price beside a sellable catalog as healthy', async () => {
      stripeMocks.listPrices.mockImplementation(({ active }) =>
        active ? CATALOG_PRICES : [retiredStripePrice('price_retired_yearly', 'premium', 'yearly')],
      );

      const data = await (
        await GET(new NextRequest('http://localhost/api/health', { method: 'GET' }))
      ).json();

      expect(data.checks.stripe).toEqual({ status: 'healthy' });
    });

    it('reports unhealthy when a catalog point carries a price that cannot be sold', async () => {
      const [first, ...rest] = CATALOG_PRICES;
      stripeMocks.listPrices.mockImplementation(({ active }) =>
        active ? [{ ...first!, unit_amount: (first!.unit_amount ?? 0) + 1 }, ...rest] : [],
      );

      const response = await GET(new NextRequest('http://localhost/api/health', { method: 'GET' }));
      const data = await response.json();

      expect(data.checks.stripe).toEqual({ status: 'unhealthy', message: 'unavailable' });
      expect(JSON.stringify(data)).not.toMatch(/sk_|price_|charges/);
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ step: 'price.usable' }),
        'Stripe health check failed',
      );
    });

    it('reports unhealthy when a catalog point carries a price that does not recur', async () => {
      const [first, ...rest] = CATALOG_PRICES;
      stripeMocks.listPrices.mockImplementation(({ active }) =>
        active ? [{ ...first!, type: 'one_time', recurring: null }, ...rest] : [],
      );

      const data = await (
        await GET(new NextRequest('http://localhost/api/health', { method: 'GET' }))
      ).json();

      expect(data.checks.stripe).toEqual({ status: 'unhealthy', message: 'unavailable' });
    });

    it('should return unhealthy status when environment variables are missing', async () => {
      delete process.env['DATABASE_URL'];
      delete process.env['AGI_DATABASE_URL'];

      const request = new NextRequest('http://localhost/api/health', {
        method: 'GET',
      });

      const response = await GET(request);

      const data = await response.json();
      expect(data.checks.environment.status).toBe('unhealthy');
      expect(data.checks.environment.missingCount).toBeGreaterThan(0);
    });

    it('should handle empty result from DB as healthy (no rows found)', async () => {
      mockNeonQuery.mockResolvedValueOnce([]);

      const request = new NextRequest('http://localhost/api/health', {
        method: 'GET',
      });

      const response = await GET(request);

      const data = await response.json();
      expect(data.checks.database.status).toBe('healthy');
    });

    it('forbids caching so an external monitor cannot be answered from a stale copy', async () => {
      const healthy = await GET(new NextRequest('http://localhost/api/health', { method: 'GET' }));
      expect(healthy.status).toBe(200);
      expect(healthy.headers.get('cache-control')).toBe('no-store');

      mockNeonQuery.mockRejectedValueOnce(new Error('Connection failed'));
      const down = await GET(new NextRequest('http://localhost/api/health', { method: 'GET' }));
      expect(down.status).toBe(503);
      expect(down.headers.get('cache-control')).toBe('no-store');
    });

    it('should include timestamp in response', async () => {
      const request = new NextRequest('http://localhost/api/health', {
        method: 'GET',
      });

      const response = await GET(request);
      const data = await response.json();

      expect(data.timestamp).toBeDefined();
      const timestamp = new Date(data.timestamp);
      expect(timestamp.getTime()).not.toBeNaN();
    });

    it('should handle missing Stripe key gracefully', async () => {
      delete process.env['STRIPE_SECRET_KEY'];

      const request = new NextRequest('http://localhost/api/health', {
        method: 'GET',
      });

      const response = await GET(request);
      const data = await response.json();

      expect(data.checks.stripe.status).toBe('unhealthy');
      expect(data.checks.stripe.message).toBe('unavailable');
    });

    it('does not expose internal dependency names or environment variable names', async () => {
      delete process.env['E2B_API_KEY'];
      process.env['AGI_OTEL_EXPORTER_ENDPOINT'] = 'https://otel.example';

      const response = await GET(new NextRequest('http://localhost/api/health', { method: 'GET' }));
      const data = await response.json();

      expect(data.checks.environment).toEqual({ status: 'healthy' });
      expect(JSON.stringify(data)).not.toContain('unreadyDependencies');
      expect(JSON.stringify(data)).not.toContain('E2B_API_KEY');
      expect(JSON.stringify(data)).not.toContain('code_execution');
    });

    it('accounts for every registered dependency without naming one', async () => {
      const response = await GET(new NextRequest('http://localhost/api/health', { method: 'GET' }));
      const data = await response.json();

      const { total, ok, failing, unconfigured, unobserved } = data.dependencyCounts;
      expect(total).toBe(PRODUCTION_DEPENDENCIES.length);
      expect(ok + failing + unconfigured + unobserved).toBe(total);
      const checkNames = Object.keys(data.checks);
      for (const dependency of PRODUCTION_DEPENDENCIES) {
        if (checkNames.includes(dependency.id)) continue;
        expect(JSON.stringify(data)).not.toContain(dependency.id);
      }
    });

    it('counts boot-time configuration findings without naming the component', async () => {
      recordConfigurationState({ component: 'environment-production-values', state: 'invalid' });

      const response = await GET(new NextRequest('http://localhost/api/health', { method: 'GET' }));
      const data = await response.json();

      expect(data.configurationFindings).toBeGreaterThan(0);
      expect(JSON.stringify(data)).not.toContain('environment-production-values');
    });

    it('should handle DB connection failure gracefully', async () => {
      mockNeonQuery.mockRejectedValueOnce(new Error('ECONNREFUSED'));

      const request = new NextRequest('http://localhost/api/health', {
        method: 'GET',
      });

      const response = await GET(request);
      const data = await response.json();

      expect(data.checks.database.status).toBe('unhealthy');
      expect(data.checks.database.message).toBe('unavailable');
    });
  });

  describe('readiness freshness', () => {
    const MS_PER_SECOND = 1_000;

    function cachedHealthyResult(ageSeconds: number): HealthCheckResult {
      return {
        status: 'healthy',
        timestamp: new Date(Date.now() - ageSeconds * MS_PER_SECOND).toISOString(),
        checks: {
          database: { status: 'healthy' },
          stripe: { status: 'healthy' },
          environment: { status: 'healthy' },
        },
      } as HealthCheckResult;
    }

    function databaseProbes(): number {
      return mockNeonQuery.mock.calls.filter(([sql]) => sql === 'select 1').length;
    }

    function healthRequest() {
      return GET(new NextRequest('http://localhost/api/health', { method: 'GET' }));
    }

    it('serves a cached result inside the freshness window without probing again', async () => {
      const cached = cachedHealthyResult(LIVE_SIGNAL_STALE_AFTER_SECONDS - 1);
      cacheMocks.entry = cached;

      const response = await healthRequest();
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.timestamp).toBe(cached.timestamp);
      expect(data.stale).toBeUndefined();
      expect(databaseProbes()).toBe(0);
    });

    it('replaces an expired healthy result with a fresh measurement before answering', async () => {
      const cached = cachedHealthyResult(LIVE_SIGNAL_STALE_AFTER_SECONDS + 1);
      cacheMocks.entry = cached;

      const response = await healthRequest();
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.status).toBe('healthy');
      expect(Date.parse(data.timestamp)).toBeGreaterThan(Date.parse(cached.timestamp));
      expect(data.stale).toBeUndefined();
      expect(databaseProbes()).toBe(1);
    });

    it('reports the fresh failure when an expired healthy result no longer holds', async () => {
      cacheMocks.entry = cachedHealthyResult(LIVE_SIGNAL_STALE_AFTER_SECONDS + 1);
      mockNeonQuery.mockImplementation(async (sql: string) => {
        if (sql === 'select 1') throw new Error('Connection failed');
        return [];
      });

      const response = await healthRequest();
      const data = await response.json();

      expect(response.status).toBe(503);
      expect(data.status).toBe('unhealthy');
      expect(data.checks.database.status).toBe('unhealthy');
    });

    it('refuses readiness on an expired result when the shared refresh misses its budget', async () => {
      const cached = cachedHealthyResult(LIVE_SIGNAL_STALE_AFTER_SECONDS + 1);
      cacheMocks.entry = cached;
      let releaseDatabase: (rows: unknown[]) => void = () => {};
      const hangingDatabase = new Promise<unknown[]>((resolve) => {
        releaseDatabase = resolve;
      });
      const answer = mockNeonQuery.getMockImplementation();
      mockNeonQuery.mockImplementation((sql: string) =>
        sql === 'select 1' ? hangingDatabase : answer?.(sql),
      );

      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        const first = healthRequest();
        const second = healthRequest();
        await vi.advanceTimersByTimeAsync(READINESS_REFRESH_TIMEOUT_MS + 1);
        const [firstResponse, secondResponse] = await Promise.all([first, second]);

        for (const response of [firstResponse, secondResponse]) {
          const data = await response.json();
          expect(response.status).toBe(503);
          expect(data.stale).toBe(true);
          expect(data.timestamp).toBe(cached.timestamp);
        }
        expect(databaseProbes()).toBe(1);
      } finally {
        releaseDatabase([{ '?column?': 1 }]);
        vi.useRealTimers();
      }

      const recovered = await healthRequest();
      expect(recovered.status).toBe(200);
      expect((await recovered.json()).stale).toBeUndefined();
    });
  });
});

describe('public health capability messages', () => {
  it('replaces an internal finding with a generic unhealthy message', () => {
    expect(
      redactPublicCapabilityCheck({
        status: 'unhealthy',
        message: '1 queue(s) not draining',
      }),
    ).toEqual({ status: 'unhealthy', message: 'unavailable' });
    expect(
      redactPublicCapabilityCheck({ status: 'unhealthy', message: 'index schema missing' }),
    ).toEqual({ status: 'unhealthy', message: 'unavailable' });
  });

  it('keeps generic messages and drops a detail on a healthy check', () => {
    expect(
      redactPublicCapabilityCheck({
        status: 'unhealthy',
        message: 'unavailable',
        blocksBilling: true,
      }),
    ).toEqual({ status: 'unhealthy', message: 'unavailable', blocksBilling: true });
    expect(redactPublicCapabilityCheck({ status: 'healthy', message: 'not configured' })).toEqual({
      status: 'healthy',
      message: 'not configured',
    });
    expect(
      redactPublicCapabilityCheck({ status: 'healthy', message: 'oldest due job has waited 90m' }),
    ).toEqual({ status: 'healthy' });
  });
});

describe('public health route load shape', () => {
  // The checks make 1 + N Stripe API calls plus a database round trip and the
  // answer is identical for every caller, so running them per request turned a
  // public URL into a traffic-proportional load generator against the exact
  // dependencies an incident is already straining. `no-store` on the response
  // means no CDN can dedupe it either, so the memoisation has to be server-side.
  it('serves from the memoised checks, not a fresh run per request', () => {
    const source = readFileSync(resolve(process.cwd(), 'app/api/health/route.ts'), 'utf8');
    expect(source).toContain('readReadinessHealthChecks');
    expect(source).not.toMatch(/\bawait runHealthChecks\(/);
    const checks = readFileSync(resolve(process.cwd(), 'lib/server/health-check.ts'), 'utf8');
    const reader = checks.slice(checks.indexOf('export async function readReadinessHealthChecks'));
    expect(reader).toContain('await getCachedHealthChecks()');
    expect(reader).toContain('refreshForReadiness()');
  });

  it('declares its own duration ceiling instead of inheriting dashboard state', () => {
    const source = readFileSync(resolve(process.cwd(), 'app/api/health/route.ts'), 'utf8');
    expect(source).toMatch(/export const maxDuration = \d+/);
  });
});

type ImportedModule7 = typeof import('@/lib/rate-limit');
type ImportedModule6 = typeof import('@/lib/logger');
type ImportedModule4 = typeof import('@/lib/server/identity');
type ImportedModule3 = typeof import('@/lib/services/provider-adapter-service');
type ImportedModule2 = typeof import('@/lib/services/provider-availability-service');
type ImportedModule1 = typeof import('@/lib/jobs/job-service');
type ImportedModule0 = typeof import('@/lib/server/neon-db');
