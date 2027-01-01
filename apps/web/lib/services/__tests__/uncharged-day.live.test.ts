// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { createMemoryKeyValueStore } from '@agiworkforce/key-value';
import { getDefaultModelFor, getModelMetadataById } from '@agiworkforce/types';

import { allowOnlyTestDatabase } from './fixtures/local-only-network';

type NeonDbModule = typeof import('@/lib/server/neon-db');
type KeyValueModule = typeof import('@/lib/server/key-value');
type AutoReloadServiceModule = typeof import('@/lib/services/auto-reload-service');
type LoggerModule = typeof import('@/lib/logger');
type UsageLimitPromotionServiceModule =
  typeof import('@/lib/services/usage-limit-promotion-service');

/**
 * The daily allowance for uncharged turns against real PostgreSQL: many turns of
 * one account end at once, each on its own connection, and the ledger, its
 * windows and its cost rows say what was charged. Rows are committed, and each
 * case removes its account.
 */
const connectionString = allowOnlyTestDatabase(
  process.env['AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL'],
);

const world = vi.hoisted(() => ({ db: null as unknown, store: null as unknown }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => world.db,
}));
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<KeyValueModule>()),
  getKeyValueStore: () => world.store,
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

import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import { getRollingUsage } from '@/lib/server/rolling-usage';
import {
  accumulateObservedProviderUsage,
  createObservedProviderUsage,
  finalizeObservedManagedUsage,
  observedProviderCostMicrousd,
} from '@/lib/services/managed-usage-accounting-service';
import {
  finalizeManagedUsageRequest,
  markManagedUsageProviderStarted,
  recordAbsorbedManagedUsage,
  reserveManagedUsageRequest,
  type ManagedUsageRequestReservation,
} from '@/lib/services/managed-usage-request-service';
import { admitSecondTry, unchargedDayMicrousd } from '@/lib/services/uncharged-day';

const ALLOWANCE = unchargedDayMicrousd('premium');
const HASH = 'e'.repeat(64);
const MODEL = getModelMetadataById(getDefaultModelFor('premium', 'chat')!)!;

