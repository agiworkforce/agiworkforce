// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { getProviderPurchaseRates } from '@agiworkforce/model-registry';

type UsageLimitPromotionServiceModule =
  typeof import('@/lib/services/usage-limit-promotion-service');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type ProductAnalyticsModule = typeof import('@/lib/server/product-analytics');
type AutoReloadServiceModule = typeof import('@/lib/services/auto-reload-service');
type LoggerModule = typeof import('@/lib/logger');
type KeyValueModule = typeof import('@/lib/server/key-value');

/**
 * The managed usage service against real PostgreSQL, with the failure injected
 * at the provider: `AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL` holds the full
 * chain and `AGI_LEDGER_0425_TEST_DATABASE_URL` stops at 0425, the schema
 * production is recorded at. Every case rolls back.
 */
const fullChainUrl = process.env['AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL'];
const productionShapeUrl = process.env['AGI_LEDGER_0425_TEST_DATABASE_URL'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
for (const url of [fullChainUrl, productionShapeUrl]) {
  if (!url) continue;
  const address = new URL(url);
  if (!LOCAL_HOSTS.has(address.hostname) || !/^\/[a-z0-9_]+_test$/.test(address.pathname)) {
    throw new Error(
      'The ledger fixture runs only against a local database whose name ends in _test.',
    );
  }
}

const cogsDb = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/key-value', async (importOriginal) => {
  const { createMemoryKeyValueStore } = await import('@agiworkforce/key-value');
  const store = createMemoryKeyValueStore();
  return { ...(await importOriginal<KeyValueModule>()), getKeyValueStore: () => store };
});
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => {
    if (!cogsDb.current) throw new Error('fixture database is not bound');
    return cogsDb.current;
  },
}));
vi.mock('@/lib/server/product-analytics', async (importOriginal) => ({
  ...(await importOriginal<ProductAnalyticsModule>()),
  trackMeteredCapability: vi.fn(),
  trackAuditedProductEvent: vi.fn(),
}));
vi.mock('@/lib/services/auto-reload-service', async (importOriginal) => ({
  ...(await importOriginal<AutoReloadServiceModule>()),
  maybeTriggerAutoReload: vi.fn(),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/services/usage-limit-promotion-service', async (importOriginal) => ({
  ...(await importOriginal<UsageLimitPromotionServiceModule>()),
  resolvePromotionalCaps: vi.fn(async ({ caps }: { caps: unknown }) => caps),
}));

import {
  finalizeManagedUsageRequest,
  markManagedUsageProviderStarted,
  reserveManagedUsageProviderStep,
  reserveManagedUsageRequest,
  resetManagedUsageLedgerProbeForTests,
} from '@/lib/services/managed-usage-request-service';

const USER = 'ledger-service-owner';
const HASH = 'a'.repeat(64);

class RolledBack extends Error {}

