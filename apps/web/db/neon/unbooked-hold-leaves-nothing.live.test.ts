// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { setPlanBreakerAllowance } from '@/test/plan-breaker-allowance';

/**
 * 0518 against PostgreSQL. A trigger makes the deduction fail as a deadlock
 * does; every case rolls back.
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

const USER = 'ledger-unbooked-owner';
const TURN = 'turn-unbooked-0001';
const HASH = 'd'.repeat(64);
const LEASE = 'lease-unbooked';
const HOLD = 50_000;
const DEADLOCK = '40P01';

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

async function inRolledBackAccount(check: (tx: DatabaseAdapter) => Promise<void>): Promise<void> {
  await expect(
    db.transaction(async (tx) => {
      await tx.execute(`insert into public.profiles (id) values ($1)`, [USER]);
      await tx.execute(
        `insert into public.subscriptions (user_id, plan_tier, status) values ($1, 'premium', 'active')`,
        [USER],
      );
      await tx.execute(
        `insert into public.token_credits
           (user_id, period_start, period_end, credits_allocated_cents, credits_allocated_microusd)
         values ($1, now() - interval '1 day', now() + interval '29 days', 1000, 10000000)`,
        [USER],
      );
      await tx.execute(`select set_config('request.jwt.claim.sub', $1, true)`, [USER]);
      await setPlanBreakerAllowance(tx);
      await check(tx);
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
}

async function failDeductions(tx: DatabaseAdapter): Promise<void> {
  await tx.execute(`create function pg_temp.fail_deduction() returns trigger language plpgsql as
    $$ begin raise exception using errcode = '${DEADLOCK}', message = 'deadlock detected'; end $$`);
  await tx.execute(`create trigger fail_deduction before insert on public.credit_transactions
    for each row execute function pg_temp.fail_deduction()`);
}

/** The code the statement failed with, or its rows, on a connection that stays usable. */
async function attempt(
  tx: DatabaseAdapter,
  sql: string,
  params: unknown[],
): Promise<Record<string, unknown>[] | string> {
  await tx.execute('savepoint attempt');
  try {
    const rows = await tx.query<Record<string, unknown>>(sql, params);
    await tx.execute('release savepoint attempt');
    return rows;
  } catch (error) {
    await tx.execute('rollback to savepoint attempt');
    return String((error as { code?: unknown }).code);
  }
}

const reserve = (tx: DatabaseAdapter) =>
  attempt(
    tx,
    `select * from public.reserve_managed_usage_request_with_limits_microusd(
       $1, $2, $3, 'openai', 'fixture-model', $4, $5, 900, null, null, null, false)`,
    [USER, TURN, HASH, HOLD, LEASE],
  );

async function leftovers(tx: DatabaseAdapter) {
  const [row] = await tx.query<Record<string, string>>(
    `select
       (select count(*) from public.managed_usage_requests
         where user_id = $1 and status = 'reserving')::text as reserving,
       (select count(*) from public.credit_settlement_jobs
         where user_id = $1 and status = 'pending')::text as queued,
       (select count(*) from public.managed_usage_plan_breaker_holds
         where user_id = $1)::text as holds,
       (select count(*) from public.managed_usage_request_extensions
         where user_id = $1)::text as extensions`,
    [USER],
  );
  return row;
}

// llm-guardrail-allow: needs AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL at a disposable local Postgres holding the migration chain through 0518; every case rolls back.
describe.skipIf(!connectionString)('a hold whose deduction met a deadlock (0518)', () => {
  it('leaves no request, no queued charge and no breaker hold, and the same key works after', async () => {
    await inRolledBackAccount(async (tx) => {
      await failDeductions(tx);
      expect(await reserve(tx)).toBe(DEADLOCK);
      expect(await leftovers(tx)).toEqual({
        reserving: '0',
        queued: '0',
        holds: '0',
        extensions: '0',
      });

      await tx.execute('drop trigger fail_deduction on public.credit_transactions');
      expect(await reserve(tx)).toEqual([
        expect.objectContaining({ reservation_decision: 'acquired', request_status: 'reserved' }),
      ]);
    });
  });

  it('leaves no queued charge for a provider step that never ran', async () => {
    await inRolledBackAccount(async (tx) => {
      expect(await reserve(tx)).toEqual([
        expect.objectContaining({ reservation_decision: 'acquired' }),
      ]);
      await tx.execute(
        `update public.managed_usage_requests
            set status = 'provider_started', provider_started_at = now(),
                initial_provider_operation_key = 'provider:1'
          where user_id = $1`,
        [USER],
      );
      const before = await leftovers(tx);
      await failDeductions(tx);

      const step = await attempt(
        tx,
        `select * from public.extend_managed_usage_request_provider_step_microusd(
           $1, $2, $3, $4, 'provider:2', $5, null, null, null, false)`,
        [USER, TURN, HASH, LEASE, HOLD],
      );

      expect(step).toBe(DEADLOCK);
      expect(await leftovers(tx)).toEqual(before);
    });
  });
});
