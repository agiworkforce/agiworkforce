// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { setPlanBreakerAllowance } from '@/test/plan-breaker-allowance';

/**
 * 0459 against PostgreSQL: one account finishes a turn while it starts the
 * next, the release-build deadlock of 2026-11-30. Each side runs on its own
 * connection as app_rls with a numeric breaker bound, as production sends for
 * a capped plan (the 'unbounded' default returns before the plan-day row is
 * touched, so it cannot show the cycle).
 *
 * A blocker connection parks both sides at the point where the cycle forms:
 * the finalization after it has locked the account's credit row and is about
 * to clear its breaker hold, and the reservation after it has locked the
 * plan-day breaker row and is about to write its own hold. The test checks
 * that each side is waiting on the blocker before it lets both go at once.
 * Before 0459 the finalization's status trigger then wants the plan-day row
 * while the reservation wants the credit row, and PostgreSQL kills one of
 * them after deadlock_timeout: a thrown 40P01 from the finalization, or an
 * 'unavailable' reservation whose settlement caught it.
 *
 * Both cases measure the shared 'free' plan-day row, so run this file alone,
 * not beside another file that reserves on the free plan.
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

const HOLD = 200_000;
const ACTUAL = 150_000;
/** A capped plan's bound, large enough that the breaker never trips here. */
const BREAKER_BOUND = 1_000_000_000_000;

let control: DatabaseAdapter;
let blocker: DatabaseAdapter;
let finisher: DatabaseAdapter;
let starter: DatabaseAdapter;

function hashFor(label: string): string {
  let hex = '';
  for (const char of label) hex += char.charCodeAt(0).toString(16).padStart(2, '0');
  return hex.padEnd(64, '0').slice(0, 64);
}

async function openAccount(): Promise<string> {
  const userId = `ledger-lock-order-${randomUUID()}`;
  await control.transaction(async (tx) => {
    await tx.execute(`insert into public.profiles (id) values ($1)`, [userId]);
    await tx.execute(
      `insert into public.token_credits
         (user_id, period_start, period_end, credits_allocated_cents, credits_allocated_microusd)
       values ($1, now() - interval '1 day', now() + interval '29 days', 100000, 1000000000)`,
      [userId],
    );
  });
  return userId;
}

async function actAs(tx: DatabaseAdapter, userId: string): Promise<number> {
  await tx.execute('set local role app_rls');
  await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
  await setPlanBreakerAllowance(tx, BREAKER_BOUND);
  const [row] = await tx.query<{ pid: number }>(`select pg_backend_pid() as pid`);
  return Number(row!.pid);
}

async function reserve(tx: DatabaseAdapter, userId: string, key: string) {
  const [row] = await tx.query<{ reservation_decision: string; error_code: string | null }>(
    `select * from public.reserve_managed_usage_request_with_limits_microusd(
       $1, $2, $3, 'openai', 'fixture-model', $4, $5, 900, null, null, null, false)`,
    [userId, key, hashFor(key), HOLD, `lease-${key}`],
  );
  return row!;
}

async function finalize(tx: DatabaseAdapter, userId: string, key: string) {
  const [row] = await tx.query<{ operation_result: string; request_status: string }>(
    `select * from public.finalize_managed_usage_request_microusd(
       $1, $2, $3, $4, 'completed', $5, '{}'::jsonb)`,
    [userId, key, hashFor(key), `lease-${key}`, ACTUAL],
  );
  return row!;
}

/** The breaker's view of a plan-day: its counter plus whatever has not been folded into it yet. */
async function planDayTotal(): Promise<bigint> {
  const day = `plan_tier = 'free' and day = (now() at time zone 'UTC')::date`;
  const [changes] = await control.query<{ present: boolean }>(
    `select to_regclass('public.managed_usage_plan_daily_spend_changes') is not null as present`,
  );
  const [row] = await control.query<{ total: string }>(
    `select ((select coalesce(sum(committed_microusd), 0)
                from public.managed_usage_plan_daily_spend where ${day})
             ${
               changes?.present
                 ? `+ (select coalesce(sum(delta_microusd), 0)
                         from public.managed_usage_plan_daily_spend_changes where ${day})`
                 : ''
             })::text as total`,
  );
  return BigInt(row!.total);
}

async function waitUntilBlockedBy(pid: number, blockerPid: number): Promise<void> {
  for (let poll = 0; poll < 400; poll += 1) {
    const [row] = await control.query<{ blocked: boolean }>(
      `select $2::int = any(pg_blocking_pids($1::int)) as blocked`,
      [pid, blockerPid],
    );
    if (row?.blocked) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`backend ${pid} never waited on the blocker`);
}

