// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

import {
  CODE_HARNESS_IDEMPOTENCY_PREFIX,
  getCodeHarnessDailySpendCents,
} from '@/lib/e2b/provider-proxy-budget';
import {
  getOrganizationMonthToDateSpendCents,
  readSettledCostPositions,
  summarizeCogs,
  summarizeCogsAccountAttribution,
  summarizeOrganizationSpend,
  summarizeTaskEconomics,
} from '@/lib/services/cogs-ledger-service';

/**
 * Costs under half a cent against PostgreSQL, where the readers add them up. The
 * fixture database holds the full chain and every case rolls back.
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

const ROWS = 1_000;
const ROW_MICROUSD = 400;
const TOTAL_CENTS = 40;
const OWNER = 'sub-cent-owner';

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

interface RowKind {
  ref: string;
  outcome?: 'delivered' | 'undelivered' | 'stopped';
  userId?: string | null;
  organizationId?: string | null;
  /** Rows of one task repeat it; otherwise each row is a task of its own. */
  taskRef?: 'own' | 'none' | 'repeated';
}

async function insertRows(tx: DatabaseAdapter, kind: RowKind, count = ROWS): Promise<void> {
  await tx.execute(
    `insert into public.provider_cost_events
       (user_id, organization_id, capability, provider, unit_basis, units, provider_cost_cents,
        provider_estimated_cost_microusd, source_ref, task_outcome, task_ref)
     select $1, $2::uuid, 'chat', 'test-provider', 'token', 100, 0, $3::bigint,
            $4::text || ':' || n, $5,
            case $6::text when 'own' then $4::text || '-task-' || n
                          when 'repeated' then $4::text || '-task' end
       from generate_series(1, $7::integer) n`,
    [
      kind.userId === undefined ? OWNER : kind.userId,
      kind.organizationId ?? null,
      ROW_MICROUSD,
      kind.ref,
      kind.outcome ?? 'delivered',
      kind.taskRef ?? 'own',
      count,
    ],
  );
}

