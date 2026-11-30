// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { setPlanBreakerAllowance } from '@/test/plan-breaker-allowance';

import { recordSettledProviderCost, summarizeCogs } from '@/lib/services/cogs-ledger-service';

/**
 * 0446 against PostgreSQL. A turn finalized above its hold whose settlement was
 * first queued, then went terminal. The fixture database holds the full chain
 * and every case rolls back.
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

const USER = 'ledger-shortfall-owner';
const TURN = 'turn-shortfall-0001';
const HASH = 'c'.repeat(64);
const LEASE = 'lease-shortfall';
const HOLD = 50_000;
const COST = 80_000;
const SHORTFALL = COST - HOLD;
const SOURCE_REF = `managed_usage:${USER}:${TURN}:${HASH}`;

class RolledBack extends Error {}

let db: DatabaseAdapter;

beforeAll(() => {
  if (connectionString) {
    db = createDatabaseClient({ provider: 'postgres', connectionString, poolSize: 1 });
  }
});
afterAll(async () => {
  await db?.dispose();
});

interface Scenario {
  firstAnswer: 'pending' | null;
  amount: number;
  costRow: boolean;
}

async function withQueuedSettlement(
  scenario: Scenario,
  check: (tx: DatabaseAdapter, start: Date, end: Date) => Promise<void>,
): Promise<void> {
  await expect(
    db.transaction(async (tx) => {
      // The readers sum the whole database over a window; start at this transaction so rows
      // other committed cases left a moment ago stay outside it.
      const [clock] = await tx.query<{ started: Date | string }>(
        `select transaction_timestamp() as started`,
      );
      const start = new Date(clock?.started ?? Date.now());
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
      await tx.query(
        `select * from public.reserve_managed_usage_request_with_limits_microusd(
           $1, $2, $3, 'openai', 'fixture-model', $4, $5, 900, null, null, null, false)`,
        [USER, TURN, HASH, HOLD, LEASE],
      );
      const [request] = await tx.query<{ id: string }>(
        `update public.managed_usage_requests
            set status = 'completed', actual_cost_microusd = $3, final_settlement_status = $4
          where user_id = $1 and idempotency_key = $2
          returning id`,
        [USER, TURN, COST, scenario.firstAnswer],
      );
      const [job] = await tx.query<{ id: string }>(
        `insert into public.credit_settlement_jobs
           (user_id, idempotency_key, amount_cents, amount_microusd, metadata, status, attempt_count)
         values ($1, $2, $3, $4, $5::jsonb, 'pending', 1)
         returning id`,
        [
          USER,
          `managed-final:${request?.id}`,
          Math.round(scenario.amount / 10_000),
          scenario.amount,
          JSON.stringify({
            type: 'managed_usage_finalization',
            managed_usage_request_id: request?.id,
          }),
        ],
      );
      if (scenario.costRow) {
        await recordSettledProviderCost({
          userId: USER,
          organizationId: null,
          provider: 'openai',
          model: 'fixture-model',
          actualCostCents: 8,
          customerCanonicalMicrousd: COST,
          sourceRef: SOURCE_REF,
          taskOutcome: 'delivered',
          taskRef: HASH,
          usage: { operation: 'chat', inputTokens: 100, outputTokens: 10 },
          db: tx,
        });
      }
      // The queue's later attempt is refused for good.
      await tx.execute(
        `update public.credit_settlement_jobs set status = 'terminal', attempt_count = 2
          where id = $1`,
        [job?.id],
      );
      await check(tx, start, new Date(Date.now() + 60_000));
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
}

async function costRows(
  tx: DatabaseAdapter,
): Promise<Array<{ source_ref: string; customer: string | null; uncollected: string | null }>> {
  return tx.query(
    `select source_ref, customer_canonical_microusd as customer,
            metadata->>'uncollectedMicrousd' as uncollected
       from public.provider_cost_events where user_id = $1 order by source_ref`,
    [USER],
  );
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!connectionString)('a queued settlement that goes terminal (0446)', () => {
  it('marks the shortfall on the turn cost row, which then says only the hold was collected', async () => {
    await withQueuedSettlement(
      { firstAnswer: 'pending', amount: SHORTFALL, costRow: true },
      async (tx, start, end) => {
        const [row] = await costRows(tx);
        expect(row?.source_ref).toBe(SOURCE_REF);
        expect(Number(row?.uncollected)).toBe(SHORTFALL);
        expect(Number(row?.customer)).toBe(HOLD);
        const cogs = await summarizeCogs(start, end, tx);
        expect(cogs.uncollectedCents).toBe(SHORTFALL / 10_000);
      },
    );
  });

  it('carries the shortfall on its own zero-cost row when the turn row is not written yet', async () => {
    await withQueuedSettlement(
      { firstAnswer: 'pending', amount: SHORTFALL, costRow: false },
      async (tx) => {
        const rows = await costRows(tx);
        expect(rows).toEqual([
          {
            source_ref: `absorbed_${SOURCE_REF}:uncollected`,
            customer: '0',
            uncollected: String(SHORTFALL),
          },
        ]);
      },
    );
  });

  it('leaves a job refused inside finalization to the application, which marks it itself', async () => {
    await withQueuedSettlement(
      { firstAnswer: null, amount: SHORTFALL, costRow: true },
      async (tx) => {
        const [row] = await costRows(tx);
        expect(row?.uncollected).toBeNull();
        expect(Number(row?.customer)).toBe(COST);
      },
    );
  });

  it('does not treat a refused release as a shortfall', async () => {
    await withQueuedSettlement(
      { firstAnswer: 'pending', amount: -10_000, costRow: true },
      async (tx) => {
        const [row] = await costRows(tx);
        expect(row?.uncollected).toBeNull();
      },
    );
  });
});
