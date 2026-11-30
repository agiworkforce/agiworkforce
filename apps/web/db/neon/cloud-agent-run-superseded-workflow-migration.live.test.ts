// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

/**
 * 0443 against PostgreSQL. The fixture database holds the full chain
 * and every case rolls back.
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

const USER = 'ledger-superseded-owner';

class RolledBack extends Error {}

let db: DatabaseAdapter;

function openFixture(): DatabaseAdapter {
  return createDatabaseClient({
    provider: 'postgres',
    connectionString: connectionString as string,
    poolSize: 1,
  });
}

beforeAll(() => {
  if (connectionString) db = openFixture();
});
afterAll(async () => {
  await db?.dispose();
});

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!connectionString)('a replaced durable workflow is told to stop (0443)', () => {
  async function withRun(
    check: (tx: DatabaseAdapter, runId: string) => Promise<void>,
  ): Promise<void> {
    await expect(
      db.transaction(async (tx) => {
        await tx.execute(`insert into public.profiles (id) values ($1) on conflict do nothing`, [
          USER,
        ]);
        await tx.execute(`select set_config('request.jwt.claim.sub', $1, true)`, [USER]);
        const [run] = await tx.query<{ id: string }>(
          `insert into public.cloud_agent_runs
             (user_id, request_id, origin_surface, work_mode, provider, model, workflow_run_id)
           values ($1, 'request-superseded-0001', 'web', 'chat', 'openai', 'fixture-model', 'wrun_durable')
           returning id`,
          [USER],
        );
        await check(tx, run?.id as string);
        throw new RolledBack();
      }),
    ).rejects.toBeInstanceOf(RolledBack);
  }

  it('stops only the replaced workflow and leaves the run uncancelled', async () => {
    const { supersedeCloudAgentWorkflow } =
      await import('@/lib/services/cloud-agent-execution-service');
    const { cloudAgentWorkflowStopRequested, isCloudAgentRunCancellationRequested } =
      await import('@/lib/services/cloud-agent-run-service');
    await withRun(async (tx, runId) => {
      const ask = (workflowRunId: string | null) =>
        cloudAgentWorkflowStopRequested(tx, { userId: USER, runId, workflowRunId });
      expect(await ask('wrun_durable')).toBeNull();

      await supersedeCloudAgentWorkflow(tx, {
        userId: USER,
        runId,
        workflowRunId: 'wrun_durable',
      });

      expect(await ask('wrun_durable')).toBe('superseded');
      expect(await ask('wrun_other')).toBeNull();
      expect(await ask(null)).toBeNull();
      // The request-scoped turn reads only the cancel flag, which is still clear.
      expect(await isCloudAgentRunCancellationRequested(tx, { userId: USER, runId })).toBe(false);
      const [row] = await tx.query<{ workflow_run_id: string | null }>(
        `select workflow_run_id from public.cloud_agent_runs where id = $1`,
        [runId],
      );
      expect(row?.workflow_run_id).toBeNull();
    });
  });
});
