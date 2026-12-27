// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { MICROUSD_PER_USD, getPlanCodeHarnessDailyCeilingCents } from '@agiworkforce/types';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { setPlanBreakerAllowance } from '@/test/plan-breaker-allowance';

type NeonDbModule = typeof import('@/lib/server/neon-db');
type PromotionModule = typeof import('@/lib/services/usage-limit-promotion-service');

const bound = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => bound.db,
}));
vi.mock('@/lib/services/usage-limit-promotion-service', async (importOriginal) => ({
  ...(await importOriginal<PromotionModule>()),
  resolvePromotionalCaps: vi.fn(async ({ caps }: { caps: unknown }) => caps),
}));

import {
  finalizeManagedUsageRequest,
  markManagedUsageProviderStarted,
  reserveManagedUsageRequest,
  resetManagedUsageLedgerProbeForTests,
} from '@/lib/services/managed-usage-request-service';
import {
  CODE_HARNESS_IDEMPOTENCY_PREFIX,
  CODE_HARNESS_QUOTA_FEATURE,
  evaluateCodeHarnessDailyCeiling,
  getCodeHarnessDailySpendCents,
} from '../provider-proxy-budget';

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

const live = isLoopbackDatabase(liveDatabaseUrl);
const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;

afterAll(async () => {
  await database?.dispose();
});

const PLAN_TIER = 'premium';
const HOLD_CENTS = 60;
const HOLD_MICROUSD = (HOLD_CENTS * MICROUSD_PER_USD) / 100;

class RollBack extends Error {}

async function inAccount(work: (tx: DatabaseAdapter, userId: string) => Promise<void>) {
  resetManagedUsageLedgerProbeForTests();
  await expect(
    database!.transaction(async (tx) => {
      const userId = randomUUID();
      bound.db = tx;
      await tx.execute('insert into public.profiles (id) values ($1)', [userId]);
      await tx.execute(
        `insert into public.subscriptions
           (user_id, plan_tier, status, current_period_start, current_period_end)
         values ($1, $2, 'active', now() - interval '1 day', now() + interval '29 days')`,
        [userId, PLAN_TIER],
      );
      await tx.execute(
        `insert into public.token_credits
           (user_id, period_start, period_end, credits_allocated_cents, credits_allocated_microusd)
         values ($1, now() - interval '1 day', now() + interval '29 days', 10000, 100000000)`,
        [userId],
      );
      await tx.execute(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
      await setPlanBreakerAllowance(tx);
      await work(tx, userId);
      throw new RollBack();
    }),
  ).rejects.toBeInstanceOf(RollBack);
}

/** One proxied call that delivered nothing: the customer pays 0, whoever else pays the provider. */
async function undeliveredCall(tx: DatabaseAdapter, userId: string, absorbedMicrousd: number) {
  const reservation = await reserveManagedUsageRequest({
    db: tx,
    userId,
    organizationId: null,
    idempotencyKey: `${CODE_HARNESS_IDEMPOTENCY_PREFIX}session:${randomUUID()}`,
    requestHash: 'c'.repeat(64),
    provider: 'openai',
    model: 'fixture-model',
    estimatedCostMicrousd: HOLD_MICROUSD,
    leaseSeconds: 600,
    planTier: PLAN_TIER,
    isFlagship: false,
    quotaFeature: CODE_HARNESS_QUOTA_FEATURE,
  });
  await markManagedUsageProviderStarted(reservation);
  await finalizeManagedUsageRequest({
    ...reservation,
    outcome: 'failed',
    actualCostMicrousd: 0,
    ...(absorbedMicrousd > 0
      ? {
          absorbedProviderCostMicrousd: absorbedMicrousd,
          absorbedReason: 'provider_call_cut_off',
        }
      : {}),
  });
}

describe.runIf(live)('the daily coding ceiling and calls the proxy cut off', () => {
  it('counts a cut-off call at what the provider may bill, and a released one at nothing', async () => {
    await inAccount(async (tx, userId) => {
      await undeliveredCall(tx, userId, 0);
      expect(await getCodeHarnessDailySpendCents(tx, userId)).toBe(0);
      await undeliveredCall(tx, userId, HOLD_MICROUSD);
      expect(await getCodeHarnessDailySpendCents(tx, userId)).toBe(HOLD_CENTS);
    });
  });

  it('stops one customer who repeats a call that is always cut off', async () => {
    await inAccount(async (tx, userId) => {
      const affordable = Math.floor(getPlanCodeHarnessDailyCeilingCents(PLAN_TIER) / HOLD_CENTS);
      let sent = 0;
      while (
        sent <= affordable &&
        (
          await evaluateCodeHarnessDailyCeiling({
            db: tx,
            userId,
            planTier: PLAN_TIER,
            estimatedCostCents: HOLD_CENTS,
          })
        ).allowed
      ) {
        await undeliveredCall(tx, userId, HOLD_MICROUSD);
        // The breaker the whole plan shares is not what should stop one customer.
        for (const table of [
          'managed_usage_plan_daily_spend_changes',
          'managed_usage_plan_daily_spend',
        ]) {
          await tx.execute(`delete from public.${table} where plan_tier = $1`, [PLAN_TIER]);
        }
        sent += 1;
      }
      expect(sent).toBe(affordable);
    });
  });
});
