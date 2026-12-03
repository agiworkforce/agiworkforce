// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { setPlanBreakerAllowance } from '@/test/plan-breaker-allowance';

/**
 * 0431 against PostgreSQL. The fixture database holds the full chain; each case
 * rolls back, and the "before" case applies the 0431 reversal inside its own
 * transaction to show what recovery did until now.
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

const USER = 'ledger-recovery-owner';
const TURN = 'turn-recovery-0001';
const HASH = 'a'.repeat(64);
const LEASE = 'lease-recovery';
const HOLD = 91_404;

class RolledBack extends Error {}

let db: DatabaseAdapter;
let reversal: string;

interface Recovered {
  used: number;
  status: string;
  actual: number;
  code: string | null;
}

async function recoverTurn(
  options: { spend: number | null; reverse?: boolean },
  check: (result: Recovered) => void,
): Promise<void> {
  await expect(
    db.transaction(async (tx) => {
      if (options.reverse) {
        await tx.execute(reversal.replace(/^begin;$/m, '').replace(/^commit;$/m, ''));
      }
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
           $1, $2, $3, 'openai', 'fixture-model', $4, $5, 86400, null, null, null, false)`,
        [USER, TURN, HASH, HOLD, LEASE],
      );
      await tx.query(`select * from public.mark_managed_usage_provider_started($1, $2, $3, $4)`, [
        USER,
        TURN,
        HASH,
        LEASE,
      ]);
      for (const step of [1, 2]) {
        await tx.query(
          `select * from public.extend_managed_usage_request_provider_step_microusd(
             $1, $2, $3, $4, $5, $6, null, null, null, false)`,
          [USER, TURN, HASH, LEASE, `provider:${step}`, HOLD],
        );
      }
      if (options.spend !== null) {
        await tx.query(
          `select * from public.record_managed_usage_observed_cost_microusd($1, $2, $3, $4, $5)`,
          [USER, TURN, HASH, LEASE, options.spend],
        );
      }
      await tx.execute(
        `update public.managed_usage_requests set lease_expires_at = now() - interval '1 second'
          where user_id = $1 and idempotency_key = $2`,
        [USER, TURN],
      );
      await tx.query(`select public.recover_stale_managed_usage_requests(10)`);
      const [row] = await tx.query<{
        used: string;
        status: string;
        actual: string;
        code: string | null;
      }>(
        `select account.credits_used_microusd as used, request_row.status,
                request_row.actual_cost_microusd as actual, request_row.final_error_code as code
           from public.managed_usage_requests request_row
           join public.token_credits account on account.user_id = request_row.user_id
          where request_row.user_id = $1 and request_row.idempotency_key = $2`,
        [USER, TURN],
      );
      check({
        used: Number(row?.used),
        status: row?.status ?? '',
        actual: Number(row?.actual),
        code: row?.code ?? null,
      });
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!connectionString)('0431 lease recovery settles recorded spend', () => {
  beforeAll(async () => {
    db = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString!,
      poolSize: 1,
      statementTimeoutMs: 30_000,
    });
    reversal = await readFile(
      new URL('./down/0431_lease_recovery_settles_recorded_spend.down.sql', import.meta.url),
      'utf8',
    );
  });

  afterAll(async () => {
    await db?.dispose();
  });

  it('before 0431, refunds a turn in full even after its steps recorded spend', async () => {
    await recoverTurn({ spend: 40_000, reverse: true }, (result) => {
      expect(result).toMatchObject({ used: 0, status: 'outcome_unknown', actual: 0 });
    });
  });

  it('settles the recorded spend and refunds only the rest of the hold', async () => {
    await recoverTurn({ spend: 40_000 }, (result) => {
      expect(result).toEqual({
        used: 40_000,
        status: 'outcome_unknown',
        actual: 40_000,
        code: 'OUTCOME_UNKNOWN_SPEND_SETTLED',
      });
    });
  });

  it('never settles more than the hold', async () => {
    await recoverTurn({ spend: 5 * HOLD }, (result) => {
      expect(result.used).toBe(2 * HOLD);
      expect(result.actual).toBe(2 * HOLD);
    });
  });

  it('still refunds in full a turn that recorded no spend', async () => {
    await recoverTurn({ spend: null }, (result) => {
      expect(result).toMatchObject({ used: 0, actual: 0, code: 'OUTCOME_UNKNOWN' });
    });
  });
});
