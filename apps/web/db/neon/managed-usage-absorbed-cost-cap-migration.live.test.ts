// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { setPlanBreakerAllowance } from '@/test/plan-breaker-allowance';

/**
 * 0444 against PostgreSQL. The fixture database holds the full chain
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

const USER = 'ledger-absorbed-owner';
const OTHER = 'ledger-absorbed-other';
const TURN = 'turn-absorbed-0001';
const HASH = 'b'.repeat(64);
const LEASE = 'lease-absorbed';
const HOLD = 100_000;

class RolledBack extends Error {}

let db: DatabaseAdapter;

function openFixture(): DatabaseAdapter {
  return createDatabaseClient({
    provider: 'postgres',
    connectionString: connectionString as string,
    poolSize: 1,
  });
}

interface Booking {
  operation_result: string;
  granted_microusd: string;
  absorbed_cost_microusd: string | null;
  cap_microusd: string | null;
}

beforeAll(() => {
  if (connectionString) db = openFixture();
});
afterAll(async () => {
  await db?.dispose();
});

async function withTurn(check: (tx: DatabaseAdapter) => Promise<void>): Promise<void> {
  await expect(
    db.transaction(async (tx) => {
      for (const user of [USER, OTHER]) {
        await tx.execute(`insert into public.profiles (id) values ($1) on conflict do nothing`, [
          user,
        ]);
      }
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
      await tx.query(`select * from public.mark_managed_usage_provider_started($1, $2, $3, $4)`, [
        USER,
        TURN,
        HASH,
        LEASE,
      ]);
      await check(tx);
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
}

async function book(tx: DatabaseAdapter, attemptRef: string, amount: number): Promise<Booking> {
  const [row] = await tx.query<Booking>(
    `select * from public.book_managed_usage_absorbed_cost_microusd($1, $2, $3, $4, $5)`,
    [USER, TURN, HASH, attemptRef, amount],
  );
  if (!row) throw new Error('no booking row');
  return row;
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!connectionString)(
  'absorbed provider spend is capped by the turn hold (0444)',
  () => {
    it('grants each attempt only what the hold still has room for', async () => {
      await withTurn(async (tx) => {
        const first = await book(tx, 'provider:1:0', 60_000);
        expect(first.operation_result).toBe('booked');
        expect(Number(first.granted_microusd)).toBe(60_000);

        const second = await book(tx, 'provider:1:1', 60_000);
        expect(second.operation_result).toBe('capped');
        expect(Number(second.granted_microusd)).toBe(40_000);
        expect(Number(second.absorbed_cost_microusd)).toBe(HOLD);

        const third = await book(tx, 'artifact-repair:3', 5_000);
        expect(Number(third.granted_microusd)).toBe(0);
      });
    });

    it('books one attempt once, however often it is reported', async () => {
      await withTurn(async (tx) => {
        await book(tx, 'provider:2:0', 10_000);
        const again = await book(tx, 'provider:2:0', 10_000);
        expect(again.operation_result).toBe('already_booked');
        expect(Number(again.granted_microusd)).toBe(0);
        const [row] = await tx.query<{ absorbed_cost_microusd: string; status: string }>(
          `select absorbed_cost_microusd, status from public.managed_usage_requests
          where user_id = $1 and idempotency_key = $2`,
          [USER, TURN],
        );
        expect(Number(row?.absorbed_cost_microusd)).toBe(10_000);
        // Absorbed spend is never the customer's: the hold and the turn are untouched.
        expect(row?.status).toBe('provider_started');
      });
    });

    it('still books after the turn has been finalized as failed', async () => {
      await withTurn(async (tx) => {
        await tx.query(
          `select * from public.finalize_managed_usage_request_microusd(
           $1, $2, $3, $4, 'failed', 0, '{}'::jsonb)`,
          [USER, TURN, HASH, LEASE],
        );
        const booked = await book(tx, 'turn-failed', 25_000);
        expect(Number(booked.granted_microusd)).toBe(25_000);
      });
    });

    it("refuses to book against another user's turn", async () => {
      await withTurn(async (tx) => {
        await tx.execute(`select set_config('request.jwt.claim.sub', $1, true)`, [OTHER]);
        await expect(book(tx, 'provider:1:0', 1_000)).rejects.toMatchObject({ code: '42501' });
      });
    });
  },
);
