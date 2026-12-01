// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

/**
 * 0455 against PostgreSQL. The fixture database holds the full chain and every
 * case rolls back. The row-level security case runs as app_rls, the role the
 * application connects as.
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

const ALICE = 'computer_rules_alice';
const BOB = 'computer_rules_bob';

class RolledBack extends Error {}

let db: DatabaseAdapter;

beforeAll(() => {
  if (connectionString) {
    db = createDatabaseClient({
      provider: 'postgres',
      connectionString: connectionString as string,
      poolSize: 1,
    });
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

async function refused(tx: DatabaseAdapter, sql: string, params: unknown[]): Promise<void> {
  const name = `refused_${(savepoints += 1)}`;
  await tx.execute(`savepoint ${name}`);
  await expect(tx.execute(sql, params)).rejects.toThrow(/user_agent_threads_computer_rules_check/);
  await tx.execute(`rollback to savepoint ${name}`);
}

async function threadFor(tx: DatabaseAdapter, userId: string): Promise<string> {
  const [agent] = await tx.query<{ id: string }>(
    `insert into public.user_agents (user_id, name, environment) values ($1, 'Agent', 'computer')
     returning id`,
    [userId],
  );
  const [chat] = await tx.query<{ id: string }>(
    `insert into public.web_conversations (user_id) values ($1) returning id`,
    [userId],
  );
  await tx.execute(
    `insert into public.user_agent_threads (agent_id, user_id, conversation_id) values ($1, $2, $3)`,
    [agent!.id, userId, chat!.id],
  );
  return agent!.id;
}

const UPDATE = `update public.user_agent_threads set computer_rules = $3::jsonb
                 where agent_id = $1 and user_id = $2`;

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!connectionString)("0455 the person's rules for an agent's cloud computer", () => {
  it('starts every thread with no rules', async () => {
    await rolledBack(async (tx) => {
      const agent = await threadFor(tx, ALICE);
      const [row] = await tx.query<{ computer_rules: unknown }>(
        `select computer_rules from public.user_agent_threads where agent_id = $1`,
        [agent],
      );
      expect(row?.computer_rules).toEqual({});
    });
  });

  it('stores rules from the closed list and refuses any other key, value or shape', async () => {
    await rolledBack(async (tx) => {
      const agent = await threadFor(tx, ALICE);
      await tx.execute(UPDATE, [agent, ALICE, '{"purchase":"never","send":"ask"}']);
      const [row] = await tx.query<{ computer_rules: unknown }>(
        `select computer_rules from public.user_agent_threads where agent_id = $1`,
        [agent],
      );
      expect(row?.computer_rules).toEqual({ purchase: 'never', send: 'ask' });

      await refused(tx, UPDATE, [agent, ALICE, '{"credential":"ask"}']);
      await refused(tx, UPDATE, [agent, ALICE, '{"purchase":"act"}']);
      await refused(tx, UPDATE, [agent, ALICE, '{"purchase":true}']);
      await refused(tx, UPDATE, [agent, ALICE, '["purchase"]']);
    });
  });

  it('lets a person change only their own rules', async () => {
    await rolledBack(async (tx) => {
      const bobsAgent = await threadFor(tx, BOB);
      await tx.execute(`set local role app_rls`);
      await tx.execute(`select set_config('request.jwt.claim.sub', $1, true)`, [ALICE]);
      await tx.execute(`select set_config('request.jwt.claim.org_id', '', true)`);
      const changed = await tx.query(`${UPDATE} returning agent_id`, [
        bobsAgent,
        BOB,
        '{"purchase":"ask"}',
      ]);
      expect(changed).toEqual([]);
      await tx.execute(`reset role`);
      const [row] = await tx.query<{ computer_rules: unknown }>(
        `select computer_rules from public.user_agent_threads where agent_id = $1`,
        [bobsAgent],
      );
      expect(row?.computer_rules).toEqual({});
    });
  });
});
