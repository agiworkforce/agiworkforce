// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { getProviderPurchaseRates } from '@agiworkforce/model-registry';
import { setPlanBreakerAllowance } from '@/test/plan-breaker-allowance';

type UsageLimitPromotionServiceModule =
  typeof import('@/lib/services/usage-limit-promotion-service');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type ProductAnalyticsModule = typeof import('@/lib/server/product-analytics');
type AutoReloadServiceModule = typeof import('@/lib/services/auto-reload-service');
type LoggerModule = typeof import('@/lib/logger');

/**
 * A durable step replaced by its request-scoped twin (0443) books the provider
 * calls it completed as absorbed spend on the turn, once per replaced run and
 * within the turn's hold. Every case rolls back.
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

const auditDb = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => {
    if (!auditDb.current) throw new Error('fixture database is not bound');
    return auditDb.current;
  },
}));
vi.mock('@/lib/server/product-analytics', async (importOriginal) => ({
  ...(await importOriginal<ProductAnalyticsModule>()),
  trackMeteredCapability: vi.fn(),
  trackAuditedProductEvent: vi.fn(),
}));
vi.mock('@/lib/services/auto-reload-service', async (importOriginal) => ({
  ...(await importOriginal<AutoReloadServiceModule>()),
  maybeTriggerAutoReload: vi.fn(),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/services/usage-limit-promotion-service', async (importOriginal) => ({
  ...(await importOriginal<UsageLimitPromotionServiceModule>()),
  resolvePromotionalCaps: vi.fn(async ({ caps }: { caps: unknown }) => caps),
}));

import { randomUUID } from 'node:crypto';
import {
  reserveManagedUsageRequest,
  resetManagedUsageLedgerProbeForTests,
} from '@/lib/services/managed-usage-request-service';
import { bookSupersededWorkflowSpend } from '@/lib/workflows/superseded-workflow-spend';

const USER = 'superseded-spend-owner';
const HASH = 'e'.repeat(64);
const KEY = 'agi.chat.web.send.turn-superseded';
const TURN_MICROUSD = 91_404;
const WORKFLOW_RUN = 'wrun_superseded_spend';

class RolledBack extends Error {}

async function inTurn(
  db: DatabaseAdapter,
  work: (
    tx: DatabaseAdapter,
    turn: { runId: string; billing: Record<string, unknown> },
  ) => Promise<void>,
): Promise<void> {
  resetManagedUsageLedgerProbeForTests();
  await expect(
    db.transaction(async (tx) => {
      auditDb.current = tx;
      await tx.execute(`insert into public.profiles (id) values ($1) on conflict do nothing`, [
        USER,
      ]);
      await tx.execute(
        `insert into public.token_credits
           (user_id, period_start, period_end, credits_allocated_cents, credits_allocated_microusd)
         values ($1, now() - interval '1 day', now() + interval '29 days', 1000, 10000000)`,
        [USER],
      );
      await tx.execute(`select set_config('request.jwt.claim.sub', $1, true)`, [USER]);
      await setPlanBreakerAllowance(tx);
      const { db: _db, ...reservation } = await reserveManagedUsageRequest({
        db: tx,
        userId: USER,
        organizationId: null,
        idempotencyKey: KEY,
        requestHash: HASH,
        provider: 'openai',
        model: 'fixture-model',
        estimatedCostMicrousd: TURN_MICROUSD,
        leaseSeconds: 86_400,
        planTier: 'premium',
        isFlagship: false,
      });
      const [run] = await tx.query<{ id: string }>(
        `insert into public.cloud_agent_runs
           (user_id, request_id, origin_surface, work_mode, provider, model, superseded_workflow_run_id)
         values ($1, 'request-superseded-spend', 'web', 'chat', 'openai', 'fixture-model', $2)
         returning id`,
        [USER, WORKFLOW_RUN],
      );
      const runId = run?.id as string;
      // Two provider steps the replaced workflow finished, one tool step, and
      // one provider step another settlement owns.
      const operations: Array<[string, string, Record<string, unknown>]> = [
        [
          'provider:1',
          'provider',
          { billingIdempotencyKey: KEY, inputTokens: 1_000, outputTokens: 200 },
        ],
        [
          'provider:2',
          'provider',
          {
            billingIdempotencyKey: KEY,
            inputTokens: 2_000,
            outputTokens: 300,
            webSearchRequests: 2,
          },
        ],
        ['tool:1', 'tool', { billingIdempotencyKey: KEY }],
        [
          'provider:9',
          'provider',
          {
            billingIdempotencyKey: 'agi.chat.web.send.other-turn',
            inputTokens: 9_000,
            outputTokens: 900,
          },
        ],
      ];
      for (const [operationKey, kind, usage] of operations) {
        await tx.execute(
          `insert into public.cloud_agent_execution_operations
             (run_id, user_id, operation_key, operation_kind, input_hash, retry_safety,
              status, result, usage, completed_at)
           values ($1, $2, $3, $4, $5, 'unsafe', 'completed', '{}'::jsonb, $6::jsonb, now())`,
          [
            runId,
            USER,
            operationKey,
            kind,
            (randomUUID() + randomUUID()).replace(/-/g, ''),
            JSON.stringify(usage),
          ],
        );
      }
      await work(tx, { runId, billing: { kind: 'managed', ...reservation } });
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
  auditDb.current = undefined;
}

async function absorbedRows(tx: DatabaseAdapter) {
  return tx.query<{ source_ref: string; cost: string; charged: string; reason: string }>(
    `select source_ref, provider_estimated_cost_microusd::text as cost,
            customer_canonical_microusd::text as charged, metadata->>'absorbedReason' as reason
       from public.provider_cost_events
      where user_id = $1 and source_ref like 'absorbed_managed_usage:%'`,
    [USER],
  );
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!connectionString)('a replaced durable step books what it spent', () => {
  let db: DatabaseAdapter;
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

  it('books the completed provider steps of its own billing key once, as absorbed', async () => {
    await inTurn(db, async (tx, turn) => {
      const input = {
        userId: USER,
        runId: turn.runId,
        billing: turn.billing as never,
      };
      const served = { provider: 'openai', model: 'fixture-model' };
      const used = async () =>
        Number(
          (
            await tx.query<{ used: string }>(
              `select credits_used_microusd::text as used from public.token_credits where user_id = $1`,
              [USER],
            )
          )[0]?.used,
        );
      const usedBefore = await used();
      const granted = await bookSupersededWorkflowSpend(tx, tx, input, served, WORKFLOW_RUN);
      expect(granted).toBeGreaterThan(0);
      expect(granted).toBeLessThanOrEqual(TURN_MICROUSD);

      const rows = await absorbedRows(tx);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        source_ref: `absorbed_managed_usage:${USER}:${KEY}:${HASH}:superseded:${WORKFLOW_RUN}`,
        charged: '0',
        reason: 'superseded_execution',
        cost: String(granted + Math.round(granted * getProviderPurchaseRates('openai').salesTax)),
      });

      // A retried step finds the run already booked.
      expect(await bookSupersededWorkflowSpend(tx, tx, input, served, WORKFLOW_RUN)).toBe(0);
      expect(await absorbedRows(tx)).toHaveLength(1);

      // Absorbed: the account is not charged for it.
      expect(await used()).toBe(usedBefore);
    });
  });
});
