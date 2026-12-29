// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

import {
  FINANCIAL_RETENTION_RULES,
  PLAN_BREAKER_RETENTION_DAYS,
  financialRetentionStatement,
} from './financial-record-retention';

/**
 * Every statement of the billing retention job against PostgreSQL, and what the
 * plan breaker rules leave. Every case rolls back.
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

const OWNER = 'retention-breaker-owner';
const OTHER = 'retention-breaker-other';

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

async function kept(tx: DatabaseAdapter, sql: string): Promise<string[]> {
  const rows = await tx.query<{ row: string }>(sql, [[OWNER, OTHER]]);
  return rows.map(({ row }) => row);
}

// llm-guardrail-allow: needs AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL at a disposable local Postgres holding the migration chain; every case rolls back.
describe.skipIf(!connectionString)('the billing retention job against Postgres', () => {
  it('removes plan breaker rows past their age and only those', async () => {
    await expect(
      db.transaction(async (tx) => {
        const old = PLAN_BREAKER_RETENTION_DAYS + 1;
        const fresh = PLAN_BREAKER_RETENTION_DAYS - 1;
        await tx.execute(
          `insert into public.managed_usage_plan_daily_accounts
             (plan_tier, day, user_id, legitimate_microusd)
           select 'premium', current_date - age.days, account, 1
             from (values ($1::text, $3::int), ($2, $3), ($1, $4)) as age(account, days)`,
          [OWNER, OTHER, old, fresh],
        );
        await tx.execute(
          `insert into public.managed_usage_plan_breaker_holds
             (user_id, idempotency_key, plan_tier, day, admitted_microusd)
           values ($1, 'hold-old', 'premium', current_date - $2::int, 1),
                  ($1, 'hold-fresh', 'premium', current_date - $3::int, 1)`,
          [OWNER, old, fresh],
        );
        await tx.execute(`delete from public.managed_usage_plan_daily_spend_changes`);
        await tx.execute(
          `insert into public.managed_usage_plan_daily_spend_changes
             (plan_tier, day, delta_microusd, created_at)
           select 'premium', current_date - days, days, now() - make_interval(days => days)
             from unnest($1::int[]) days`,
          [[old, fresh]],
        );

        for (const rule of FINANCIAL_RETENTION_RULES) {
          const { sql, params } = financialRetentionStatement(rule);
          await tx.query(sql, [...params]);
        }

        expect(
          await kept(
            tx,
            `select user_id || ':' || (current_date - day) as row
               from public.managed_usage_plan_daily_accounts where user_id = any($1::text[])`,
          ),
        ).toEqual([`${OWNER}:${fresh}`]);
        expect(
          await kept(
            tx,
            `select idempotency_key as row
               from public.managed_usage_plan_breaker_holds where user_id = any($1::text[])`,
          ),
        ).toEqual(['hold-fresh']);
        expect(
          await tx.query(
            `select delta_microusd::int as days from public.managed_usage_plan_daily_spend_changes`,
          ),
        ).toEqual([{ days: fresh }]);
        throw new RolledBack();
      }),
    ).rejects.toBeInstanceOf(RolledBack);
  });
});
