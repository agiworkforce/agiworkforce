// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: () => undefined }));
vi.mock('@/features/admin/services/economics-summary', () => ({
  readEconomicsSummary: vi.fn(async () => ({
    totals: { revenue: { cashMicrousd: 0 }, cogs: { totalMicrousd: 0 } },
  })),
}));

import { readActiveAccounts, readProductMetrics } from '../product-metrics';

/**
 * Active accounts and retention against PostgreSQL, checked against a direct
 * count over each source table. Every case rolls back.
 */
const connectionString = process.env['AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
if (connectionString) {
  const address = new URL(connectionString);
  if (!LOCAL_HOSTS.has(address.hostname) || !/^\/[a-z0-9_]+_test$/.test(address.pathname)) {
    throw new Error('The KPI fixture runs only against a local database whose name ends in _test.');
  }
}

const TO = new Date('2026-11-30T12:00:00.000Z');
const DAY = 86_400_000;
const ago = (days: number, hours = 0) => new Date(TO.getTime() - days * DAY + hours * 3_600_000);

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

const run = connectionString ? describe : describe.skip;

async function profile(tx: DatabaseAdapter, id: string, createdAt: Date) {
  await tx.execute(`insert into public.profiles (id, created_at) values ($1, $2)`, [id, createdAt]);
}

async function message(tx: DatabaseAdapter, user: string, role: string, at: Date) {
  const rows = await tx.query<{ id: string }>(
    `insert into public.web_conversations (user_id) values ($1) returning id`,
    [user],
  );
  await tx.execute(
    `insert into public.web_messages (conversation_id, role, content, created_at)
     values ($1, $2, 'hi', $3)`,
    [rows[0]?.id, role, at],
  );
}

let sequence = 0;
async function cost(tx: DatabaseAdapter, user: string, at: Date) {
  await tx.execute(
    `insert into public.provider_cost_events
       (occurred_at, user_id, capability, provider, unit_basis, units, provider_cost_cents, source_ref)
     values ($1, $2, 'chat', 'test', 'token', 1, 1, $3)`,
    [at, user, `kpi-live-${(sequence += 1)}`],
  );
}

async function analytics(tx: DatabaseAdapter, user: string, at: Date) {
  await tx.execute(
    `insert into public.product_analytics_events (user_id, event_name, surface, occurred_at)
     values ($1, 'opened', 'web', $2)`,
    [user, at],
  );
}

/** One direct count per window, built per source table and unioned here. */
async function directActive(tx: DatabaseAdapter, from: Date, to: Date): Promise<number> {
  const bounds = [from, to];
  const [events, messages, costs] = await Promise.all([
    tx.query<{ u: string }>(
      `select user_id as u from public.product_analytics_events
        where user_id like 'kpi\\_%' and occurred_at >= $1 and occurred_at < $2`,
      bounds,
    ),
    tx.query<{ u: string }>(
      `select c.user_id as u from public.web_messages m
         join public.web_conversations c on c.id = m.conversation_id
        where c.user_id like 'kpi\\_%' and m.role = 'user' and m.created_at >= $1 and m.created_at < $2`,
      bounds,
    ),
    tx.query<{ u: string }>(
      `select user_id as u from public.provider_cost_events
        where user_id like 'kpi\\_%' and occurred_at >= $1 and occurred_at < $2`,
      bounds,
    ),
  ]);
  return new Set([...events, ...messages, ...costs].map((row) => row.u)).size;
}

type Baseline = {
  active: Awaited<ReturnType<typeof readActiveAccounts>>;
  d1: { numerator: number; denominator: number };
};

async function d1(tx: DatabaseAdapter) {
  const summary = await readProductMetrics({ from: ago(30), to: TO, db: tx });
  const found = summary.metrics.find((entry) => entry.metric === 'retention_d1');
  return { numerator: found?.numerator ?? 0, denominator: found?.denominator ?? 0 };
}

/**
 * The fixture database already holds accounts of its own, so each case compares
 * what the seeded rows add to the KPI with a direct count of only those rows.
 */
async function seeded(check: (tx: DatabaseAdapter, before: Baseline) => Promise<void>) {
  let failure: unknown = null;
  await expect(
    db.transaction(async (tx) => {
      const before: Baseline = { active: await readActiveAccounts(TO, tx), d1: await d1(tx) };
      // Cohort for D1: created in [to-2d, to-1d); its return window is [to-1d, to).
      const cohortDay = ago(2, 6);
      for (const id of ['kpi_msg', 'kpi_cost', 'kpi_event', 'kpi_old', 'kpi_idle']) {
        await profile(tx, id, cohortDay);
      }
      await profile(tx, 'kpi_week', ago(20));

      // Returned inside the day window through one source each; kpi_msg repeats.
      await message(tx, 'kpi_msg', 'user', ago(0, -0.5));
      await message(tx, 'kpi_msg', 'user', ago(0, -1));
      await analytics(tx, 'kpi_msg', ago(0, -2));
      await cost(tx, 'kpi_msg', ago(0, -3));
      await cost(tx, 'kpi_cost', ago(0, -4));
      await analytics(tx, 'kpi_event', ago(0, -5));
      // An assistant reply is not the person using the product.
      await message(tx, 'kpi_old', 'assistant', ago(0, -6));
      // Outside the day window: three days ago, ten days ago, forty days ago.
      await cost(tx, 'kpi_week', ago(3));
      await message(tx, 'kpi_old', 'user', ago(10));
      await message(tx, 'kpi_idle', 'user', ago(40));
      try {
        await check(tx, before);
      } catch (error) {
        failure = error;
      }
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
  if (failure) throw failure;
}

run('active accounts and retention against a database', () => {
  it('match a direct count over each source table for the day, week and month', async () => {
    await seeded(async (tx, before) => {
      const direct = {
        daily: await directActive(tx, ago(1), TO),
        weekly: await directActive(tx, ago(7), TO),
        monthly: await directActive(tx, ago(30), TO),
      };
      expect(direct).toEqual({ daily: 3, weekly: 4, monthly: 5 });
      const after = await readActiveAccounts(TO, tx);
      expect({
        daily: after.daily - before.active.daily,
        weekly: after.weekly - before.active.weekly,
        monthly: after.monthly - before.active.monthly,
      }).toEqual(direct);
    });
  });

  it('counts a cohort account as returned through any one source, once', async () => {
    await seeded(async (tx, before) => {
      const after = await d1(tx);
      // Cohort: the five accounts created in [to-2d, to-1d); returned in
      // [to-1d, to): kpi_msg (message, analytics, cost), kpi_cost, kpi_event.
      expect({
        numerator: after.numerator - before.d1.numerator,
        denominator: after.denominator - before.d1.denominator,
      }).toEqual({ numerator: 3, denominator: 5 });
    });
  });
});