// llm-guardrail-allow: requires a local disposable _test database holding the full chain.
describe.skipIf(!connectionString)("an account's uncharged turns on the full chain", () => {
  let db: DatabaseAdapter;
  let userId: string;

  beforeAll(() => {
    db = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString!,
      poolSize: 20,
      statementTimeoutMs: 30_000,
    });
    world.db = db;
  });
  afterAll(async () => {
    await db?.dispose();
  });

  beforeEach(async () => {
    world.store = createMemoryKeyValueStore();
    userId = `uncharged-day-${randomUUID()}`;
    await db.execute(`insert into public.profiles (id) values ($1)`, [userId]);
    await db.execute(
      `insert into public.subscriptions (user_id, plan_tier, status) values ($1, 'premium', 'active')`,
      [userId],
    );
    await db.execute(
      `insert into public.token_credits
         (user_id, period_start, period_end, credits_allocated_cents, credits_allocated_microusd)
       values ($1, now() - interval '1 day', now() + interval '29 days', 2000, 20000000)`,
      [userId],
    );
  });
  afterEach(async () => {
    for (const table of [
      'provider_cost_events',
      'credit_transactions',
      'managed_usage_requests',
      'managed_usage_plan_breaker_holds',
      'managed_usage_plan_daily_accounts',
      'token_credits',
      'subscriptions',
    ]) {
      await db.execute(`delete from public.${table} where user_id = $1`, [userId]);
    }
    await db.execute(`delete from public.profiles where id = $1`, [userId]);
  });

  async function begin(
    holdMicrousd: number,
    idempotencyKey = `agi.chat.web.${randomUUID()}`,
  ): Promise<ManagedUsageRequestReservation> {
    const reservation = await reserveManagedUsageRequest({
      db: createClaimedUserScopedDb(db, { userId, organizationId: null }),
      userId,
      organizationId: null,
      idempotencyKey,
      requestHash: HASH,
      provider: MODEL.provider,
      model: MODEL.id,
      estimatedCostMicrousd: holdMicrousd,
      leaseSeconds: 900,
      planTier: 'premium',
      isFlagship: false,
    });
    await markManagedUsageProviderStarted(reservation);
    return reservation;
  }

  const endEmpty = (
    reservation: ManagedUsageRequestReservation,
    costMicrousd: number,
    extra: { neverCharged?: boolean } = {},
  ) =>
    finalizeManagedUsageRequest({
      ...reservation,
      outcome: 'failed',
      attempt: { outcome: 'failed', errorClass: 'empty_response' },
      actualCostMicrousd: 0,
      absorbedProviderCostMicrousd: costMicrousd,
      absorbedReason: 'provider_failed_after_output',
      ...extra,
    });

  async function books() {
    const [row] = await db.query<Record<string, string>>(
      `select coalesce(sum(provider_estimated_cost_microusd)
                filter (where source_ref like 'absorbed%'), 0)::text as absorbed,
              coalesce(sum(customer_canonical_microusd), 0)::text as charged,
              count(*)::text as rows
         from public.provider_cost_events where user_id = $1`,
      [userId],
    );
    const [credits] = await db.query<{ used: string }>(
      `select credits_used_microusd::text as used from public.token_credits where user_id = $1`,
      [userId],
    );
    const week = await getRollingUsage(db, userId, 168, false);
    return {
      absorbed: Number(row!['absorbed']),
      charged: Number(row!['charged']),
      rows: Number(row!['rows']),
      used: Number(credits!.used),
      week: week.usedMicrousd,
    };
  }

  it('leaves no more than the allowance and one turn uncharged when many end at once', async () => {
    const TURNS = 24;
    const COST = Math.ceil(ALLOWANCE / 5.5);
    const open: ManagedUsageRequestReservation[] = [];
    for (let index = 0; index < TURNS; index += 1) open.push(await begin(COST * 2));

    const ended = await Promise.all(open.map((reservation) => endEmpty(reservation, COST)));

    const released = ended.filter(({ requestStatus }) => requestStatus === 'released').length;
    const charged = ended.filter(({ requestStatus }) => requestStatus === 'completed');
    expect(released * COST).toBeGreaterThanOrEqual(ALLOWANCE);
    expect(released * COST).toBeLessThan(ALLOWANCE + COST);
    expect(charged).toHaveLength(TURNS - released);
    expect(charged.every(({ actualCostMicrousd }) => actualCostMicrousd === COST)).toBe(true);
    const after = await books();
    expect(after.rows).toBe(TURNS);
    expect(after.charged).toBe(charged.length * COST);
    expect(after.used).toBe(charged.length * COST);
    expect(after.week).toBe(charged.length * COST);
    expect(after.absorbed).toBeGreaterThanOrEqual(released * COST);
  });

  it('charges what a turn cost once the day is spent, and never above its hold', async () => {
    await endEmpty(await begin(ALLOWANCE), ALLOWANCE);
    expect((await books()).used).toBe(0);

    await endEmpty(await begin(9_000), 4_000);
    expect((await books()).used).toBe(4_000);

    await endEmpty(await begin(9_000), 30_000);
    expect((await books()).used).toBe(13_000);
  });

  it('settles a turn once when its settlement runs again', async () => {
    await endEmpty(await begin(ALLOWANCE), ALLOWANCE);
    const reservation = await begin(9_000);
    await endEmpty(reservation, 4_000);
    await endEmpty(reservation, 4_000);
    expect(await books()).toMatchObject({ used: 4_000, rows: 2 });

    // Nothing of the repeat was counted for the next day's first turn either.
    world.store = createMemoryKeyValueStore();
    const first = await begin(ALLOWANCE * 2);
    expect((await endEmpty(first, ALLOWANCE)).requestStatus).toBe('released');
    await endEmpty(first, ALLOWANCE);
    expect((await endEmpty(await begin(9_000), 5)).requestStatus).toBe('completed');
  });

  it('counts the attempts a turn was retried for with the turn', async () => {
    const reservation = await begin(ALLOWANCE * 2);
    await recordAbsorbedManagedUsage({
      reservation,
      attemptRef: 'provider:1',
      reason: 'attempt_retried',
      providerCostMicrousd: ALLOWANCE - 10,
    });
    expect((await endEmpty(reservation, 10)).requestStatus).toBe('released');
    expect((await endEmpty(await begin(9_000), 5)).requestStatus).toBe('completed');
  });

  it('never charges a failure of the provider, and books it', async () => {
    await endEmpty(await begin(ALLOWANCE), ALLOWANCE);
    const failed = await endEmpty(await begin(9_000), 4_000, { neverCharged: true });
    expect(failed.requestStatus).toBe('released');
    expect(await books()).toMatchObject({ used: 0, charged: 0, rows: 2 });
  });

  describe('one press of Send whose answer came back empty', () => {
    /** What the app does by itself: the same message once more, under a key of its own. */
    async function secondTry(holdMicrousd: number): Promise<ManagedUsageRequestReservation | null> {
      const requestId = `agi.chat.web.${randomUUID()}-retry`;
      const admitted = await admitSecondTry({
        userId,
        requestId,
        allowanceMicrousd: ALLOWANCE,
        leaseSeconds: 900,
      });
      return admitted ? { ...(await begin(holdMicrousd, requestId)), secondTry: true } : null;
    }

    it('is charged for one turn when the day is spent, and the model is not asked again', async () => {
      await endEmpty(await begin(ALLOWANCE), ALLOWANCE);
      await endEmpty(await begin(9_000), 4_000);
      expect(await secondTry(9_000)).toBeNull();
      expect(await books()).toMatchObject({ used: 4_000, rows: 2 });
      // The person's own Retry is a turn like any other.
      await endEmpty(await begin(9_000), 4_000);
      expect((await books()).used).toBe(8_000);
    });

    it('is asked again once below the allowance, for nothing, also when the day is spent meanwhile', async () => {
      await endEmpty(await begin(9_000), 4_000);
      const again = await secondTry(9_000);
      expect(again).not.toBeNull();
      await endEmpty(await begin(ALLOWANCE), ALLOWANCE);
      expect((await endEmpty(again!, 4_000)).requestStatus).toBe('released');
      expect(await books()).toMatchObject({ used: 0, charged: 0, rows: 3 });
      expect(await secondTry(9_000)).toBeNull();
    });

    it('is charged once when the second try answers, and the next one may be made', async () => {
      await endEmpty(await begin(9_000), 4_000);
      const again = await secondTry(9_000);
      await finalizeManagedUsageRequest({
        ...again!,
        outcome: 'completed',
        actualCostMicrousd: 5_000,
      });
      expect((await books()).used).toBe(5_000);
      expect(await secondTry(9_000)).not.toBeNull();
    });

    it('leaves one turn past the allowance uncharged at most, however often it is marked', async () => {
      const COST = Math.ceil(ALLOWANCE / 2.5);
      let released = 0;
      for (let round = 0; round < 5; round += 1) {
        const tries = await Promise.all(Array.from({ length: 4 }, () => secondTry(COST * 2)));
        const made = tries.filter((entry) => entry !== null);
        expect(made.length).toBeLessThanOrEqual(1);
        for (const entry of made) {
          if ((await endEmpty(entry, COST)).requestStatus === 'released') released += 1;
        }
      }
      expect(released * COST).toBeGreaterThanOrEqual(ALLOWANCE);
      expect(released * COST).toBeLessThan(ALLOWANCE + COST);
    });
  });

  it('charges a turn when the day cannot be counted', async () => {
    world.store = null;
    expect((await endEmpty(await begin(9_000), 4_000)).requestStatus).toBe('completed');
    expect((await books()).used).toBe(4_000);
  });

  it('settles a turn with tools the same way, on what its steps used', async () => {
    const usage = createObservedProviderUsage();
    const pricing = { provider: MODEL.provider, model: MODEL.id };
    accumulateObservedProviderUsage(usage, { inputTokens: 2_000, outputTokens: 900 }, pricing);
    const cost = observedProviderCostMicrousd(usage, pricing);
    const end = async (holdMicrousd: number) =>
      finalizeObservedManagedUsage({
        reservation: await begin(holdMicrousd),
        ...pricing,
        usage,
        reason: 'tool_loop_completed_reported_failure',
        cancelled: true,
        uncharged: true,
        attempt: { outcome: 'failed', errorClass: 'empty_response' },
      });
    expect((await end(cost * 2)).requestStatus).toBe('released');
    await endEmpty(await begin(ALLOWANCE), ALLOWANCE);
    expect(await end(cost * 2)).toMatchObject({
      requestStatus: 'completed',
      actualCostMicrousd: cost,
    });
  });
});