function sqlState(error: unknown): string | null {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : null;
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain through 0459; commits rows under fresh accounts.
describe.skipIf(!connectionString)('managed usage lock order (0459)', () => {
  beforeAll(async () => {
    const open = () =>
      createDatabaseClient({
        provider: 'postgres',
        connectionString: connectionString!,
        poolSize: 1,
        statementTimeoutMs: 30_000,
      });
    control = open();
    blocker = open();
    finisher = open();
    starter = open();
  });

  afterAll(async () => {
    await Promise.all([control, blocker, finisher, starter].map((db) => db?.dispose()));
  });

  it('finishes one turn and admits the next for the same account without a deadlock', async () => {
    const userId = await openAccount();
    const running = `lock-order-running-${randomUUID()}`;
    const next = `lock-order-next-${randomUUID()}`;

    await finisher.transaction(async (tx) => {
      await actAs(tx, userId);
      expect((await reserve(tx, userId, running)).reservation_decision).toBe('acquired');
      await tx.query(`select * from public.mark_managed_usage_provider_started($1, $2, $3, $4)`, [
        userId,
        running,
        hashFor(running),
        `lease-${running}`,
      ]);
    });
    const before = await planDayTotal();

    let releaseBlocker!: () => void;
    const released = new Promise<void>((resolve) => {
      releaseBlocker = resolve;
    });
    let blockerPid = 0;
    let blockerReady!: () => void;
    const blockerHolding = new Promise<void>((resolve) => {
      blockerReady = resolve;
    });
    // The blocker holds the running turn's breaker hold (the finalization's
    // status trigger deletes it) and an uncommitted hold under the next key
    // (the reservation writes it right after it locks the plan-day row).
    const blocking = blocker
      .transaction(async (tx) => {
        const [row] = await tx.query<{ pid: number }>(`select pg_backend_pid() as pid`);
        blockerPid = Number(row!.pid);
        await tx.query(
          `select 1 from public.managed_usage_plan_breaker_holds
            where user_id = $1 and idempotency_key = $2 for update`,
          [userId, running],
        );
        await tx.execute(
          `insert into public.managed_usage_plan_breaker_holds
             (user_id, idempotency_key, plan_tier, day, admitted_microusd)
           values ($1, $2, 'free', (now() at time zone 'UTC')::date, 0)`,
          [userId, next],
        );
        blockerReady();
        await released;
        throw new Error('blocker rolls back');
      })
      .catch(() => undefined);
    await blockerHolding;

    let finisherPid = 0;
    const finishing = finisher.transaction(async (tx) => {
      finisherPid = await actAs(tx, userId);
      return finalize(tx, userId, running);
    });
    while (finisherPid === 0) await new Promise((resolve) => setTimeout(resolve, 5));
    await waitUntilBlockedBy(finisherPid, blockerPid);

    let starterPid = 0;
    const starting = starter.transaction(async (tx) => {
      starterPid = await actAs(tx, userId);
      return reserve(tx, userId, next);
    });
    while (starterPid === 0) await new Promise((resolve) => setTimeout(resolve, 5));
    await waitUntilBlockedBy(starterPid, blockerPid);

    // Both are parked past their first lock; release them together.
    releaseBlocker();
    await blocking;
    const [finished, started] = await Promise.allSettled([finishing, starting]);

    const finishedError = finished.status === 'rejected' ? sqlState(finished.reason) : null;
    const startedRow = started.status === 'fulfilled' ? started.value : null;
    expect({
      finalization:
        finished.status === 'fulfilled' ? finished.value.operation_result : finishedError,
      reservation: startedRow
        ? `${startedRow.reservation_decision}:${startedRow.error_code ?? ''}`
        : sqlState((started as PromiseRejectedResult).reason),
    }).toEqual({ finalization: 'finalized', reservation: 'acquired:' });

    // The breaker still counts what it should: the finished turn's hold left
    // and the next turn's hold arrived. Its billed actual comes back with its
    // cost row, which this fixture does not write.
    expect(await planDayTotal()).toBe(before - BigInt(HOLD) + BigInt(HOLD));
    const [hold] = await control.query<{ admitted: string }>(
      `select admitted_microusd::text as admitted from public.managed_usage_plan_breaker_holds
        where user_id = $1 and idempotency_key = $2`,
      [userId, next],
    );
    expect(hold?.admitted).toBe(String(HOLD));
  }, 60_000);

  it('a finished request and a cost row reach the breaker without the plan-day row lock', async () => {
    const userId = await openAccount();
    const key = `lock-order-cost-${randomUUID()}`;
    await finisher.transaction(async (tx) => {
      await actAs(tx, userId);
      expect((await reserve(tx, userId, key)).reservation_decision).toBe('acquired');
      await tx.query(`select * from public.mark_managed_usage_provider_started($1, $2, $3, $4)`, [
        userId,
        key,
        hashFor(key),
        `lease-${key}`,
      ]);
    });
    const before = await planDayTotal();

    // Another account's reservation holds the plan-day row for the whole test.
    const holding = await control.query<{ plan_tier: string }>(
      `select plan_tier from public.managed_usage_plan_daily_spend
        where plan_tier = 'free' and day = (now() at time zone 'UTC')::date`,
    );
    expect(holding).toHaveLength(1);
    let release!: () => void;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let locked!: () => void;
    const lockedRow = new Promise<void>((resolve) => {
      locked = resolve;
    });
    const rowHolder = blocker
      .transaction(async (tx) => {
        await tx.query(
          `select 1 from public.managed_usage_plan_daily_spend
            where plan_tier = 'free' and day = (now() at time zone 'UTC')::date for update`,
        );
        locked();
        await released;
      })
      .catch(() => undefined);
    await lockedRow;

    try {
      await finisher.transaction(async (tx) => {
        await actAs(tx, userId);
        await tx.execute(`set local lock_timeout = '2s'`);
        expect((await finalize(tx, userId, key)).operation_result).toBe('finalized');
      });
      await control.execute(
        `insert into public.provider_cost_events
           (user_id, capability, provider, model, unit_basis, units, provider_cost_cents,
            billed_cents, source_ref, provider_estimated_cost_microusd)
         values ($1, 'chat', 'openai', 'fixture-model', 'token', 0, 15, 15, $2, $3)`,
        [userId, `managed_usage:${userId}:${key}:${hashFor(key)}`, ACTUAL],
      );
    } finally {
      release();
      await rowHolder;
    }

    expect(await planDayTotal()).toBe(before - BigInt(HOLD) + BigInt(ACTUAL));
  }, 60_000);
});
