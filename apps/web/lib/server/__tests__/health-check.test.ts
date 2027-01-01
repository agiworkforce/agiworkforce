import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  catalogStripePrice,
  clearStripeCatalogPrices,
  retiredStripePrice,
} from '@/test/stripe-catalog-prices';
import type { StripePriceLike } from '@/lib/stripe-price-registry';
type ScanModule0 = typeof import('@agiworkforce/types');

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  neonQuery: vi.fn(),
  getKeyValueStore: vi.fn(),
  getDefaultModelFor: vi.fn(),
  getModelMetadataById: vi.fn(),
  isModelLive: vi.fn(),
  listManagedRoutesForModel: vi.fn(),
  listAvailableManagedProviderIds: vi.fn(),
  getProviderAvailabilityMap: vi.fn(),
  readJobQueueStats: vi.fn(),
  getStripeClientOrNull: vi.fn(),
  checkIdentityReachable: vi.fn(),
}));

vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: vi.fn(() => ({ query: mocks.neonQuery })) }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/key-value', () => ({ getKeyValueStore: mocks.getKeyValueStore }));
vi.mock('@/lib/server/stripe-client', () => ({
  getStripeClientOrNull: mocks.getStripeClientOrNull,
}));
vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  getDefaultModelFor: mocks.getDefaultModelFor,
  getModelMetadataById: mocks.getModelMetadataById,
  isModelLive: mocks.isModelLive,
  listManagedRoutesForModel: mocks.listManagedRoutesForModel,
}));
vi.mock('@/lib/services/provider-adapter-service', () => ({
  listAvailableManagedProviderIds: mocks.listAvailableManagedProviderIds,
}));
vi.mock('@/lib/services/provider-availability-service', () => ({
  getProviderAvailabilityMap: mocks.getProviderAvailabilityMap,
}));
vi.mock('@/lib/jobs/job-service', () => ({ readJobQueueStats: mocks.readJobQueueStats }));
vi.mock('@/lib/server/identity', () => ({
  getIdentityAuthorizedParties: vi.fn(),
  getIdentityProvider: () => ({
    canVerifySessionTokens: () => Boolean(process.env['CLERK_SECRET_KEY']),
    checkReachable: mocks.checkIdentityReachable,
  }),
  getIdentityUser: vi.fn(),
  getRequestIdentity: vi.fn(),
  verifyIdentitySessionToken: vi.fn(),
}));

import { createMemoryKeyValueStore } from '@agiworkforce/key-value';

import { noteDatabaseFailure } from '@/lib/server/db-connection-error';

import { NOT_CONFIGURED, getCachedNoticeHealthChecks, runHealthChecks } from '../health-check';

const ROUTED_PROVIDER = 'provider-under-test';
const OTHER_PROVIDER = 'second-provider';

const RETRIEVAL_READY = {
  missing_relations: 0,
  full_text_index: true,
  embedding_index: true,
  vector_extension: true,
} as const;

function healthyQueue(queue: string) {
  return { queue, queued: 0, running: 0, dead: 0, oldestQueuedAgeMs: 0, stuck: 0 };
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env['DATABASE_URL'] = 'postgresql://test:test@localhost/test';
  process.env['UPSTASH_REDIS_REST_URL'] = 'https://redis.example.test';
  process.env['UPSTASH_REDIS_REST_TOKEN'] = 'test-token';
  process.env['NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY'] = 'pk_test_health';
  process.env['CLERK_SECRET_KEY'] = 'sk_test_health';
  mocks.getKeyValueStore.mockReturnValue(createMemoryKeyValueStore());
  mocks.neonQuery.mockImplementation(async (sql: string) =>
    sql.includes('missing_relations') ? [RETRIEVAL_READY] : [{ '?column?': 1 }],
  );
  mocks.getDefaultModelFor.mockReturnValue('model-under-test');
  mocks.getModelMetadataById.mockReturnValue({ id: 'model-under-test' });
  mocks.isModelLive.mockReturnValue(true);
  mocks.listManagedRoutesForModel.mockReturnValue([
    { routeId: 'route-a', provider: ROUTED_PROVIDER },
    { routeId: 'route-b', provider: OTHER_PROVIDER },
  ]);
  mocks.listAvailableManagedProviderIds.mockReturnValue(new Set([ROUTED_PROVIDER, OTHER_PROVIDER]));
  mocks.getProviderAvailabilityMap.mockResolvedValue({});
  mocks.readJobQueueStats.mockResolvedValue([healthyQueue('default')]);
  mocks.getStripeClientOrNull.mockReturnValue(null);
  mocks.checkIdentityReachable.mockResolvedValue(undefined);
});