async function inAccount(
  db: DatabaseAdapter,
  work: (tx: DatabaseAdapter) => Promise<void>,
): Promise<void> {
  resetManagedUsageLedgerProbeForTests();
  await expect(
    db.transaction(async (tx) => {
      cogsDb.current = tx;
      await tx.execute(`insert into public.profiles (id) values ($1) on conflict do nothing`, [
        USER,
      ]);
      await tx.execute(
        `insert into public.token_credits
           (user_id, period_start, period_end, credits_allocated_cents, credits_allocated_microusd)
         values ($1, now() - interval '1 day', now() + interval '29 days', 1000, 10000000)`,
        [USER],
      );
      await tx.execute(`select set_config('request.jwt.claim.sub', $1, true)`, [USER]);
      await work(tx);
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
  cogsDb.current = undefined;
}

function turnOn(tx: DatabaseAdapter, key: string, extra: Record<string, unknown> = {}) {
  return reserveManagedUsageRequest({
    db: tx,
    userId: USER,
    organizationId: null,
    idempotencyKey: key,
    requestHash: HASH,
    provider: 'openai',
    model: 'fixture-model',
    estimatedCostMicrousd: 91_404,
    leaseSeconds: 86_400,
    planTier: 'premium',
    isFlagship: false,
    ...extra,
  });
}

function open(url: string): DatabaseAdapter {
  return createDatabaseClient({
    provider: 'postgres',
    connectionString: url,
    poolSize: 1,
    statementTimeoutMs: 30_000,
  });
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!fullChainUrl)('the managed usage service on the full chain', () => {
  let db: DatabaseAdapter;
  beforeAll(() => {
    db = open(fullChainUrl!);
  });
  afterAll(async () => {
    await db?.dispose();
  });

  it('writes a provider failure after output as an absorbed, uncharged cost row', async () => {
    await inAccount(db, async (tx) => {
      const reservation = await turnOn(tx, 'agi.chat.web.send.turn-absorbed');
      await markManagedUsageProviderStarted(reservation);
      // The fault: the provider stream fails after producing output.
      const finalization = await finalizeManagedUsageRequest({
        ...reservation,
        outcome: 'failed',
        actualCostMicrousd: 0,
        absorbedProviderCostMicrousd: 31_250,
        absorbedReason: 'provider_failed_after_output',
      });
      expect(finalization.requestStatus).toBe('released');

      const [account] = await tx.query<{ used: string }>(
        `select credits_used_microusd as used from public.token_credits where user_id = $1`,
        [USER],
      );
      expect(Number(account?.used)).toBe(0);
      const [event] = await tx.query<Record<string, unknown>>(
        `select task_outcome, provider_cost_cents, billed_cents, customer_canonical_microusd,
                provider_estimated_cost_microusd, metadata->>'absorbedReason' as reason, user_id
           from public.provider_cost_events
          where source_ref = $1`,
        [`absorbed_managed_usage:${USER}:agi.chat.web.send.turn-absorbed:${HASH}`],
      );
      expect(event).toMatchObject({
        task_outcome: 'undelivered',
        billed_cents: 0,
        reason: 'provider_failed_after_output',
        user_id: USER,
      });
      expect(Number(event?.['provider_estimated_cost_microusd'])).toBe(
        31_250 + Math.round(31_250 * getProviderPurchaseRates('openai').salesTax),
      );
      expect(Number(event?.['customer_canonical_microusd'])).toBe(0);
      const [summary] = await tx.query<{ absorbed: string }>(
        `select absorbed_provider_cost_cents as absorbed
           from public.cogs_summary(now() - interval '1 hour', now() + interval '1 hour')`,
      );
      expect(Number(summary?.absorbed)).toBeGreaterThanOrEqual(3);
    });
  });

  it('charges what the period has left and records the rest as uncollected', async () => {
    await inAccount(db, async (tx) => {
      await tx.execute(
        `update public.token_credits
            set credits_allocated_microusd = 100000, credits_allocated_cents = 10
          where user_id = $1`,
        [USER],
      );
      const reservation = await turnOn(tx, 'agi.chat.web.send.turn-shortfall');
      await markManagedUsageProviderStarted(reservation);
      await finalizeManagedUsageRequest({
        ...reservation,
        outcome: 'completed',
        actualCostMicrousd: 150_000,
        providerCostMicrousd: 120_000,
      });

      const [event] = await tx.query<Record<string, string>>(
        `select customer_canonical_microusd as charged, metadata->>'uncollectedMicrousd' as uncollected
           from public.provider_cost_events where source_ref = $1`,
        [`managed_usage:${USER}:agi.chat.web.send.turn-shortfall:${HASH}`],
      );
      expect(Number(event?.['charged'])).toBe(100_000);
      expect(Number(event?.['uncollected'])).toBe(50_000);
      const [account] = await tx.query<{ used: string }>(
        `select credits_used_microusd as used from public.token_credits where user_id = $1`,
        [USER],
      );
      expect(Number(account?.used)).toBe(100_000);
    });
  });
});

// llm-guardrail-allow: requires a local disposable _test database at 0425; every case rolls back.
describe.skipIf(!productionShapeUrl)('the same code on the 0425 schema', () => {
  let db: DatabaseAdapter;
  beforeAll(() => {
    db = open(productionShapeUrl!);
  });
  afterAll(async () => {
    await db?.dispose();
  });

  it('reserves a child with a parent key and admits a step with spend, as 0420 does', async () => {
    await inAccount(db, async (tx) => {
      const [probe] = await tx.query<{ has0426: boolean }>(
        `select to_regprocedure('public.reserve_managed_usage_request_with_limits_microusd(text,text,text,text,text,bigint,text,integer,bigint,bigint,bigint,boolean,bigint,text)') is not null as has0426`,
      );
      expect(probe?.has0426).toBe(false);

      const parent = await turnOn(tx, 'agi.chat.web.send.turn-0425');
      await markManagedUsageProviderStarted(parent);
      const stepOf = (n: number, observedCostMicrousd: number) =>
        reserveManagedUsageProviderStep({
          reservation: parent,
          operationKey: `provider:${n}`,
          estimatedCostMicrousd: 91_404,
          planTier: 'premium',
          isFlagship: false,
          observedCostMicrousd,
        });
      expect((await stepOf(1, 0)).operationResult).toBe('covered');
      expect((await stepOf(2, 12_000)).operationResult).toBe('extended');

      const child = await turnOn(tx, 'agi.e2b.compute.sandbox-0425', {
        estimatedCostMicrousd: 10_000,
        leaseSeconds: 300,
        parentIdempotencyKey: 'agi.chat.web.send.turn-0425',
      });
      expect(child.estimatedCostMicrousd).toBe(10_000);
    });
  });
});
