// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { getProviderPurchaseRates } from '@agiworkforce/model-registry';
import { setPlanBreakerAllowance } from '@/test/plan-breaker-allowance';

type UsageLimitPromotionServiceModule =
  typeof import('@/lib/services/usage-limit-promotion-service');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type ProductAnalyticsModule = typeof import('@/lib/server/product-analytics');
type AutoReloadServiceModule = typeof import('@/lib/services/auto-reload-service');
type LoggerModule = typeof import('@/lib/logger');

/**
 * Lease recovery against PostgreSQL (0449): a turn whose process died gets
 * estimated cost rows, and a turn that finishes late replaces them with its
 * measured cost instead of adding to them. Every case rolls back.
 */
const connectionString = process.env['AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
if (connectionString) {
  const address = new URL(connectionString);
  if (!LOCAL_HOSTS.has(address.hostname) || !/^\/[a-z0-9_]+_test$/.test(address.pathname)) {
    throw new Error(
      'The ledger fixture runs only against a local database whose name ends in _test.',
    );
  }
}

const auditDb = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => {
    if (!auditDb.current) throw new Error('fixture database is not bound');
    return auditDb.current;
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
  type ManagedUsageRequestReservation,
} from '@/lib/services/managed-usage-request-service';

const USER = 'lease-recovery-cost-owner';
const HASH = 'd'.repeat(64);
const KEY = 'agi.chat.web.send.turn-process-lost';
const TURN_MICROUSD = 91_404;
const OBSERVED_MICROUSD = 12_000;

class RolledBack extends Error {}

interface CostRow {
  source_ref: string;
  provider_estimated_cost_microusd: string;
  customer_canonical_microusd: string;
  task_outcome: string;
  reason: string | null;
  estimate: string | null;
}

async function inAccount(
  db: DatabaseAdapter,
  work: (tx: DatabaseAdapter) => Promise<void>,
): Promise<void> {
  resetManagedUsageLedgerProbeForTests();
  await expect(
    db.transaction(async (tx) => {
      auditDb.current = tx;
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
      await setPlanBreakerAllowance(tx);
      await work(tx);
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
  auditDb.current = undefined;
}

/** A tool turn two steps in: the first step returned and recorded its spend, the second was in flight. */
async function turnThatLostItsProcess(
  tx: DatabaseAdapter,
): Promise<ManagedUsageRequestReservation> {
  const reservation = await reserveManagedUsageRequest({
    db: tx,
    userId: USER,
    organizationId: null,
    idempotencyKey: KEY,
    requestHash: HASH,
    provider: 'openai',
    model: 'fixture-model',
    estimatedCostMicrousd: TURN_MICROUSD,
    leaseSeconds: 86_400,
    planTier: 'premium',
    isFlagship: false,
  });
  await markManagedUsageProviderStarted(reservation);
  for (const [n, observed] of [
    [1, 0],
    [2, OBSERVED_MICROUSD],
  ] as const) {
    await reserveManagedUsageProviderStep({
      reservation,
      operationKey: `provider:${n}`,
      estimatedCostMicrousd: TURN_MICROUSD,
      planTier: 'premium',
      isFlagship: false,
      observedCostMicrousd: observed,
    });
  }
  await tx.execute(
    `update public.managed_usage_requests
        set lease_expires_at = now() - interval '1 second'
      where user_id = $1 and idempotency_key = $2`,
    [USER, KEY],
  );
  const [recovered] = await tx.query<{ count: number }>(
    `select public.recover_stale_managed_usage_requests(10) as count`,
  );
  expect(Number(recovered?.count)).toBe(1);
  return reservation;
}

async function costRows(tx: DatabaseAdapter): Promise<CostRow[]> {
  return tx.query<CostRow>(
    `select source_ref, provider_estimated_cost_microusd::text, customer_canonical_microusd::text,
            task_outcome, metadata->>'absorbedReason' as reason,
            metadata->>'recoveryEstimate' as estimate
       from public.provider_cost_events
      where user_id = $1 and task_ref = $2
      order by source_ref`,
    [USER, HASH],
  );
}

async function hold(tx: DatabaseAdapter): Promise<number> {
  const [row] = await tx.query<{ held: string }>(
    `select estimated_cost_microusd::text as held from public.managed_usage_requests
      where user_id = $1 and idempotency_key = $2`,
    [USER, KEY],
  );
  return Number(row?.held);
}

const CANONICAL = `managed_usage:${USER}:${KEY}:${HASH}`;
const IN_FLIGHT = `absorbed_managed_usage:${USER}:${KEY}:${HASH}:lease_recovery`;

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!connectionString)('lease recovery records the cost of a lost process', () => {
  let db: DatabaseAdapter;
  beforeAll(() => {
    db = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString!,
      poolSize: 1,
      statementTimeoutMs: 30_000,
    });
  });
  afterAll(async () => {
    await db?.dispose();
  });

  it('books the settled spend and the in-flight call, together within the hold', async () => {
    await inAccount(db, async (tx) => {
      await turnThatLostItsProcess(tx);
      const held = await hold(tx);
      const rows = await costRows(tx);
      expect(rows.map((row) => row.source_ref)).toEqual([IN_FLIGHT, CANONICAL]);

      const [inFlight, settled] = rows;
      expect(settled).toMatchObject({
        task_outcome: 'undelivered',
        estimate: 'true',
        provider_estimated_cost_microusd: String(OBSERVED_MICROUSD),
        customer_canonical_microusd: String(OBSERVED_MICROUSD),
      });
      expect(inFlight).toMatchObject({
        task_outcome: 'undelivered',
        reason: 'process_lost',
        estimate: 'true',
        customer_canonical_microusd: '0',
      });
      // One call's admission hold, and never past what the hold leaves.
      const absorbed = Number(inFlight?.provider_estimated_cost_microusd);
      expect(absorbed).toBe(Math.min(TURN_MICROUSD, held - OBSERVED_MICROUSD));
      expect(OBSERVED_MICROUSD + absorbed).toBeLessThanOrEqual(held);

      const [booked] = await tx.query<{ absorbed: string }>(
        `select absorbed_cost_microusd::text as absorbed from public.managed_usage_requests
          where user_id = $1 and idempotency_key = $2`,
        [USER, KEY],
      );
      expect(Number(booked?.absorbed)).toBe(absorbed);
    });
  });

  it('lets a turn that finishes late replace the estimates with its measured cost', async () => {
    await inAccount(db, async (tx) => {
      const reservation = await turnThatLostItsProcess(tx);
      await finalizeManagedUsageRequest({
        ...reservation,
        outcome: 'completed',
        actualCostMicrousd: 40_000,
        providerCostMicrousd: 40_000,
      });
      const rows = await costRows(tx);
      const counted = rows.reduce(
        (total, row) => total + Number(row.provider_estimated_cost_microusd),
        0,
      );
      const paid = 40_000 + Math.round(40_000 * getProviderPurchaseRates('openai').salesTax);
      expect(counted).toBe(paid);
      const canonical = rows.find((row) => row.source_ref === CANONICAL);
      expect(canonical?.provider_estimated_cost_microusd).toBe(String(paid));
      expect(canonical?.estimate).toBeNull();
      for (const row of rows.filter((candidate) => candidate.source_ref !== CANONICAL)) {
        expect(row.source_ref.endsWith(':superseded')).toBe(true);
      }
    });
  });

  it('writes nothing for a turn whose provider never started', async () => {
    await inAccount(db, async (tx) => {
      await reserveManagedUsageRequest({
        db: tx,
        userId: USER,
        organizationId: null,
        idempotencyKey: KEY,
        requestHash: HASH,
        provider: 'openai',
        model: 'fixture-model',
        estimatedCostMicrousd: TURN_MICROUSD,
        leaseSeconds: 86_400,
        planTier: 'premium',
        isFlagship: false,
      });
      await tx.execute(
        `update public.managed_usage_requests set lease_expires_at = now() - interval '1 second'
          where user_id = $1 and idempotency_key = $2`,
        [USER, KEY],
      );
      await tx.query(`select public.recover_stale_managed_usage_requests(10)`);
      expect(await costRows(tx)).toEqual([]);
    });
  });
});
