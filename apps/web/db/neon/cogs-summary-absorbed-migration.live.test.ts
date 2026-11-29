// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

/** 0430 against PostgreSQL: the fixture database holds the full chain; every case rolls back. */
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

class RolledBack extends Error {}

let db: DatabaseAdapter;

const INSERT_EVENT = `insert into public.provider_cost_events
  (capability, provider, unit_basis, units, provider_cost_cents, billed_cents, source_ref,
   task_outcome, metadata, occurred_at)
  values ('chat', 'fixture-provider', 'token', 1000, $1, $2, $3, $4, $5::jsonb,
          '2031-03-15T12:00:00Z')`;

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!connectionString)('0430 cost-of-goods summary', () => {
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

  it('reports undelivered provider cost and the uncollected shortfall on their own lines', async () => {
    await expect(
      db.transaction(async (tx) => {
        await tx.execute(INSERT_EVENT, [
          400,
          400,
          'managed_usage:delivered',
          'delivered',
          JSON.stringify({ uncollectedMicrousd: 60_000 }),
        ]);
        await tx.execute(INSERT_EVENT, [
          250,
          0,
          'absorbed_managed_usage:failed',
          'undelivered',
          JSON.stringify({ absorbedReason: 'provider_failed_after_output' }),
        ]);
        await tx.execute(INSERT_EVENT, [
          10,
          10,
          'managed_usage:malformed',
          'delivered',
          JSON.stringify({ uncollectedMicrousd: 'not a number' }),
        ]);
        const [row] = await tx.query<Record<string, string>>(
          `select * from public.cogs_summary('2031-03-01T00:00:00Z', '2031-04-01T00:00:00Z')`,
        );
        expect(Number(row?.['provider_cost_cents'])).toBe(660);
        expect(Number(row?.['billed_cents'])).toBe(410);
        expect(Number(row?.['absorbed_provider_cost_cents'])).toBe(250);
        expect(Number(row?.['uncollected_cents'])).toBe(6);
        expect(Number(row?.['gross_margin_cents'])).toBe(410 - 660);
        throw new RolledBack();
      }),
    ).rejects.toBeInstanceOf(RolledBack);
  });
});
