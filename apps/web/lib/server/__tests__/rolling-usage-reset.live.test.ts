// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { rollingResetAt } from '@/lib/server/capability-limit-resets';
import { getRollingUsage } from '@/lib/server/rolling-usage';
import { getFreeTrialPublicUsage } from '@/lib/services/free-trial-service';
import { setPlanBreakerAllowance } from '@/test/plan-breaker-allowance';

vi.mock('server-only', () => ({}));

/**
 * An operator's "Reset usage" writes a `reset` credit transaction, and
 * admission (0396) counts only deductions after the latest one in every
 * rolling window. The usage meter and the limit messages read the same
 * windows through getRollingUsage, so they must clear them the same way: on
 * the release build the console reset cleared what admission enforced while
 * the chat banner still showed the week as nearly spent.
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

const WEEK_HOURS = 24 * 7;
const BEFORE_RESET = 900_000;
const AFTER_RESET = 40_000;
const WEEKLY_CAP = 1_000_000;

let control: DatabaseAdapter;

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; commits rows under a fresh account.
describe.skipIf(!connectionString)('rolling windows after an operator reset', () => {
  beforeAll(() => {
    control = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString!,
      poolSize: 1,
      statementTimeoutMs: 30_000,
    });
  });

  afterAll(async () => {
    await control?.dispose();
  });

  it('counts only what was used after the latest reset, as admission does', async () => {
    const userId = `rolling-reset-${randomUUID()}`;
    await control.transaction(async (tx) => {
      await tx.execute(`insert into public.profiles (id) values ($1)`, [userId]);
      const [account] = await tx.query<{ id: string }>(
        `insert into public.token_credits
           (user_id, period_start, period_end, credits_allocated_cents, credits_allocated_microusd)
         values ($1, now() - interval '1 day', now() + interval '29 days', 100000, 1000000000)
         returning id`,
        [userId],
      );
      const deduction = (amount: number, at: string) =>
        tx.execute(
          `insert into public.credit_transactions
             (user_id, credit_account_id, transaction_type, amount_cents, amount_microusd, created_at)
           values ($1, $2, 'deduction', $3, $4, now() - $5::interval)`,
          [userId, account!.id, Math.round(amount / 10_000), amount, at],
        );
      await deduction(BEFORE_RESET, '2 days');
      await tx.execute(
        `insert into public.credit_transactions
           (user_id, credit_account_id, transaction_type, amount_cents, metadata, created_at)
         values ($1, $2, 'reset', $3, '{"reason":"operator_dashboard_reset"}', now() - interval '1 day')`,
        [userId, account!.id, Math.round(BEFORE_RESET / 10_000)],
      );
      await deduction(AFTER_RESET, '1 hour');
    });

    const weekly = await getRollingUsage(control, userId, WEEK_HOURS, false);
    expect(weekly.usedMicrousd).toBe(AFTER_RESET);

    // Admission agrees: counting the pre-reset spend, 940,000 used would be
    // past this 100,000 weekly cap; counting from the reset, 40,000 is not.
    const decision = await control.transaction(async (tx) => {
      await tx.execute('set local role app_rls');
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
      await setPlanBreakerAllowance(tx);
      const key = `rolling-reset-${randomUUID()}`;
      const [row] = await tx.query<{ reservation_decision: string }>(
        `select * from public.reserve_managed_usage_request_with_limits_microusd(
           $1, $2, $3, 'openai', 'fixture-model', 100000, $4, 900, null, $5, null, false)`,
        [userId, key, 'ab'.repeat(32), `lease-${key}`, WEEKLY_CAP - BEFORE_RESET],
      );
      return row?.reservation_decision;
    });
    expect(decision).toBe('acquired');
  });

  /**
   * One short message a week ago, then most of the cap over the last days. The
   * oldest message leaves the window within the hour and frees 1% of it, so that
   * is not when it resets.
   */
  const SPEND = [
    { share: 0.01, hoursAgo: WEEK_HOURS - 1 },
    { share: 0.25, hoursAgo: 72 },
    { share: 0.25, hoursAgo: 48 },
    { share: 0.25, hoursAgo: 24 },
    { share: 0.24, hoursAgo: 1 },
  ];
  const hoursFromNow = (iso: string | null) =>
    Math.round((Date.parse(String(iso)) - Date.now()) / 3_600_000);

  async function spendWeek(tx: DatabaseAdapter, userId: string, scale = 1): Promise<void> {
    await tx.execute(`insert into public.profiles (id) values ($1)`, [userId]);
    const [account] = await tx.query<{ id: string }>(
      `insert into public.token_credits
         (user_id, period_start, period_end, credits_allocated_cents, credits_allocated_microusd)
       values ($1, now() - interval '1 day', now() + interval '29 days', 100000, 1000000000)
       returning id`,
      [userId],
    );
    for (const { share, hoursAgo } of SPEND) {
      const spent = Math.round(share * WEEKLY_CAP * scale);
      const requestId = randomUUID();
      // A hold of twice the cost, given back a moment later.
      for (const [amount, seconds] of [
        [spent * 2, 0],
        [-spent, 20],
      ] as const) {
        await tx.execute(
          `insert into public.credit_transactions
             (user_id, credit_account_id, transaction_type, amount_microusd, amount_cents, metadata, created_at)
           values ($1, $2, 'deduction', $3::bigint, 0,
                   jsonb_build_object('managed_usage_request_id', $4::text),
                   now() - make_interval(hours => $5, secs => -$6::int))`,
          [userId, account!.id, amount, requestId, hoursAgo, seconds],
        );
      }
    }
  }

  it('says a window resets when half of it is free, not when its first message leaves', async () => {
    const userId = `rolling-half-${randomUUID()}`;
    await control.transaction((tx) => spendWeek(tx, userId));

    const weekly = await getRollingUsage(control, userId, WEEK_HOURS, false, WEEKLY_CAP);

    expect(weekly.usedMicrousd).toBe(WEEKLY_CAP);
    // 1% and two quarters have left once the message of 48 hours ago does.
    expect(hoursFromNow(rollingResetAt(weekly.halfUsedAt, WEEK_HOURS))).toBe(WEEK_HOURS - 48);
  });

  it('waits for spend above the cap as well, as after a move to a smaller plan', async () => {
    const userId = `rolling-over-${randomUUID()}`;
    await control.transaction((tx) => spendWeek(tx, userId, 4));

    const weekly = await getRollingUsage(control, userId, WEEK_HOURS, false, WEEKLY_CAP);

    expect(hoursFromNow(rollingResetAt(weekly.halfUsedAt, WEEK_HOURS))).toBe(WEEK_HOURS - 1);
  });

  it('gives the Free windows the same meaning', async () => {
    const userId = `rolling-free-${randomUUID()}`;
    await control.transaction(async (tx) => {
      await tx.execute(
        `insert into public.profiles (id, created_at) values ($1, now() - interval '20 days')`,
        [userId],
      );
      for (const { share, hoursAgo } of SPEND) {
        await tx.execute(
          `insert into public.free_daily_usage_reservations
             (user_id, request_id, window_started_at, reserved_microusd, actual_cost_microusd,
              outcome, settled_at, created_at)
           select $1, $2, spent_at, $3::bigint, $3::bigint, 'completed', spent_at, spent_at
             from (select now() - make_interval(hours => $4) as spent_at) moment`,
          [userId, randomUUID(), Math.round(share * 1_000_000), hoursAgo],
        );
      }
    });

    const usage = await getFreeTrialPublicUsage(control, userId);

    expect(hoursFromNow(usage.weeklyResetAt)).toBe(WEEK_HOURS - 48);
  });
});
