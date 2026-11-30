// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

import { supersedeRecoveryCostEstimates } from '@/lib/services/cogs-ledger-service';

/**
 * 0451 against PostgreSQL through the real supersede statement. The fixture database holds the
 * full chain and every case rolls back.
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

const USER = 'cost-updated-at-owner';
const LONG_AGO = '2000-01-01T00:00:00Z';

class RolledBack extends Error {}

let db: DatabaseAdapter;

beforeAll(() => {
  if (connectionString) db = createDatabaseClient({ provider: 'postgres', connectionString });
});
afterAll(async () => {
  await db?.dispose();
});

async function insertRow(tx: DatabaseAdapter, sourceRef: string, estimate: boolean) {
  await tx.execute(
    `insert into public.provider_cost_events
       (user_id, capability, provider, model, unit_basis, units, provider_cost_cents,
        source_ref, metadata, updated_at)
     values ($1, 'chat', 'openai', 'fixture-model', 'token', 100, 5, $2, $3::jsonb, $4)`,
    [USER, sourceRef, JSON.stringify(estimate ? { recoveryEstimate: 'true' } : {}), LONG_AGO],
  );
}

async function withRolledBack(check: (tx: DatabaseAdapter) => Promise<void>): Promise<void> {
  await expect(
    db.transaction(async (tx) => {
      await tx.execute(`insert into public.profiles (id) values ($1) on conflict do nothing`, [
        USER,
      ]);
      await check(tx);
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!connectionString)('provider cost rows record their last rewrite (0451)', () => {
  it('stamps a superseded recovery estimate and leaves other rows alone', async () => {
    await withRolledBack(async (tx) => {
      await insertRow(tx, 'managed_usage:estimated-turn', true);
      await insertRow(tx, 'managed_usage:measured-turn', false);

      await supersedeRecoveryCostEstimates({
        userId: USER,
        sourceRefs: ['managed_usage:estimated-turn', 'managed_usage:measured-turn'],
        db: tx,
      });

      const rows = await tx.query<{ source_ref: string; stamped: boolean }>(
        `select source_ref, updated_at > $2::timestamptz as stamped
           from public.provider_cost_events where user_id = $1 order by source_ref`,
        [USER, LONG_AGO],
      );
      expect(rows).toEqual([
        { source_ref: 'managed_usage:estimated-turn:superseded', stamped: true },
        { source_ref: 'managed_usage:measured-turn', stamped: false },
      ]);
    });
  });

  it('gives a row written after the migration the time it was written', async () => {
    await withRolledBack(async (tx) => {
      await tx.execute(
        `insert into public.provider_cost_events
           (user_id, capability, provider, model, unit_basis, units, provider_cost_cents, source_ref)
         values ($1, 'chat', 'openai', 'fixture-model', 'token', 1, 1, 'managed_usage:new-turn')`,
        [USER],
      );
      const [row] = await tx.query<{ same: boolean }>(
        `select updated_at = created_at as same from public.provider_cost_events
          where source_ref = 'managed_usage:new-turn' and user_id = $1`,
        [USER],
      );
      expect(row?.same).toBe(true);
    });
  });
});
