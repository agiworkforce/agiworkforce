// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));

import {
  confirmMcpBackgroundTaskDelivery,
  pollMcpBackgroundTask,
  recordMcpBackgroundTask,
  requestMcpBackgroundTaskCancellation,
  takeFinishedMcpBackgroundTasks,
} from '@/lib/connectors/mcp-background-tasks';

/**
 * 0486 against PostgreSQL: the statements of the MCP background task service
 * run as app_rls under the owner's claims. The fixture database holds the full
 * chain and every case rolls back.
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

const ALICE = 'mcp_tasks_alice';
const BOB = 'mcp_tasks_bob';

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

/**
 * The service opens its own transaction (the advisory lock and the counted
 * insert), and the Postgres adapter refuses one opened inside another. Inside
 * the fixture's rolled-back transaction it joins that one instead, as
 * app/api/projects/sync/__tests__/route.live.test.ts does.
 */
function joined(tx: DatabaseAdapter): DatabaseAdapter {
  return {
    query: (sql, params) => tx.query(sql, params),
    execute: (sql, params) => tx.execute(sql, params),
    transaction: (run) => run(joined(tx)),
    withUser: (token) => tx.withUser(token),
    withOrg: (organizationId) => tx.withOrg(organizationId),
    dispose: () => tx.dispose(),
  };
}

async function rolledBack(check: (tx: DatabaseAdapter) => Promise<void>): Promise<void> {
  await expect(
    db.transaction(async (tx) => {
      await tx.execute(
        `insert into public.profiles (id) values ($1), ($2) on conflict do nothing`,
        [ALICE, BOB],
      );
      await check(joined(tx));
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
}

async function asPerson(tx: DatabaseAdapter, userId: string): Promise<void> {
  await tx.execute(`set local role app_rls`);
  await tx.execute(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
  await tx.execute(`select set_config('request.jwt.claim.org_id', '', true)`);
}

async function insertConversation(tx: DatabaseAdapter, userId: string): Promise<string> {
  const [row] = await tx.query<{ id: string }>(
    `insert into public.web_conversations (user_id, title) values ($1, 'fixture') returning id`,
    [userId],
  );
  return row!.id;
}

function task(taskId = `task-${randomUUID()}`) {
  const now = new Date().toISOString();
  return {
    resultType: 'task',
    taskId,
    status: 'working',
    createdAt: now,
    lastUpdatedAt: now,
    ttlMs: 60_000,
    pollIntervalMs: 5_000,
  } as never;
}

function recordInput(userId: string, conversationId: string | null, turnId = 'turn-1') {
  return {
    userId,
    organizationId: null,
    conversationId,
    runId: null,
    turnId,
    toolCallId: 'call-1',
    connectorId: 'fixture-crm',
    toolName: 'research_account',
    googleUserData: false,
    task: task(),
    policedStatusMessage: null,
  };
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!connectionString)('MCP background tasks under row-level security (0486)', () => {
  it('records, polls to completion and hands the result to one turn, clearing its text', async () => {
    await rolledBack(async (tx) => {
      const conversationId = await insertConversation(tx, ALICE);
      await asPerson(tx, ALICE);
      const recorded = await recordMcpBackgroundTask(tx, recordInput(ALICE, conversationId));
      expect(recorded.kind).toBe('tracked');
      if (recorded.kind !== 'tracked') return;
      const outcome = await pollMcpBackgroundTask(
        tx,
        { userId: ALICE, taskRowId: recorded.row.id, ignoreSchedule: true },
        {
          withTaskServer: async (_row, operation) => ({
            ran: true,
            value: await operation({
              get: async () =>
                ({
                  status: 'completed',
                  result: { content: [{ type: 'text', text: 'done' }] },
                }) as never,
              cancel: async () => ({}),
            }),
          }),
          resultText: async () => 'done',
          serverText: async (_row, text) => text,
        },
      );
      expect(outcome.kind).toBe('finished');
      const input = {
        userId: ALICE,
        conversationId,
        turnId: 'turn-2',
        googleUserDataRouted: false,
      };
      const taken = await takeFinishedMcpBackgroundTasks(tx, input);
      expect(taken.map((row) => row.result_text)).toEqual(['done']);
      await expect(takeFinishedMcpBackgroundTasks(tx, input)).resolves.toEqual([]);
      await confirmMcpBackgroundTaskDelivery(
        tx,
        ALICE,
        taken.map((row) => row.id),
      );
      const [stored] = await tx.query<{ result_text: string | null }>(
        `select result_text from public.mcp_background_tasks where id = $1`,
        [recorded.row.id],
      );
      expect(stored?.result_text).toBeNull();
    });
  });

  it('follows a turn with no conversation by its turn id', async () => {
    await rolledBack(async (tx) => {
      await asPerson(tx, ALICE);
      const recorded = await recordMcpBackgroundTask(tx, recordInput(ALICE, null, 'turn-solo'));
      expect(recorded.kind).toBe('tracked');
      await requestMcpBackgroundTaskCancellation(tx, ALICE, {
        taskRowId: recorded.kind === 'tracked' ? recorded.row.id : '',
      });
    });
  });

  it('keeps one account’s tasks out of another’s reach', async () => {
    await rolledBack(async (tx) => {
      const conversationId = await insertConversation(tx, ALICE);
      await asPerson(tx, ALICE);
      const recorded = await recordMcpBackgroundTask(tx, recordInput(ALICE, conversationId));
      await asPerson(tx, BOB);
      const marked = await requestMcpBackgroundTaskCancellation(tx, BOB, {
        taskRowId: recorded.kind === 'tracked' ? recorded.row.id : '',
      });
      expect(marked).toEqual([]);
      const [visible] = await tx.query<{ count: string }>(
        `select count(*)::text as count from public.mcp_background_tasks`,
      );
      expect(visible?.count).toBe('0');
    });
  });

  it('refuses a task row that names another account’s conversation', async () => {
    await rolledBack(async (tx) => {
      const bobsConversation = await insertConversation(tx, BOB);
      await asPerson(tx, ALICE);
      // The insert policy's own refusal, not any error: a harness fault that
      // threw first would satisfy a bare toThrow().
      await expect(
        recordMcpBackgroundTask(tx, recordInput(ALICE, bobsConversation)),
      ).rejects.toMatchObject({
        code: '42501',
        message: expect.stringMatching(
          /new row violates row-level security policy for table "mcp_background_tasks"/,
        ),
      });
    });
  });

  it('removes a chat’s tasks when the chat row is deleted', async () => {
    await rolledBack(async (tx) => {
      const conversationId = await insertConversation(tx, ALICE);
      await asPerson(tx, ALICE);
      await recordMcpBackgroundTask(tx, recordInput(ALICE, conversationId));
      await tx.execute(`reset role`);
      await tx.execute(`delete from public.web_conversations where id = $1`, [conversationId]);
      const [left] = await tx.query<{ count: string }>(
        `select count(*)::text as count from public.mcp_background_tasks where conversation_id = $1`,
        [conversationId],
      );
      expect(left?.count).toBe('0');
    });
  });
});
