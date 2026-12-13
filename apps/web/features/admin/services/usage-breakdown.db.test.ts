// @vitest-environment node
type ImportedModuleType0 = typeof import('@/lib/logger');
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType0>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

import { ACTIVE_SUBSCRIPTION_STATUSES } from '@/lib/constants';

import { readActiveAccounts } from './product-metrics';

import {
  readFreePaidSplit,
  readRetentionByPlan,
  readUsageBreakdown,
  USAGE_DIMENSIONS,
  type UsageDimension,
} from './usage-breakdown';

/**
 * Runs the statistics against a real Postgres and compares each number with a count
 * written separately in this file. It needs a scratch database that holds the
 * `provider_cost_events`, `subscriptions`, `profiles`, `product_analytics_events`,
 * `web_messages` and `web_conversations` tables, plus the `staff_roles` and
 * `test_accounts` tables the customer filter reads (`stats-population.ts`), and is safe to empty: set
 * AGI_STATS_TEST_DATABASE_URL to one whose name contains "scratch". Without it the
 * suite is skipped, because the fake adapter other tests use never executes the SQL.
 */
const SCRATCH_URL = process.env['AGI_STATS_TEST_DATABASE_URL'];
const usable = Boolean(SCRATCH_URL && /scratch/i.test(SCRATCH_URL));

const NOW = new Date('2026-12-08T12:00:00.000Z');
const DAY = 86_400_000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();
const WINDOW = { from: new Date(NOW.getTime() - 30 * DAY), to: NOW };

let db: DatabaseAdapter;
let seq = 0;

async function event(row: {
  user: string | null;
  at: string;
  capability?: string;
  provider: string;
  model?: string | null;
  surface?: string | null;
}) {
  seq += 1;
  await db.execute(
    `insert into public.provider_cost_events
       (occurred_at, user_id, capability, provider, model, surface, unit_basis, units,
        provider_cost_cents, source_ref)
     values ($1, $2, $3, $4, $5, $6, 'request', 1, 1, $7)`,
    [
      row.at,
      row.user,
      row.capability ?? 'chat',
      row.provider,
      row.model ?? null,
      row.surface ?? null,
      `stats-test-${seq}`,
    ],
  );
}

async function direct(sql: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  return db.query<Record<string, unknown>>(sql, params);
}