describe('capability health checks', () => {
  it('reports every capability healthy when each dependency answers', async () => {
    const result = await runHealthChecks();

    expect(result.checks.chat.status).toBe('healthy');
    expect(result.checks.work.status).toBe('healthy');
    expect(result.checks.voice.status).toBe('healthy');
    expect(result.checks.search.status).toBe('healthy');
  });

  it('reports account email as not configured, without degrading the platform, while no sender is set', async () => {
    mocks.getStripeClientOrNull.mockReturnValue({
      products: { list: vi.fn().mockResolvedValue({ data: [] }) },
      prices: { list: () => (async function* () {})() },
    });
    vi.stubEnv('RESEND_API_KEY', '');
    vi.stubEnv('AGI_NOTIFICATIONS_FROM_EMAIL', '');

    const unsent = await runHealthChecks();

    expect(unsent.checks.email).toEqual({ status: 'healthy', message: NOT_CONFIGURED });
    expect(unsent.status).toBe('healthy');

    vi.stubEnv('RESEND_API_KEY', 're_test_key');
    vi.stubEnv('AGI_NOTIFICATIONS_FROM_EMAIL', 'notices@agiworkforce.com');

    vi.stubEnv('AGI_SUPPORT_FROM_EMAIL', 'support@agiworkforce.com');
    vi.stubEnv('AGI_SUPPORT_FALLBACK_EMAIL', 'desk@agiworkforce.com');

    expect((await runHealthChecks()).checks.email).toEqual({ status: 'healthy' });
    vi.unstubAllEnvs();
  });

  it.each(['AGI_SUPPORT_FROM_EMAIL', 'AGI_SUPPORT_FALLBACK_EMAIL'])(
    'does not call email configured while %s, which every alert uses, is left to its default',
    async (missing) => {
      vi.stubEnv('RESEND_API_KEY', 're_test_key');
      vi.stubEnv('AGI_NOTIFICATIONS_FROM_EMAIL', 'notices@agiworkforce.com');
      vi.stubEnv('AGI_SUPPORT_FROM_EMAIL', 'support@agiworkforce.com');
      vi.stubEnv('AGI_SUPPORT_FALLBACK_EMAIL', 'desk@agiworkforce.com');
      vi.stubEnv(missing, '');

      expect((await runHealthChecks()).checks.email).toEqual({
        status: 'healthy',
        message: NOT_CONFIGURED,
      });
      vi.unstubAllEnvs();
    },
  );

  it('keeps sending support mail from the default address while its names are unset', async () => {
    vi.stubEnv('RESEND_API_KEY', 're_test_key');
    vi.stubEnv('AGI_SUPPORT_FROM_EMAIL', '');
    vi.stubEnv('AGI_SUPPORT_FALLBACK_EMAIL', '');
    const { getHandoffConfig } = await import('@/lib/support/handoff/config');
    expect(getHandoffConfig().emailConfigured).toBe(true);
    vi.unstubAllEnvs();
  });

  it('reports sign-in healthy once the identity provider answers', async () => {
    const result = await runHealthChecks();

    expect(result.checks.identity).toEqual({ status: 'healthy' });
    expect(mocks.checkIdentityReachable).toHaveBeenCalledTimes(1);
    expect(result.dependencies).toContainEqual(
      expect.objectContaining({ id: 'identity', observation: 'ok' }),
    );
  });

  it('marks sign-in unhealthy when the identity provider misses the probe and its retry', async () => {
    mocks.checkIdentityReachable.mockRejectedValue(new Error('503 Service Unavailable'));

    const result = await runHealthChecks();

    expect(mocks.checkIdentityReachable).toHaveBeenCalledTimes(2);
    expect(result.checks.identity).toEqual({ status: 'unhealthy', message: 'unavailable' });
    expect(result.status).toBe('degraded');
    expect(result.dependencies).toContainEqual(
      expect.objectContaining({ id: 'identity', observation: 'failing' }),
    );
  });

  it('keeps sign-in healthy when one identity probe misses and the retry answers', async () => {
    mocks.checkIdentityReachable
      .mockRejectedValueOnce(new Error('probe timed out'))
      .mockResolvedValue(undefined);

    const result = await runHealthChecks();

    expect(result.checks.identity).toEqual({ status: 'healthy' });
    expect(mocks.checkIdentityReachable).toHaveBeenCalledTimes(2);
  });

  it('gives up on an identity provider that never answers instead of holding the endpoint', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    mocks.checkIdentityReachable.mockImplementation(() => new Promise(() => undefined));

    try {
      const pending = runHealthChecks();
      await vi.advanceTimersByTimeAsync(10_000);
      const result = await pending;

      expect(result.checks.identity).toEqual({ status: 'unhealthy', message: 'unavailable' });
      expect(mocks.checkIdentityReachable).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves an unconfigured identity provider to the environment check and calls out to nothing', async () => {
    delete process.env['CLERK_SECRET_KEY'];

    const result = await runHealthChecks();

    expect(mocks.checkIdentityReachable).not.toHaveBeenCalled();
    expect(result.checks.identity).toEqual({ status: 'healthy', message: 'not configured' });
    expect(result.checks.environment.status).toBe('unhealthy');
  });

  it('marks chat and voice unhealthy when no route has a configured provider', async () => {
    mocks.listAvailableManagedProviderIds.mockReturnValue(new Set<string>());

    const result = await runHealthChecks();

    expect(result.checks.chat).toEqual({ status: 'unhealthy', message: 'no configured route' });
    expect(result.checks.voice).toEqual({ status: 'unhealthy', message: 'no configured route' });
  });

  it('marks chat unhealthy when every configured route is degraded', async () => {
    mocks.getProviderAvailabilityMap.mockResolvedValue({
      [ROUTED_PROVIDER]: { state: 'degraded', reason: 'overloaded', until: 'later' },
      [OTHER_PROVIDER]: { state: 'degraded', reason: 'overloaded', until: 'later' },
    });

    const result = await runHealthChecks();

    expect(result.checks.chat).toEqual({ status: 'unhealthy', message: 'every route degraded' });
  });

  it('keeps chat healthy while one configured route is still serving', async () => {
    mocks.getProviderAvailabilityMap.mockResolvedValue({
      [ROUTED_PROVIDER]: { state: 'degraded', reason: 'overloaded', until: 'later' },
    });

    const result = await runHealthChecks();

    expect(result.checks.chat.status).toBe('healthy');
  });

  it('marks a capability unhealthy when its default route is no longer live', async () => {
    mocks.isModelLive.mockReturnValue(false);

    const result = await runHealthChecks();

    expect(result.checks.chat).toEqual({ status: 'unhealthy', message: 'no live default route' });
  });

  it('marks work unhealthy when a queue has stopped draining', async () => {
    mocks.readJobQueueStats.mockResolvedValue([
      {
        queue: 'default',
        queued: 40,
        running: 0,
        dead: 0,
        oldestQueuedAgeMs: 90 * 60_000,
        stuck: 0,
      },
    ]);

    const result = await runHealthChecks();

    expect(result.checks.work).toEqual({
      status: 'unhealthy',
      message: '1 queue(s) not draining',
    });
  });

  it('keeps work healthy for a warning-level backlog, which is not an outage', async () => {
    mocks.readJobQueueStats.mockResolvedValue([
      {
        queue: 'default',
        queued: 3,
        running: 1,
        dead: 0,
        oldestQueuedAgeMs: 20 * 60_000,
        stuck: 0,
      },
    ]);

    const result = await runHealthChecks();

    expect(result.checks.work.status).toBe('healthy');
  });

  it('marks work unhealthy when the queue read itself fails', async () => {
    mocks.readJobQueueStats.mockRejectedValue(new Error('queue unreachable'));

    const result = await runHealthChecks();

    expect(result.checks.work).toEqual({ status: 'unhealthy', message: 'unavailable' });
  });

  it('marks search unhealthy when the retrieval index is absent', async () => {
    mocks.neonQuery.mockImplementation(async (sql: string) =>
      sql.includes('to_regclass') ? [{ missing: 2 }] : [{ '?column?': 1 }],
    );

    const result = await runHealthChecks();

    expect(result.checks.search).toEqual({ status: 'unhealthy', message: 'index schema missing' });
  });

  it('marks search unhealthy when the index probe cannot run', async () => {
    mocks.neonQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('to_regclass')) throw new Error('relation lookup failed');
      return [{ '?column?': 1 }];
    });

    const result = await runHealthChecks();

    expect(result.checks.search).toEqual({ status: 'unhealthy', message: 'unavailable' });
  });
});

