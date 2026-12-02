// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

import {
  RunTaskGrantRefusedError,
  loadRunTaskToolGrants,
  saveRunTaskToolGrants,
} from '@/lib/services/cloud-agent-run-task-grants';

/**
 * 0456 against PostgreSQL: a run's "Allow for this task" grants. The fixture
 * database holds the full chain and every case rolls back. Cases that depend on
 * row-level security run as app_rls, the role the application connects as.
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

const ALICE = 'task_grants_alice';
const BOB = 'task_grants_bob';
const SEND = 'mcp__gmail__send_email';
const WRITE = 'write_file';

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

async function rolledBack(check: (tx: DatabaseAdapter) => Promise<void>): Promise<void> {
  await expect(
    db.transaction(async (tx) => {
      await tx.execute(
        `insert into public.profiles (id) values ($1), ($2) on conflict do nothing`,
        [ALICE, BOB],
      );
      await check(tx);
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
}

let savepoints = 0;

async function refused(
  tx: DatabaseAdapter,
  sql: string,
  params: unknown[],
  pattern: RegExp,
): Promise<void> {
  const name = `refused_${(savepoints += 1)}`;
  await tx.execute(`savepoint ${name}`);
  await expect(tx.execute(sql, params)).rejects.toThrow(pattern);
  await tx.execute(`rollback to savepoint ${name}`);
}

async function asPerson(tx: DatabaseAdapter, userId: string): Promise<void> {
  await tx.execute(`set local role app_rls`);
  await tx.execute(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
  await tx.execute(`select set_config('request.jwt.claim.org_id', '', true)`);
}

async function insertRun(tx: DatabaseAdapter, userId: string, state = 'running'): Promise<string> {
  const [row] = await tx.query<{ id: string }>(
    `insert into public.cloud_agent_runs
       (user_id, request_id, origin_surface, work_mode, state, provider, model)
     values ($1, $2, 'web', 'chat', $3, 'openai', 'fixture-model')
     returning id`,
    [userId, `task-grants-${randomUUID()}`, state],
  );
  return row!.id;
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!connectionString)(
  'a run remembers Allow for this task until it ends (0456)',
  () => {
    it('starts every run with no grants', async () => {
      await rolledBack(async (tx) => {
        const runId = await insertRun(tx, ALICE);
        await expect(loadRunTaskToolGrants(tx, { userId: ALICE, runId })).resolves.toEqual(
          new Set(),
        );
      });
    });

    it('adds a grant to an active run and keeps the ones it already had', async () => {
      await rolledBack(async (tx) => {
        const runId = await insertRun(tx, ALICE);
        await saveRunTaskToolGrants(tx, { userId: ALICE, runId, toolNames: [SEND] });
        await saveRunTaskToolGrants(tx, { userId: ALICE, runId, toolNames: [WRITE, SEND] });

        await expect(loadRunTaskToolGrants(tx, { userId: ALICE, runId })).resolves.toEqual(
          new Set([SEND, WRITE]),
        );
      });
    });

    it('holds no grant once the run has ended or its cancellation was requested', async () => {
      await rolledBack(async (tx) => {
        const ended = await insertRun(tx, ALICE);
        await saveRunTaskToolGrants(tx, { userId: ALICE, runId: ended, toolNames: [SEND] });
        await tx.execute(`update public.cloud_agent_runs set state = 'completed' where id = $1`, [
          ended,
        ]);
        const stopping = await insertRun(tx, ALICE);
        await saveRunTaskToolGrants(tx, { userId: ALICE, runId: stopping, toolNames: [SEND] });
        await tx.execute(
          `update public.cloud_agent_runs set cancellation_requested_at = now() where id = $1`,
          [stopping],
        );

        await expect(loadRunTaskToolGrants(tx, { userId: ALICE, runId: ended })).resolves.toEqual(
          new Set(),
        );
        await expect(
          loadRunTaskToolGrants(tx, { userId: ALICE, runId: stopping }),
        ).resolves.toEqual(new Set());
        await expect(
          saveRunTaskToolGrants(tx, { userId: ALICE, runId: ended, toolNames: [WRITE] }),
        ).rejects.toBeInstanceOf(RunTaskGrantRefusedError);
      });
    });

    it("never reads or writes another person's run", async () => {
      await rolledBack(async (tx) => {
        const runId = await insertRun(tx, ALICE);
        await saveRunTaskToolGrants(tx, { userId: ALICE, runId, toolNames: [SEND] });

        await expect(loadRunTaskToolGrants(tx, { userId: BOB, runId })).resolves.toEqual(new Set());
        await expect(
          saveRunTaskToolGrants(tx, { userId: BOB, runId, toolNames: [WRITE] }),
        ).rejects.toBeInstanceOf(RunTaskGrantRefusedError);

        await asPerson(tx, BOB);
        const visible = await tx.query<{ task_tool_grants: string[] }>(
          `select task_tool_grants from public.cloud_agent_runs where id = $1`,
          [runId],
        );
        expect(visible).toEqual([]);
      });
    });

    it('refuses more than 64 grants, an empty name and a null', async () => {
      await rolledBack(async (tx) => {
        const runId = await insertRun(tx, ALICE);
        const many = Array.from({ length: 65 }, (_, index) => `tool_${index}`);
        await expect(
          saveRunTaskToolGrants(tx, { userId: ALICE, runId, toolNames: many }),
        ).rejects.toBeInstanceOf(RunTaskGrantRefusedError);
        await refused(
          tx,
          `update public.cloud_agent_runs set task_tool_grants = $2::text[] where id = $1`,
          [runId, many],
          /cloud_agent_runs_task_tool_grants_check/,
        );
        await refused(
          tx,
          `update public.cloud_agent_runs set task_tool_grants = array['']::text[] where id = $1`,
          [runId],
          /cloud_agent_runs_task_tool_grants_check/,
        );
        await refused(
          tx,
          `update public.cloud_agent_runs set task_tool_grants = array[null]::text[] where id = $1`,
          [runId],
          /cloud_agent_runs_task_tool_grants_check/,
        );
      });
    });
  },
);
