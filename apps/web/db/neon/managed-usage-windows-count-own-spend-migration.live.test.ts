// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

/**
 * 0429 against PostgreSQL. The fixture database holds the chain through 0428,
 * so 0426 is live and 0429 is not; each case runs on bare 0426 and again with
 * 0429 applied inside a transaction that is rolled back.
 */
const connectionString = process.env['AGI_LEDGER_TEST_DATABASE_URL'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
if (connectionString) {
  const address = new URL(connectionString);
  if (!LOCAL_HOSTS.has(address.hostname) || !/^\/[a-z0-9_]+_test$/.test(address.pathname)) {
    throw new Error(
      'The ledger fixture runs only against a local database whose name ends in _test.',
    );
  }
}

const USER = 'ledger-window-owner';
const HASH = 'a'.repeat(64);
const CHILD_HASH = 'b'.repeat(64);
const TURN = 'turn-window-0001';
const CHILD = 'child-window-0001';
const LEASE = 'lease-window';
// Premium's shape: a 5-hour cap of 250,000 microUSD and a turn-sized step hold
// of 91,404 microUSD, the figures in 0426's header.
const SESSION_CAP = 250_000;
const WEEKLY_CAP = 2_500_000;
const FLAGSHIP_CAP = 750_000;
const STEP_HOLD = 91_404;

class RolledBack extends Error {}

let db: DatabaseAdapter;
let migrationBody: string;

async function inTransaction(
  apply0429: boolean,
  work: (tx: DatabaseAdapter) => Promise<void>,
): Promise<void> {
  await expect(
    db.transaction(async (tx) => {
      if (apply0429) await tx.execute(migrationBody);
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
}

async function reserveTurn(tx: DatabaseAdapter): Promise<void> {
  const [row] = await tx.query<{ reservation_decision: string }>(
    `select * from public.reserve_managed_usage_request_with_limits_microusd(
       $1, $2, $3, 'openai', 'fixture-model', $4, $5, 86400, $6, $7, $8, false)`,
    [USER, TURN, HASH, STEP_HOLD, LEASE, SESSION_CAP, WEEKLY_CAP, FLAGSHIP_CAP],
  );
  expect(row?.reservation_decision).toBe('acquired');
  await tx.query(`select * from public.mark_managed_usage_provider_started($1, $2, $3, $4)`, [
    USER,
    TURN,
    HASH,
    LEASE,
  ]);
}

async function extendStep(tx: DatabaseAdapter, step: number): Promise<string> {
  const [row] = await tx.query<{ extension_decision: string }>(
    `select * from public.extend_managed_usage_request_provider_step_microusd(
       $1, $2, $3, $4, $5, $6, $7, $8, $9, false)`,
    [USER, TURN, HASH, LEASE, `provider:${step}`, STEP_HOLD, SESSION_CAP, WEEKLY_CAP, FLAGSHIP_CAP],
  );
  return row?.extension_decision ?? 'none';
}

async function recordSpend(tx: DatabaseAdapter, microusd: number): Promise<string> {
  const [row] = await tx.query<{ operation_result: string }>(
    `select * from public.record_managed_usage_observed_cost_microusd($1, $2, $3, $4, $5)`,
    [USER, TURN, HASH, LEASE, microusd],
  );
  return row?.operation_result ?? 'none';
}

async function reserveChild(tx: DatabaseAdapter, estimate: number): Promise<string> {
  const [row] = await tx.query<{ reservation_decision: string }>(
    `select * from public.reserve_managed_usage_request_with_limits_microusd(
       $1, $2, $3, 'e2b', 'sandbox', $4, 'lease-child', 300, $5, $6, $7, false, 0, $8)`,
    [USER, CHILD, CHILD_HASH, estimate, SESSION_CAP, WEEKLY_CAP, FLAGSHIP_CAP, TURN],
  );
  return row?.reservation_decision ?? 'none';
}

async function stepsUntilRefused(
  tx: DatabaseAdapter,
  spendPerStep: number | null,
  maxSteps: number,
): Promise<number> {
  for (let step = 1; step <= maxSteps; step += 1) {
    if (spendPerStep !== null) await recordSpend(tx, spendPerStep * (step - 1));
    const decision = await extendStep(tx, step);
    if (decision !== 'covered' && decision !== 'extended') return step;
  }
  return maxSteps + 1;
}

// llm-guardrail-allow: requires a local disposable _test database at 0428; every case rolls back.
describe.skipIf(!connectionString)('0429 rolling windows count a turn at its spend', () => {
  beforeAll(async () => {
    db = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString!,
      poolSize: 1,
      statementTimeoutMs: 30_000,
    });
    const migration = await readFile(
      new URL('./0429_managed_usage_windows_count_own_spend.sql', import.meta.url),
      'utf8',
    );
    migrationBody = migration.replace(/^begin;$/m, '').replace(/^commit;$/m, '');
    const [state] = await db.query<{ has0426: boolean; has0429: boolean }>(
      `select
         to_regprocedure('public.reserve_managed_usage_request_with_limits_microusd(text,text,text,text,text,bigint,text,integer,bigint,bigint,bigint,boolean,bigint,text)') is not null as has0426,
         to_regprocedure('public.record_managed_usage_observed_cost_microusd(text,text,text,text,bigint)') is not null as has0429`,
    );
    if (!state?.has0426 || state.has0429) {
      throw new Error('The fixture database must hold 0426 and not 0429.');
    }
  });

  afterAll(async () => {
    await db?.dispose();
  });

  it('on bare 0426 one turn books steps far past the 5-hour cap', async () => {
    await inTransaction(false, async (tx) => {
      await reserveTurn(tx);
      // Eight steps hold 731,232 microUSD against a 250,000 cap and none is refused.
      expect(await stepsUntilRefused(tx, null, 8)).toBe(9);
    });
  });

  it('with no recorded spend, counts the turn at its holds exactly as 0420 does', async () => {
    await inTransaction(true, async (tx) => {
      await reserveTurn(tx);
      // 91,404 x 3 = 274,212 >= 250,000, so the fourth step is the first refused.
      expect(await stepsUntilRefused(tx, null, 8)).toBe(4);
    });
  });

  it('admits the next step of a turn whose holds fill the window while its spend is low', async () => {
    await inTransaction(true, async (tx) => {
      await reserveTurn(tx);
      // 0426's header case: a few thousand microUSD spent per step, holds at 132% and beyond.
      expect(await stepsUntilRefused(tx, 3_000, 12)).toBe(13);
    });
  });

  it('refuses the step after a turn whose real spend has reached the cap', async () => {
    await inTransaction(true, async (tx) => {
      await reserveTurn(tx);
      // 60,000 spent per step: after step 5 the turn has spent 300,000 >= 250,000.
      expect(await stepsUntilRefused(tx, 60_000, 12)).toBe(6);
    });
  });

  it('on bare 0426 the same turn is never refused by the window', async () => {
    await inTransaction(false, async (tx) => {
      await reserveTurn(tx);
      expect(await stepsUntilRefused(tx, null, 12)).toBe(13);
    });
  });

  it('counts other requests in full, so a second turn still fills the window', async () => {
    await inTransaction(true, async (tx) => {
      await tx.query(
        `select * from public.reserve_managed_usage_request_with_limits_microusd(
           $1, 'other-turn-0001', $2, 'openai', 'fixture-model', 240000, 'lease-other', 900, $3, $4, $5, false)`,
        [USER, 'c'.repeat(64), SESSION_CAP, WEEKLY_CAP, FLAGSHIP_CAP],
      );
      // The other turn's 240,000 hold counts in full; this turn has spent 20,000.
      await reserveTurn(tx);
      await recordSpend(tx, 20_000);
      expect(await extendStep(tx, 1)).toBe('covered');
      expect(await extendStep(tx, 2)).toBe('session_limit');
    });
  });

  it('counts a parent at its recorded spend, not its holds, when a child reserves', async () => {
    await inTransaction(true, async (tx) => {
      await reserveTurn(tx);
      for (let step = 1; step <= 3; step += 1) await extendStep(tx, step);
      // The parent holds 274,212, above the cap; it has spent 10,000.
      await recordSpend(tx, 10_000);
      expect(await reserveChild(tx, 50_000)).toBe('acquired');
    });
  });

  it('counts a parent with no recorded spend at its holds when a child reserves', async () => {
    await inTransaction(true, async (tx) => {
      await reserveTurn(tx);
      for (let step = 1; step <= 3; step += 1) await extendStep(tx, step);
      expect(await reserveChild(tx, 50_000)).toBe('session_limit');
    });
  });

  it('on bare 0426 a child of a parent holding past the cap is admitted with no spend recorded', async () => {
    await inTransaction(false, async (tx) => {
      await reserveTurn(tx);
      for (let step = 1; step <= 3; step += 1) await extendStep(tx, step);
      expect(await reserveChild(tx, 50_000)).toBe('acquired');
    });
  });

  it('counts a parent that moved to usage credits mid-turn at its holds', async () => {
    await inTransaction(true, async (tx) => {
      await reserveTurn(tx);
      for (let step = 1; step <= 3; step += 1) await extendStep(tx, step);
      await recordSpend(tx, 10_000);
      await tx.execute(
        `update public.managed_usage_requests set is_overage = true
          where user_id = $1 and idempotency_key = $2`,
        [USER, TURN],
      );
      // Its 274,212 of plan-funded holds still fill the window for its child.
      expect(await reserveChild(tx, 50_000)).toBe('session_limit');
    });
  });

  it('refuses a child once the parent has spent the window', async () => {
    await inTransaction(true, async (tx) => {
      await reserveTurn(tx);
      await recordSpend(tx, 250_000);
      expect(await reserveChild(tx, 50_000)).toBe('session_limit');
    });
  });

  it('records spend only upward and only for the live request', async () => {
    await inTransaction(true, async (tx) => {
      await reserveTurn(tx);
      expect(await recordSpend(tx, 40_000)).toBe('recorded');
      expect(await recordSpend(tx, 10_000)).toBe('recorded');
      const [row] = await tx.query<{ observed_cost_microusd: string }>(
        `select observed_cost_microusd from public.managed_usage_requests
          where user_id = $1 and idempotency_key = $2`,
        [USER, TURN],
      );
      expect(Number(row?.observed_cost_microusd)).toBe(40_000);
      const [wrongLease] = await tx.query<{ operation_result: string }>(
        `select * from public.record_managed_usage_observed_cost_microusd($1, $2, $3, 'stale', 1)`,
        [USER, TURN, HASH],
      );
      expect(wrongLease?.operation_result).toBe('conflict');
    });
  });

  it('refuses through an admission hook before anything is booked', async () => {
    await inTransaction(true, async (tx) => {
      await tx.execute(`
        create or replace function public.managed_usage_organization_admission_microusd(
          p_user_id text, p_idempotency_key text, p_parent_request_id uuid, p_operation text,
          p_estimated_cost_microusd bigint, p_is_overage boolean, p_is_flagship boolean)
        returns table(decision text, error_code text) language plpgsql as $$
        begin
          if p_operation = 'provider_step' then
            return query select 'organization_limit'::text, 'ORGANIZATION_SPEND_CAP_REACHED'::text;
          end if;
        end;
        $$`);
      await reserveTurn(tx);
      expect(await extendStep(tx, 1)).toBe('covered');
      expect(await extendStep(tx, 2)).toBe('organization_limit');
      const [booked] = await tx.query<{ estimated_cost_microusd: string; held: string }>(
        `select request_row.estimated_cost_microusd,
                (select coalesce(sum(amount_microusd), 0) from public.credit_transactions
                  where user_id = $1 and transaction_type = 'deduction') as held
           from public.managed_usage_requests request_row
          where request_row.user_id = $1 and request_row.idempotency_key = $2`,
        [USER, TURN],
      );
      expect(Number(booked?.estimated_cost_microusd)).toBe(STEP_HOLD);
      expect(Number(booked?.held)).toBe(STEP_HOLD);
    });
  });
});