describe('overall status', () => {
  it('refuses to report healthy while a capability is down', async () => {
    mocks.readJobQueueStats.mockResolvedValue([
      {
        queue: 'default',
        queued: 40,
        running: 0,
        dead: 0,
        oldestQueuedAgeMs: 90 * 60_000,
        stuck: 0,
      },
    ]);

    const result = await runHealthChecks();

    expect(result.status).toBe('degraded');
  });

  it('reports unhealthy when core serving fails, whatever the capabilities say', async () => {
    mocks.neonQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('to_regclass')) return [{ missing: 0 }];
      throw new Error('database unreachable');
    });

    const result = await runHealthChecks();

    expect(result.status).toBe('unhealthy');
  });

  it('never calls a provider to decide whether chat is serving', async () => {
    await runHealthChecks();

    expect(mocks.getProviderAvailabilityMap).toHaveBeenCalled();
    expect(mocks.listManagedRoutesForModel).toHaveBeenCalled();
    for (const call of mocks.neonQuery.mock.calls) {
      expect(String(call[0])).not.toMatch(/insert|update|delete/i);
    }
  });
});

describe('billing health', () => {
  const BASIC = 'price_fixture_premium8';

  function stripeAnswering({
    prices = [catalogStripePrice('agi_premium_monthly', BASIC)],
    apiDown = false,
    listDown = false,
  }: {
    prices?: StripePriceLike[];
    apiDown?: boolean;
    listDown?: boolean;
  } = {}) {
    return {
      products: {
        list: apiDown
          ? vi.fn().mockRejectedValue(new Error('stripe unreachable'))
          : vi.fn().mockResolvedValue({ data: [] }),
      },
      prices: {
        list: (params: { active: boolean }) =>
          (async function* () {
            if (listDown) throw new Error('stripe unreachable');
            yield* prices.filter((price) => (price.active !== false) === params.active);
          })(),
      },
    };
  }

  beforeEach(() => clearStripeCatalogPrices());

  it('calls the service healthy without a payment provider only where the deployment sells nothing', async () => {
    mocks.getStripeClientOrNull.mockReturnValue(null);
    vi.stubEnv('STRIPE_CHECKOUT_ENABLED', 'false');
    const closed = await runHealthChecks();
    expect(closed.checks.stripe).toEqual({ status: 'unhealthy', message: 'checkout_closed' });

    vi.stubEnv('STRIPE_CHECKOUT_ENABLED', 'true');
    const open = await runHealthChecks();
    expect(open.checks.stripe).toEqual({ status: 'unhealthy', message: 'unavailable' });

    expect([closed.status, open.status]).toEqual(['healthy', 'degraded']);
  });

  it('reports billing healthy when every keyed price matches the catalog', async () => {
    mocks.getStripeClientOrNull.mockReturnValue(stripeAnswering());

    const result = await runHealthChecks();

    expect(result.checks.stripe).toEqual({ status: 'healthy' });
  });

  it('does not count a catalog point that has no price yet, or a retired price, against billing', async () => {
    mocks.getStripeClientOrNull.mockReturnValue(
      stripeAnswering({
        prices: [retiredStripePrice('price_fixture_premium7', 'premium', 'monthly')],
      }),
    );

    const result = await runHealthChecks();

    expect(result.checks.stripe).toEqual({ status: 'healthy' });
  });

  it('calls billing blocked when a keyed price cannot be sold at the catalog terms', async () => {
    mocks.getStripeClientOrNull.mockReturnValue(
      stripeAnswering({
        prices: [catalogStripePrice('agi_premium_monthly', BASIC, { unit_amount: 700 })],
      }),
    );

    const result = await runHealthChecks();

    expect(result.checks.stripe).toEqual({
      status: 'unhealthy',
      message: 'unavailable',
      blocksBilling: true,
    });
  });

  it('calls billing blocked when Stripe itself does not answer', async () => {
    mocks.getStripeClientOrNull.mockReturnValue(stripeAnswering({ apiDown: true }));

    const result = await runHealthChecks();

    expect(result.checks.stripe).toEqual({
      status: 'unhealthy',
      message: 'unavailable',
      blocksBilling: true,
    });
  });

  it('calls billing blocked when the price list cannot be read and none was read before', async () => {
    mocks.getStripeClientOrNull.mockReturnValue(stripeAnswering({ listDown: true }));

    const result = await runHealthChecks();

    expect(result.checks.stripe).toEqual({
      status: 'unhealthy',
      message: 'unavailable',
      blocksBilling: true,
    });
  });
});

