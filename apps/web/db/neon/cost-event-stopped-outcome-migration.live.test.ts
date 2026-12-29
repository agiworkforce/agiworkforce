// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { getProviderPurchaseRates } from '@agiworkforce/model-registry';

import {
  recordSettledProviderCost,
  summarizeCogs,
  summarizeTaskEconomics,
} from '@/lib/services/cogs-ledger-service';

/**
 * 0445 against PostgreSQL through the real cost writer and readers. The fixture
 * database holds the full chain and every case rolls back.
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

const USER = 'ledger-stopped-owner';
const TURN = 's'.repeat(64);

class RolledBack extends Error {}

let db: DatabaseAdapter;

beforeAll(() => {
  if (connectionString) {
    db = createDatabaseClient({
      provider: 'postgres',
      connectionString,
      poolSize: 1,
    });
  }
});
afterAll(async () => {
  await db?.dispose();
});

async function withRows(
  rows: Array<{ outcome: 'delivered' | 'stopped' | 'undelivered'; ref: string; cents: number }>,
  check: (tx: DatabaseAdapter, start: Date, end: Date) => Promise<void>,
): Promise<void> {
  await expect(
    db.transaction(async (tx) => {
      await tx.execute(`insert into public.profiles (id) values ($1) on conflict do nothing`, [
        USER,
      ]);
      // The readers sum the whole database over a window; start at this transaction so rows
      // other committed cases left a moment ago stay outside it.
      const [clock] = await tx.query<{ started: Date | string }>(
        `select transaction_timestamp() as started`,
      );
      const start = new Date(clock?.started ?? Date.now());
      for (const row of rows) {
        await recordSettledProviderCost({
          userId: USER,
          organizationId: null,
          provider: 'openai',
          model: 'fixture-model',
          actualCostCents: row.cents,
          customerCanonicalMicrousd: row.outcome === 'undelivered' ? 0 : row.cents * 10_000,
          sourceRef: row.ref,
          taskOutcome: row.outcome,
          taskRef: row.outcome === 'stopped' ? TURN : `${row.ref}-task`,
          usage: { operation: 'chat', inputTokens: 100, outputTokens: 10 },
          db: tx,
        });
      }
      await check(tx, start, new Date(Date.now() + 60_000));
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!connectionString)('a stopped turn is recorded as stopped (0445)', () => {
  it('writes the stopped outcome for the chat row and its searches', async () => {
    await withRows(
      [
        { outcome: 'stopped', ref: 'managed_usage:stopped-turn', cents: 6 },
        { outcome: 'stopped', ref: 'perplexity_search:stopped-turn:call_1', cents: 1 },
        { outcome: 'stopped', ref: 'perplexity_search:stopped-turn:call_2', cents: 1 },
      ],
      async (tx) => {
        const written = await tx.query<{ task_outcome: string; billed_cents: number }>(
          `select task_outcome, billed_cents from public.provider_cost_events
            where user_id = $1 order by source_ref`,
          [USER],
        );
        expect(written.map((row) => row.task_outcome)).toEqual(['stopped', 'stopped', 'stopped']);
        // Still charged for what it consumed.
        expect(written.every((row) => Number(row.billed_cents) > 0)).toBe(true);
      },
    );
  });

  it('keeps stopped work out of delivered task cost and out of absorbed cost', async () => {
    await withRows(
      [
        { outcome: 'delivered', ref: 'managed_usage:delivered-turn', cents: 10 },
        { outcome: 'stopped', ref: 'managed_usage:stopped-turn', cents: 6 },
        { outcome: 'undelivered', ref: 'absorbed_managed_usage:failed-turn', cents: 3 },
      ],
      async (tx, start, end) => {
        // The cost ledger adds the sales tax AGI pays on each row.
        const ourCents = (cents: number) =>
          Math.round(cents * (1 + getProviderPurchaseRates('openai').salesTax));
        const tasks = await summarizeTaskEconomics(start, end, tx);
        expect(tasks.deliveredTasks).toBe(1);
        expect(tasks.deliveredTaskCostCents).toBe(ourCents(10));
        expect(tasks.stoppedTasks).toBe(1);
        expect(tasks.stoppedCostCents).toBe(ourCents(6));
        expect(tasks.undeliveredCostCents).toBe(ourCents(3));

        const cogs = await summarizeCogs(start, end, tx);
        expect(cogs.absorbedProviderCostCents).toBe(ourCents(3));
      },
    );
  });
});