// llm-guardrail-allow: needs AGI_STATS_TEST_DATABASE_URL at a scratch Postgres (its name contains "scratch") holding the statistics tables; the fake adapter never executes the SQL, so without one there is nothing to run.
describe.skipIf(!usable)('usage statistics against a real database', () => {
  beforeAll(async () => {
    db = createDatabaseClient({ connectionString: SCRATCH_URL as string });
    await db.execute(
      'truncate public.provider_cost_events, public.subscriptions, public.profiles, public.product_analytics_events, public.web_messages, public.web_conversations',
    );

    const profile = (id: string, createdDaysAgo: number) =>
      db.execute('insert into public.profiles (id, created_at) values ($1, $2)', [
        id,
        ago(createdDaysAgo),
      ]);
    for (const [id, age] of [
      ['u_free_a', 100],
      ['u_free_b', 100],
      ['u_pro', 100],
      ['u_max', 100],
      ['u_expired', 100],
      ['u_idle', 100],
      // The D7 cohort: created 7.5 days before `to`, measured on the day ending at `to`.
      ['u_d7_free', 7.5],
      ['u_d7_pro', 7.5],
    ] as const) {
      await profile(id, age);
    }
    const subscription = (user: string, plan: string, status: string) =>
      db.execute(
        'insert into public.subscriptions (user_id, plan_tier, status) values ($1, $2, $3)',
        [user, plan, status],
      );
    await subscription('u_free_a', 'free', 'active');
    await subscription('u_pro', 'premium', 'active');
    await subscription('u_max', 'max', 'trialing');
    await subscription('u_expired', 'premium', 'canceled');
    await subscription('u_d7_pro', 'premium', 'active');

    await event({
      user: 'u_free_a',
      at: ago(2),
      provider: 'anthropic',
      model: 'm-a',
      surface: 'web',
    });
    await event({
      user: 'u_free_a',
      at: ago(3),
      provider: 'anthropic',
      model: 'm-a',
      surface: 'web',
    });
    await event({
      user: 'u_free_b',
      at: ago(3),
      provider: 'openai',
      model: 'm-b',
      surface: 'mobile',
    });
    await event({ user: 'u_pro', at: ago(1), provider: 'anthropic', model: 'm-b', surface: 'web' });
    await event({ user: 'u_max', at: ago(1), provider: 'google', model: null, surface: null });
    await event({
      user: 'u_expired',
      at: ago(5),
      provider: 'openai',
      model: 'm-b',
      surface: 'desktop',
    });
    await event({ user: null, at: ago(5), provider: 'openai', model: 'm-b', surface: 'web' });
    // The retention cohort: one returns on the measured day, one does not.
    await event({
      user: 'u_d7_pro',
      at: ago(0.5),
      provider: 'anthropic',
      model: 'm-a',
      surface: 'web',
    });
    // Outside the window and infrastructure allocation: neither is a request.
    await event({
      user: 'u_idle',
      at: ago(40),
      provider: 'anthropic',
      model: 'm-a',
      surface: 'web',
    });
    await event({ user: 'u_idle', at: ago(1), capability: 'hosting', provider: 'vercel' });
    await event({ user: 'u_idle', at: ago(1), capability: 'database', provider: 'neon' });

    // An account that only chatted (no billed provider call) is still a user of the product.
    const [conversation] = await db.query<{ id: string }>(
      'insert into public.web_conversations (user_id) values ($1) returning id',
      ['u_free_b'],
    );
    await db.execute(
      `insert into public.web_messages (conversation_id, role, content, created_at, server_version)
       values ($1, 'user', 'hello', $2, 1)`,
      [conversation?.id, ago(4)],
    );
  });

  const INFRA = [
    'hosting',
    'database',
    'storage',
    'cache',
    'auth',
    'email',
    'observability',
    'vector',
    'notification',
    'egress',
    'connector',
    'artifact',
  ];

  it.each(USAGE_DIMENSIONS.filter((d): d is Exclude<UsageDimension, 'plan'> => d !== 'plan'))(
    'counts requests and distinct accounts by %s exactly as a direct count does',
    async (dimension) => {
      const column =
        dimension === 'model'
          ? "coalesce(model, 'unknown')"
          : dimension === 'provider'
            ? 'provider'
            : "coalesce(surface, 'unknown')";
      const expected = await direct(
        `select ${column} as key, count(*)::int as requests, count(distinct user_id)::int as users
           from public.provider_cost_events
          where occurred_at >= $1 and occurred_at < $2 and capability <> all($3)
          group by 1 order by 2 desc, 1`,
        [WINDOW.from.toISOString(), WINDOW.to.toISOString(), INFRA],
      );
      const result = await readUsageBreakdown(dimension, WINDOW, db);
      expect(result.state).toBe('value');
      if (result.state !== 'value') return;
      expect(
        result.value.rows.map((r) => ({ key: r.key, requests: r.requests, users: r.users })),
      ).toEqual(
        expected.map((r) => ({ key: r['key'], requests: r['requests'], users: r['users'] })),
      );
      expect(result.value.totalRequests).toBe(8);
      expect(result.value.totalUsers).toBe(6);
    },
  );

  it('reads an expired subscription as free and counts each plan once per account', async () => {
    const expected = await direct(
      `select coalesce(case when s.status = any($4) then s.plan_tier end, 'free') as key,
              count(*)::int as requests, count(distinct e.user_id)::int as users
         from public.provider_cost_events e
         left join public.subscriptions s on s.user_id = e.user_id
        where e.occurred_at >= $1 and e.occurred_at < $2 and e.capability <> all($3)
        group by 1 order by 2 desc, 1`,
      [WINDOW.from.toISOString(), WINDOW.to.toISOString(), INFRA, ACTIVE_SUBSCRIPTION_STATUSES],
    );
    const result = await readUsageBreakdown('plan', WINDOW, db);
    if (result.state !== 'value') throw new Error('expected a value');
    expect(result.value.rows.map((r) => [r.key, r.requests, r.users])).toEqual(
      expected.map((r) => [r['key'], r['requests'], r['users']]),
    );
    const free = result.value.rows.find((r) => r.key === 'free');
    // u_free_a (2), u_free_b (1), u_expired (1) and the account-less row (1).
    expect(free?.requests).toBe(5);
    expect(free?.users).toBe(3);
  });

  it('says there is nothing to measure for a window with no requests', async () => {
    const empty = await readUsageBreakdown(
      'provider',
      { from: new Date('2020-01-01'), to: new Date('2020-02-01') },
      db,
    );
    expect(empty).toEqual({ state: 'empty' });
  });

  it('splits free and paid by the accounts that exist and by the accounts that were active', async () => {
    const split = await readFreePaidSplit(WINDOW, db);
    // Accounts: u_pro, u_max and u_d7_pro hold an entitled paid plan; u_expired does not.
    expect(split.accounts).toEqual({ state: 'value', value: { free: 5, paid: 3 } });
    const [active] = await direct(
      `select count(*)::int as total from (
         select user_id from public.provider_cost_events
          where user_id is not null and occurred_at >= $1 and occurred_at < $2
         union
         select c.user_id from public.web_messages m join public.web_conversations c on c.id = m.conversation_id
          where m.role = 'user' and m.created_at >= $1 and m.created_at < $2
         union
         select user_id from public.product_analytics_events
          where user_id is not null and occurred_at >= $1 and occurred_at < $2
       ) a`,
      [WINDOW.from.toISOString(), WINDOW.to.toISOString()],
    );
    expect(active?.['total']).toBe(7);
    if (split.active.state !== 'value') throw new Error('expected a value');
    expect(split.active.value.free + split.active.value.paid).toBe(7);
    // The same population as the monthly active accounts the product metrics report.
    expect((await readActiveAccounts(NOW, db)).monthly).toBe(7);
    // u_idle counts as active, as it does in those metrics, through its infrastructure
    // allocation rows; u_free_b counts through its chat message alone.
    expect(split.active.value).toEqual({ free: 4, paid: 3 });
  });

  it('measures D7 retention by the plan an account holds now', async () => {
    const retention = await readRetentionByPlan(NOW, db);
    if (retention.state !== 'value') throw new Error('expected a value');
    const row = (plan: string) => retention.value.find((r) => r.plan === plan);
    expect(row('premium')?.d7).toEqual({ cohort: 1, returned: 1, rate: 1 });
    expect(row('free')?.d7).toEqual({ cohort: 1, returned: 0, rate: 0 });
    // Nobody signed up on the D1 or D30 cohort days.
    expect(row('premium')?.d1).toEqual({ cohort: 0, returned: 0, rate: null });
    expect(row('free')?.d30).toEqual({ cohort: 0, returned: 0, rate: null });
  });
});