describe('the checks behind the notices on every open page', () => {
  beforeEach(() => vi.stubEnv('AGI_DB_LOW_POWER', '1'));
  afterEach(() => vi.unstubAllEnvs());

  it('leave the database asleep in low power once the probe has found it healthy', async () => {
    await runHealthChecks();
    mocks.neonQuery.mockClear();
    mocks.readJobQueueStats.mockClear();
    mocks.checkIdentityReachable.mockClear();

    const result = await getCachedNoticeHealthChecks();

    expect(result.checks.database.status).toBe('healthy');
    expect(mocks.neonQuery).not.toHaveBeenCalled();
    expect(mocks.readJobQueueStats).not.toHaveBeenCalled();
    expect(mocks.checkIdentityReachable).toHaveBeenCalled();
  });

  it('look at the database themselves while it was last seen failing, so a recovery shows', async () => {
    mocks.neonQuery.mockRejectedValue(new Error('database down'));
    await runHealthChecks();
    mocks.neonQuery.mockImplementation(async (sql: string) =>
      sql.includes('missing_relations') ? [RETRIEVAL_READY] : [{ '?column?': 1 }],
    );

    expect((await getCachedNoticeHealthChecks()).checks.database.status).toBe('healthy');
  });

  it('say when the database was looked at, which was before the rest', async () => {
    await runHealthChecks();
    const result = await getCachedNoticeHealthChecks();
    expect(Date.parse(result.databaseSeenAt!)).toBeLessThanOrEqual(Date.parse(result.timestamp));
  });

  it('look at the database themselves once a request could not reach it', async () => {
    await runHealthChecks();
    noteDatabaseFailure(new Error('canceling statement due to statement timeout'));
    mocks.neonQuery.mockClear();
    await getCachedNoticeHealthChecks();
    expect(mocks.neonQuery).not.toHaveBeenCalled();

    noteDatabaseFailure(Object.assign(new Error('connect failed'), { code: 'ECONNREFUSED' }));
    await getCachedNoticeHealthChecks();
    expect(mocks.neonQuery).toHaveBeenCalled();
  });

  it('always look at the database outside low power', async () => {
    vi.stubEnv('AGI_DB_LOW_POWER', '0');
    await runHealthChecks();
    mocks.neonQuery.mockClear();

    await getCachedNoticeHealthChecks();

    expect(mocks.neonQuery).toHaveBeenCalled();
  });
});
