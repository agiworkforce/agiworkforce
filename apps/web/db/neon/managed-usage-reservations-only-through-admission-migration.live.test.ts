// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { setPlanBreakerAllowance } from '@/test/plan-breaker-allowance';

/**
 * 0432 against PostgreSQL, as the application role. The fixture database holds
 * the full chain; every case rolls back.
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

const USER = 'ledger-admission-owner';
const HASH = 'a'.repeat(64);

class RolledBack extends Error {}

let db: DatabaseAdapter;

/** Seeds an account as the fixture owner, then runs `work` as app_rls with the user's claim. */
async function asApplication(work: (tx: DatabaseAdapter) => Promise<void>): Promise<void> {
  await expect(
    db.transaction(async (tx) => {
      await tx.execute(`insert into public.profiles (id) values ($1) on conflict do nothing`, [
        USER,
      ]);
      await tx.execute(
        `insert into public.token_credits
           (user_id, period_start, period_end, credits_allocated_cents, credits_allocated_microusd)
         values ($1, now() - interval '1 day', now() + interval '29 days', 1000, 10000000)`,
        [USER],
      );
      await tx.execute(`set local role app_rls`);
      await tx.execute(`select set_config('request.jwt.claim.sub', $1, true)`, [USER]);
      await setPlanBreakerAllowance(tx);
      await work(tx);
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
}

async function sqlState(tx: DatabaseAdapter, sql: string, params: unknown[]): Promise<string> {
  await tx.execute('savepoint attempt');
  try {
    await tx.query(sql, params);
    await tx.execute('release savepoint attempt');
    return 'ok';
  } catch (error) {
    await tx.execute('rollback to savepoint attempt');
    return (error as { code?: string }).code ?? 'unknown';
  }
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!connectionString)('0432 reservations only through admission', () => {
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

  it('refuses the application role the base reservation in microUSD', async () => {
    await asApplication(async (tx) => {
      expect(
        await sqlState(
          tx,
          `select * from public.reserve_managed_usage_request_microusd(
             $1, 'bypass-micro-0001', $2, 'openai', 'fixture-model', 91404::bigint, 'lease', 900)`,
          [USER, HASH],
        ),
      ).toBe('42501');
    });
  });

  it('refuses the application role the cents base reservation', async () => {
    await asApplication(async (tx) => {
      expect(
        await sqlState(
          tx,
          `select * from public.reserve_managed_usage_request(
             $1, 'bypass-cents-0001', $2, 'openai', 'fixture-model', 9, 'lease', 900)`,
          [USER, HASH],
        ),
      ).toBe('42501');
    });
  });

  it('still admits a request through the 14-argument hooked reservation', async () => {
    await asApplication(async (tx) => {
      const [row] = await tx.query<{ reservation_decision: string }>(
        `select * from public.reserve_managed_usage_request_with_limits_microusd(
           $1, 'hooked-turn-0001', $2, 'openai', 'fixture-model', 91404::bigint, 'lease', 900,
           250000::bigint, 2500000::bigint, 750000::bigint, false, 0::bigint, null::text)`,
        [USER, HASH],
      );
      expect(row?.reservation_decision).toBe('acquired');
      const [booked] = await tx.query<{ used: string }>(
        `select credits_used_microusd as used from public.token_credits where user_id = $1`,
        [USER],
      );
      expect(Number(booked?.used)).toBe(91_404);
    });
  });

  it('still admits through the cents with-limits wrapper, which delegates to the hooked one', async () => {
    await asApplication(async (tx) => {
      const [row] = await tx.query<{ reservation_decision: string }>(
        `select * from public.reserve_managed_usage_request_with_limits(
           $1, 'hooked-cents-0001', $2, 'openai', 'fixture-model', 9, 'lease', 900,
           25, 250, 75, false)`,
        [USER, HASH],
      );
      expect(row?.reservation_decision).toBe('acquired');
    });
  });

  it('still answers through the extra-usage reservation', async () => {
    await asApplication(async (tx) => {
      const [row] = await tx.query<{ reservation_decision: string }>(
        `select * from public.reserve_managed_usage_request_on_extra_usage_microusd(
           $1, 'extra-turn-0001', $2, 'openai', 'fixture-model', 91404::bigint, 'lease', 900, false)`,
        [USER, HASH],
      );
      expect(row?.reservation_decision).toBe('extra_usage_required');
    });
  });

  it('still refuses the hooked reservation to a caller whose claim is another user', async () => {
    await asApplication(async (tx) => {
      expect(
        await sqlState(
          tx,
          `select * from public.reserve_managed_usage_request_with_limits_microusd(
             'someone-else', 'hooked-turn-0002', $1, 'openai', 'fixture-model', 1::bigint, 'lease',
             900, null::bigint, null::bigint, null::bigint, false, 0::bigint, null::text)`,
          [HASH],
        ),
      ).toBe('42501');
    });
  });
});