async function rolledBack(
  check: (tx: DatabaseAdapter, start: Date, end: Date) => Promise<void>,
): Promise<void> {
  await expect(
    db.transaction(async (tx) => {
      const [clock] = await tx.query<{ started: Date | string }>(
        `select transaction_timestamp() as started`,
      );
      await check(tx, new Date(clock!.started), new Date(Date.now() + 60_000));
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!connectionString)('a thousand costs of 400 microUSD are 40 cents', () => {
  it('in the period summary, its absorbed part and its margin', async () => {
    await rolledBack(async (tx, start, end) => {
      await insertRows(tx, { ref: 'delivered' });
      await insertRows(tx, { ref: 'failed', outcome: 'undelivered' });
      await tx.execute(
        `insert into public.provider_cost_events
           (user_id, capability, provider, unit_basis, units, provider_cost_cents, billed_cents, source_ref)
         values ($1, 'chat', 'test-provider', 'token', 100, 7, 200, 'before-microusd')`,
        [OWNER],
      );

      const cogs = await summarizeCogs(start, end, tx);

      // The last row is from before the microUSD column and keeps its whole cents.
      expect(cogs.providerCostCents).toBe(2 * TOTAL_CENTS + 7);
      expect(cogs.absorbedProviderCostCents).toBe(TOTAL_CENTS);
      expect(cogs.billedCents).toBe(200);
      expect(cogs.grossMarginCents).toBe(200 - 2 * TOTAL_CENTS - 7);
    });
  });

  it('for each kind of task, and per delivered task', async () => {
    await rolledBack(async (tx, start, end) => {
      await insertRows(tx, { ref: 'delivered' });
      await insertRows(tx, { ref: 'again', taskRef: 'repeated' }, ROWS + 1);
      await insertRows(tx, { ref: 'failed', outcome: 'undelivered' });
      await insertRows(tx, { ref: 'stopped', outcome: 'stopped' });
      await insertRows(tx, { ref: 'loose', taskRef: 'none' });

      const tasks = await summarizeTaskEconomics(start, end, tx);

      expect(tasks).toMatchObject({
        deliveredTasks: ROWS + 1,
        deliveredTaskCostCents: TOTAL_CENTS,
        repeatedTasks: 1,
        repeatCostCents: TOTAL_CENTS,
        undeliveredEvents: ROWS,
        undeliveredCostCents: TOTAL_CENTS,
        unattributedCostCents: TOTAL_CENTS,
        stoppedTasks: ROWS,
        stoppedCostCents: TOTAL_CENTS,
      });
      expect(tasks.costPerDeliveredTaskCents).toBeCloseTo(ROW_MICROUSD / 10_000, 10);
    });
  });

  it('with and without an account', async () => {
    await rolledBack(async (tx, start, end) => {
      await insertRows(tx, { ref: 'known' });
      await insertRows(tx, { ref: 'unknown', userId: null });

      expect(await summarizeCogsAccountAttribution(start, end, tx)).toEqual({
        activeAccounts: 1,
        attributedCostCents: TOTAL_CENTS,
        unattributedCostCents: TOTAL_CENTS,
      });
    });
  });

  it('for a workspace, on the operator page and against its contract', async () => {
    await rolledBack(async (tx) => {
      const organizationId = randomUUID();
      await tx.execute(`insert into public.profiles (id) values ($1)`, [OWNER]);
      await tx.execute(
        `insert into public.organizations (id, name, slug, owner_user_id, billing_plan_tier)
         values ($1, 'Fixture', $2, $3, 'enterprise')`,
        [organizationId, `fixture-${organizationId}`, OWNER],
      );
      await insertRows(tx, { ref: 'workspace', organizationId });
      await insertRows(tx, { ref: 'absorbed', organizationId, outcome: 'undelivered' });

      const line = (await summarizeOrganizationSpend({ db: tx })).find(
        (entry) => entry.organizationId === organizationId,
      );

      expect(line?.providerCostCents).toBe(2 * TOTAL_CENTS);
      expect(await getOrganizationMonthToDateSpendCents(organizationId, tx)).toBe(TOTAL_CENTS);
    });
  });

  it('row by row in the daily check, without the fee and tax AGI pays', async () => {
    await rolledBack(async (tx, start, end) => {
      await tx.execute(
        `insert into public.provider_cost_events
           (user_id, capability, provider, unit_basis, units, provider_cost_cents,
            provider_estimated_cost_microusd, source_ref, metadata)
         values ($1, 'chat', 'test-provider', 'token', 100, 0, 460, 'managed_usage:fee',
                 '{"purchaseFeeMicrousd": 22, "purchaseTaxMicrousd": 38, "purchaseAddedCents": 0}'),
                ($1, 'chat', 'test-provider', 'token', 100, 0, 0, 'managed_usage:gone:superseded',
                 '{"purchaseFeeMicrousd": 22, "purchaseTaxMicrousd": 38, "purchaseAddedCents": 0}')`,
        [OWNER],
      );

      const costs = await readSettledCostPositions(start, end, tx);

      expect(costs.map((row) => [row.sourceRef, row.providerCostMicrousd])).toEqual(
        expect.arrayContaining([
          ['managed_usage:fee', ROW_MICROUSD],
          ['managed_usage:gone:superseded', 0],
        ]),
      );
    });
  });

  it('against the daily ceiling of the coding harness, held calls included', async () => {
    await rolledBack(async (tx) => {
      const insertCalls = (prefix: string, status: string, settled: number | null) =>
        tx.execute(
          `insert into public.managed_usage_requests
             (user_id, idempotency_key, request_hash, provider, model, estimated_cost_cents,
              estimated_cost_microusd, actual_cost_cents, actual_cost_microusd, status,
              lease_token, lease_expires_at)
           select $1, $2::text || n, repeat('a', 64), 'test-provider', 'test-model', 0, $3::bigint,
                  case when $4::bigint is null then null else 0 end, $4::bigint, $5, 'lease',
                  now() + interval '1 hour'
             from generate_series(1, $6::integer) n`,
          [
            OWNER,
            `${CODE_HARNESS_IDEMPOTENCY_PREFIX}${prefix}`,
            ROW_MICROUSD,
            settled,
            status,
            ROWS,
          ],
        );
      await insertCalls('settled-', 'completed', ROW_MICROUSD);
      expect(await getCodeHarnessDailySpendCents(tx, OWNER)).toBe(TOTAL_CENTS);

      await insertCalls('held-', 'reserved', null);
      expect(await getCodeHarnessDailySpendCents(tx, OWNER)).toBe(2 * TOTAL_CENTS);
    });
  });
});
