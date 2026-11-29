// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { setPlanBreakerAllowance } from '@/test/plan-breaker-allowance';

/**
 * Parallel requests from several devices against one account, each device on
 * its own PostgreSQL connection. A barrier releases every device into the
 * reservation at once, and the test checks that every device was waiting on it,
 * so the reservations really overlapped. The fixture database holds the full
 * chain; each case uses a fresh account, so committed rows never collide.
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

const DEVICES = 8;
const HOLD = 100_000;
const SESSION_CAP = 250_000;
const WEEKLY_CAP = 2_500_000;
const FLAGSHIP_CAP = 750_000;
const BARRIER_KEY = 7_429_001;

let control: DatabaseAdapter;
let devices: DatabaseAdapter[] = [];

function hashFor(device: number): string {
  return device.toString(16).padStart(2, '0').repeat(32);
}

async function openAccount(allocatedMicrousd: number): Promise<string> {
  const userId = `ledger-devices-${randomUUID()}`;
  await control.transaction(async (tx) => {
    await tx.execute(`insert into public.profiles (id) values ($1)`, [userId]);
    await tx.execute(
      `insert into public.token_credits
         (user_id, period_start, period_end, credits_allocated_cents, credits_allocated_microusd)
       values ($1, now() - interval '1 day', now() + interval '29 days', $2, $3)`,
      [userId, Math.round(allocatedMicrousd / 10_000), allocatedMicrousd],
    );
  });
  return userId;
}

/**
 * Runs `work` on every device at once. Each device opens its transaction and
 * then blocks on a shared lock the control connection holds exclusively; the
 * control connection releases it only after it has seen every device waiting.
 */
async function race<T>(work: (tx: DatabaseAdapter, device: number) => Promise<T>): Promise<T[]> {
  const [barrier] = await control.query<{ locked: boolean }>(
    `select pg_try_advisory_lock($1) as locked`,
    [BARRIER_KEY],
  );
  expect(barrier?.locked).toBe(true);
  const runs = devices.map((db, device) =>
    db.transaction(async (tx) => {
      await tx.query(`select pg_advisory_xact_lock_shared($1)`, [BARRIER_KEY]);
      return work(tx, device);
    }),
  );
  let waiting = 0;
  for (let poll = 0; poll < 200 && waiting < DEVICES; poll += 1) {
    const [row] = await control.query<{ waiting: string }>(
      `select count(*) as waiting from pg_locks
        where locktype = 'advisory' and not granted and objid = $1`,
      [BARRIER_KEY],
    );
    waiting = Number(row?.waiting ?? 0);
    if (waiting < DEVICES) await new Promise((resolve) => setTimeout(resolve, 25));
  }
  await control.query(`select pg_advisory_unlock($1)`, [BARRIER_KEY]);
  expect(waiting).toBe(DEVICES);
  return Promise.all(runs);
}

async function reserveOn(
  tx: DatabaseAdapter,
  userId: string,
  device: number,
  sessionCap: number | null,
): Promise<string> {
  await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
  await setPlanBreakerAllowance(tx);
  const [row] = await tx.query<{ reservation_decision: string }>(
    `select * from public.reserve_managed_usage_request_with_limits_microusd(
       $1, $2, $3, 'openai', 'fixture-model', $4, $5, 900, $6, $7, $8, false)`,
    [
      userId,
      `device-${device}-turn-0001`,
      hashFor(device),
      HOLD,
      `lease-${device}`,
      sessionCap,
      sessionCap === null ? null : WEEKLY_CAP,
      sessionCap === null ? null : FLAGSHIP_CAP,
    ],
  );
  return row?.reservation_decision ?? 'none';
}

async function ledgerOf(userId: string): Promise<{ used: number; held: number }> {
  const [row] = await control.query<{ used: string; held: string }>(
    `select
       (select credits_used_microusd from public.token_credits where user_id = $1) as used,
       (select coalesce(sum(amount_microusd), 0) from public.credit_transactions
         where user_id = $1 and transaction_type = 'deduction') as held`,
    [userId],
  );
  return { used: Number(row?.used ?? 0), held: Number(row?.held ?? 0) };
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; commits rows under fresh accounts.
describe.skipIf(!connectionString)('managed usage across devices at once', () => {
  beforeAll(async () => {
    const open = () =>
      createDatabaseClient({
        provider: 'postgres',
        connectionString: connectionString!,
        poolSize: 1,
        statementTimeoutMs: 30_000,
      });
    control = open();
    devices = Array.from({ length: DEVICES }, open);
  });

  afterAll(async () => {
    await Promise.all([control, ...devices].map((db) => db?.dispose()));
  });

  it('admits only what the 5-hour window allows, however many devices send at once', async () => {
    const userId = await openAccount(10_000_000);
    const decisions = await race((tx, device) => reserveOn(tx, userId, device, SESSION_CAP));

    // Serially: 0 and 100,000 and 200,000 are under 250,000, so three are
    // admitted and the window refuses the rest. Unlocked reads would admit all.
    expect(decisions.filter((decision) => decision === 'acquired')).toHaveLength(3);
    expect(decisions.filter((decision) => decision === 'session_limit')).toHaveLength(DEVICES - 3);
    expect(await ledgerOf(userId)).toEqual({ used: 3 * HOLD, held: 3 * HOLD });
  });

  it('never books more than the billing period holds, however many devices send at once', async () => {
    const userId = await openAccount(3 * HOLD + HOLD / 2);
    const decisions = await race((tx, device) => reserveOn(tx, userId, device, null));

    expect(decisions.filter((decision) => decision === 'acquired')).toHaveLength(3);
    const ledger = await ledgerOf(userId);
    expect(ledger.used).toBe(3 * HOLD);
    expect(ledger.used).toBeLessThanOrEqual(3 * HOLD + HOLD / 2);
  });

  it('counts a running turn at its spend while other devices start turns', async () => {
    const userId = await openAccount(10_000_000);
    // Device 0's turn is in flight with three step holds (300,000) and 20,000 spent.
    await control.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
      await setPlanBreakerAllowance(tx);
      await setPlanBreakerAllowance(tx);
      await reserveOn(tx, userId, 0, SESSION_CAP);
      await tx.query(`select * from public.mark_managed_usage_provider_started($1, $2, $3, $4)`, [
        userId,
        'device-0-turn-0001',
        hashFor(0),
        'lease-0',
      ]);
      for (const step of [1, 2, 3]) {
        await tx.query(
          `select * from public.extend_managed_usage_request_provider_step_microusd(
             $1, $2, $3, $4, $5, $6, $7, $8, $9, false)`,
          [
            userId,
            'device-0-turn-0001',
            hashFor(0),
            'lease-0',
            `provider:${step}`,
            HOLD,
            10_000_000,
            WEEKLY_CAP,
            FLAGSHIP_CAP,
          ],
        );
      }
      await tx.query(
        `select * from public.record_managed_usage_observed_cost_microusd($1, $2, $3, $4, 20000)`,
        [userId, 'device-0-turn-0001', hashFor(0), 'lease-0'],
      );
    });

    const decisions = await race((tx, device) =>
      device === 0 ? Promise.resolve('skipped') : reserveOn(tx, userId, device, SESSION_CAP),
    );

    // Another device's turn sees device 0's holds in full (300,000 >= 250,000):
    // only a turn's own steps and children count it at its spend.
    expect(decisions.filter((decision) => decision === 'acquired')).toHaveLength(0);
    expect((await ledgerOf(userId)).used).toBe(3 * HOLD);
  });
});
