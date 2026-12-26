// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));

import { iterateLegalHoldExport } from '@/lib/services/ediscovery-export-service';

/**
 * 0489 against PostgreSQL, as app_rls under a person's claims. The fixture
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

const ALICE = 'council_alice';
const BOB = 'council_bob';
const ADMIN = 'council_admin';
const WORKSPACE = randomUUID();
const OTHER_WORKSPACE = randomUUID();

const RUN_TABLES = [
  'councils',
  'council_agents',
  'council_tasks',
  'council_messages',
  'council_artifacts',
] as const;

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
        `insert into public.profiles (id) values ($1), ($2), ($3) on conflict do nothing`,
        [ALICE, BOB, ADMIN],
      );
      for (const id of [WORKSPACE, OTHER_WORKSPACE]) {
        await tx.execute(
          `insert into public.organizations (id, name, slug, licensed_seats)
           values ($1, 'Council fixture', $2, 5)`,
          [id, `council-${id}`],
        );
        await tx.execute(
          `insert into public.organization_members (organization_id, user_id, role, status)
           values ($1, $2, 'member', 'active'), ($1, $3, 'member', 'active'),
                  ($1, $4, 'admin', 'active')`,
          [id, ALICE, BOB, ADMIN],
        );
      }
      await check(tx);
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
}

async function asPerson(
  tx: DatabaseAdapter,
  userId: string,
  organizationId: string | null = null,
): Promise<void> {
  await tx.execute(`set local role app_rls`);
  await tx.execute(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
  await tx.execute(`select set_config('request.jwt.claim.org_id', $1, true)`, [
    organizationId ?? '',
  ]);
}

/** A refused statement ends its transaction, so each one runs inside its own savepoint. */
async function refusal(tx: DatabaseAdapter, sql: string, params: unknown[]): Promise<unknown> {
  await tx.execute(`savepoint refused`);
  try {
    await tx.execute(sql, params);
  } catch (error) {
    await tx.execute(`rollback to savepoint refused`);
    return error;
  }
  throw new Error(`The database accepted: ${sql}`);
}

const RLS_REFUSED = { code: '42501' };

interface Council {
  runId: string;
  agentId: string;
  taskId: string;
}

const TASK_SQL = `insert into public.council_tasks
    (run_id, user_id, agent_id, task_key, kind, stage, title, assignment, output)
  values ($1, $2, $3, $4, 'plan', 'plan', 'Plan', 'Plan the answer', 'Written by the lead')
  returning id`;
const ARTIFACT_SQL = `insert into public.council_artifacts
    (run_id, user_id, agent_id, task_id, name, version, content)
  values ($1, $2, $3, $4, 'draft', $5, 'Shared draft')`;

async function startRun(tx: DatabaseAdapter, userId: string): Promise<string> {
  const [run] = await tx.query<{ id: string }>(
    `insert into public.cloud_agent_runs
       (user_id, request_id, origin_surface, work_mode, provider, model, state)
     values ($1, $2, 'web', 'agiwork', 'fixture', 'fixture', 'running') returning id`,
    [userId, randomUUID()],
  );
  return run!.id;
}

async function startCouncil(tx: DatabaseAdapter, userId: string): Promise<Council> {
  const runId = await startRun(tx, userId);
  await tx.execute(
    `insert into public.councils
       (run_id, user_id, launch_id, objective, config, spend_limit_microusd)
     values ($1, $2, $3, 'What should we build?', '{}'::jsonb, 1000000)`,
    [runId, userId, randomUUID()],
  );
  const [agent] = await tx.query<{ id: string }>(
    `insert into public.council_agents
       (run_id, user_id, agent_key, position, function, role, name, model)
     values ($1, $2, 'lead', 0, 'architect', 'lead', 'Lead', 'fixture') returning id`,
    [runId, userId],
  );
  const [task] = await tx.query<{ id: string }>(TASK_SQL, [runId, userId, agent!.id, 'plan']);
  await tx.execute(
    `insert into public.council_messages (run_id, user_id, kind, author, from_agent_id, task_id, body)
     values ($1, $2, 'announcement', 'agent', $3, $4, 'The plan is ready')`,
    [runId, userId, agent!.id, task!.id],
  );
  await tx.execute(ARTIFACT_SQL, [runId, userId, agent!.id, task!.id, 1]);
  return { runId, agentId: agent!.id, taskId: task!.id };
}

async function visible(tx: DatabaseAdapter, runId: string): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const table of RUN_TABLES) {
    const [row] = await tx.query<{ count: number }>(
      `select count(*)::int as count from public.${table} where run_id = $1`,
      [runId],
    );
    counts[table] = row!.count;
  }
  return counts;
}

const each = (count: number) => Object.fromEntries(RUN_TABLES.map((table) => [table, count]));

/** Every write of someone who may not write this council, under each name a row could carry. */
async function expectNoWrites(
  tx: DatabaseAdapter,
  names: readonly string[],
  council: Council,
): Promise<void> {
  const { runId, agentId, taskId } = council;
  for (const owner of names) {
    const attempts: [string, unknown[]][] = [
      [
        `insert into public.councils (run_id, user_id, launch_id, objective, config, spend_limit_microusd)
         values ($1, $2, $3, 'x', '{}'::jsonb, 1)`,
        [runId, owner, randomUUID()],
      ],
      [
        `insert into public.council_agents (run_id, user_id, agent_key, position, function, role, name, model)
         values ($1, $2, 'other', 1, 'responder', 'x', 'x', 'x')`,
        [runId, owner],
      ],
      [TASK_SQL, [runId, owner, agentId, 'other']],
      [
        `insert into public.council_messages (run_id, user_id, kind, author, body)
         values ($1, $2, 'instruction', 'person', 'x')`,
        [runId, owner],
      ],
      [ARTIFACT_SQL, [runId, owner, agentId, taskId, 2]],
    ];
    for (const [sql, params] of attempts) {
      expect(await refusal(tx, sql, params), sql).toMatchObject(RLS_REFUSED);
    }
  }
  for (const [table, set] of [
    ['councils', `stage = 'done'`],
    ['council_agents', `control = 'cancelled'`],
    ['council_tasks', `output = 'changed'`],
    ['council_messages', `body = 'changed'`],
  ]) {
    expect(
      await tx.execute(`update public.${table} set ${set} where run_id = $1`, [runId]),
      `${table} was changed`,
    ).toBe(0);
  }
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!connectionString)('councils under row-level security (0489)', () => {
  it('lets the owner start a council, read it and move it on, but not remove it', async () => {
    await rolledBack(async (tx) => {
      await asPerson(tx, ALICE);
      const council = await startCouncil(tx, ALICE);
      expect(await visible(tx, council.runId)).toEqual(each(1));
      expect(
        await tx.execute(
          `update public.councils set stage = 'respond', revision = revision + 1 where run_id = $1`,
          [council.runId],
        ),
      ).toBe(1);
      expect(
        await tx.execute(`update public.council_tasks set status = 'completed' where id = $1`, [
          council.taskId,
        ]),
      ).toBe(1);
      for (const [sql, params] of [
        [`delete from public.councils where run_id = $1`, [council.runId]],
        [`update public.council_artifacts set content = 'x' where run_id = $1`, [council.runId]],
      ] as [string, unknown[]][]) {
        expect(await refusal(tx, sql, params)).toMatchObject({
          ...RLS_REFUSED,
          message: expect.stringMatching(/permission denied for table/),
        });
      }
    });
  });

  it('shows another person nothing and refuses their writes', async () => {
    await rolledBack(async (tx) => {
      await asPerson(tx, ALICE);
      const council = await startCouncil(tx, ALICE);
      await asPerson(tx, BOB);
      expect(await visible(tx, council.runId)).toEqual(each(0));
      await expectNoWrites(tx, [BOB, ALICE], council);
    });
  });

  it('shows a workspace council in its own workspace only, even to its owner', async () => {
    await rolledBack(async (tx) => {
      await asPerson(tx, ALICE, WORKSPACE);
      const council = await startCouncil(tx, ALICE);
      expect(await visible(tx, council.runId)).toEqual(each(1));
      for (const [person, workspace] of [
        [ALICE, null],
        [ALICE, OTHER_WORKSPACE],
        [BOB, WORKSPACE],
        [ADMIN, OTHER_WORKSPACE],
      ] as const) {
        await asPerson(tx, person, workspace);
        expect(await visible(tx, council.runId), `${person} in ${workspace}`).toEqual(each(0));
        await expectNoWrites(tx, [person, ALICE], council);
      }
    });
  });

  it('lets a member who may govern content read a workspace council and change nothing', async () => {
    await rolledBack(async (tx) => {
      await asPerson(tx, ALICE, WORKSPACE);
      const council = await startCouncil(tx, ALICE);
      await asPerson(tx, ADMIN, WORKSPACE);
      expect(await visible(tx, council.runId)).toEqual(each(1));
      await expectNoWrites(tx, [ALICE], council);
      // Their own name on a row of Alice's council passes the policy and stops at the key.
      expect(
        await refusal(
          tx,
          `insert into public.council_messages (run_id, user_id, kind, author, body)
           values ($1, $2, 'instruction', 'person', 'x')`,
          [council.runId, ADMIN],
        ),
      ).toMatchObject({ code: '23503' });
    });
  });

  it('refuses a row that names an agent or a task of another council', async () => {
    await rolledBack(async (tx) => {
      await asPerson(tx, ALICE);
      const theirs = await startCouncil(tx, ALICE);
      await asPerson(tx, BOB);
      const own = await startCouncil(tx, BOB);
      for (const [sql, params] of [
        [TASK_SQL, [own.runId, BOB, theirs.agentId, 'borrowed']],
        [ARTIFACT_SQL, [own.runId, BOB, theirs.agentId, own.taskId, 2]],
        [ARTIFACT_SQL, [own.runId, BOB, own.agentId, theirs.taskId, 2]],
        [
          `insert into public.council_messages (run_id, user_id, kind, author, to_agent_id, body)
           values ($1, $2, 'direct', 'person', $3, 'x')`,
          [own.runId, BOB, theirs.agentId],
        ],
        [
          `insert into public.council_agents
             (run_id, user_id, agent_key, position, function, role, name, model, parent_id)
           values ($1, $2, 'child', 1, 'specialist', 'x', 'x', 'x', $3)`,
          [own.runId, BOB, theirs.agentId],
        ],
      ] as [string, unknown[]][]) {
        expect(await refusal(tx, sql, params), sql).toMatchObject({ code: '23503' });
      }
    });
  });

  it('keeps one task per key and refuses the second writer of a version', async () => {
    await rolledBack(async (tx) => {
      await asPerson(tx, ALICE);
      const { runId, agentId, taskId } = await startCouncil(tx, ALICE);
      expect(await refusal(tx, TASK_SQL, [runId, ALICE, agentId, 'plan'])).toMatchObject({
        code: '23505',
        constraint: 'council_tasks_key',
      });
      expect(await refusal(tx, ARTIFACT_SQL, [runId, ALICE, agentId, taskId, 1])).toMatchObject({
        code: '23505',
        constraint: 'council_artifacts_version',
      });
      await tx.execute(ARTIFACT_SQL, [runId, ALICE, agentId, taskId, 2]);
    });
  });

  it('removes everything of a council when its run is deleted, and nothing of another', async () => {
    await rolledBack(async (tx) => {
      await asPerson(tx, ALICE);
      const gone = await startCouncil(tx, ALICE);
      const kept = await startCouncil(tx, ALICE);
      await tx.execute(`delete from public.cloud_agent_runs where id = $1 and user_id = $2`, [
        gone.runId,
        ALICE,
      ]);
      await tx.execute(`reset role`);
      expect(await visible(tx, gone.runId)).toEqual(each(0));
      expect(await visible(tx, kept.runId)).toEqual(each(1));
    });
  });

  it('keeps a preset to its owner, in the workspace it was saved in, while they are a member', async () => {
    await rolledBack(async (tx) => {
      const save = `insert into public.council_presets (user_id, name, config)
                    values ($1, 'Mine', '{}'::jsonb)`;
      const count = async () =>
        (
          await tx.query<{ count: number }>(
            `select count(*)::int as count from public.council_presets where user_id = $1`,
            [ALICE],
          )
        )[0]!.count;
      await asPerson(tx, ALICE);
      await tx.execute(save, [ALICE]);
      await asPerson(tx, ALICE, WORKSPACE);
      expect(await count()).toBe(0);
      await tx.execute(save, [ALICE]);
      expect(await count()).toBe(1);

      for (const [person, workspace] of [
        [BOB, null],
        [BOB, WORKSPACE],
        [ADMIN, WORKSPACE],
        [ALICE, OTHER_WORKSPACE],
      ] as const) {
        await asPerson(tx, person, workspace);
        expect(await count(), `${person} in ${workspace}`).toBe(0);
        expect(
          await tx.execute(`delete from public.council_presets where user_id = $1`, [ALICE]),
        ).toBe(0);
      }
      await asPerson(tx, BOB, WORKSPACE);
      expect(await refusal(tx, save, [ALICE])).toMatchObject(RLS_REFUSED);

      await tx.execute(`reset role`);
      await tx.execute(
        `delete from public.organization_members where organization_id = $1 and user_id = $2`,
        [WORKSPACE, ALICE],
      );
      await asPerson(tx, ALICE, WORKSPACE);
      expect(await count()).toBe(0);
      expect(await refusal(tx, save, [ALICE])).toMatchObject(RLS_REFUSED);
    });
  });

  it('carries the council’s text in a legal export of the workspace, and only there', async () => {
    await rolledBack(async (tx) => {
      await asPerson(tx, ALICE);
      await startCouncil(tx, ALICE);
      await asPerson(tx, ALICE, WORKSPACE);
      const council = await startCouncil(tx, ALICE);
      await tx.execute(`reset role`);
      const records: Record<string, unknown>[] = [];
      for await (const chunk of iterateLegalHoldExport(tx, {
        id: randomUUID(),
        organizationId: WORKSPACE,
        name: 'Fixture',
        reason: null,
        scope: 'organization',
        subjectUserId: null,
        custodianUserIds: [],
        resourceTypes: ['work_run'],
        createdByUserId: ADMIN,
        releasedAt: null,
        releasedByUserId: null,
        createdAt: new Date().toISOString(),
      })) {
        if (chunk.resourceType === 'work_run') records.push(...chunk.records.map((r) => r.data));
      }
      expect(records.map((record) => record['council_record'] ?? 'run')).toEqual([
        'run',
        'council',
        'council_task',
        'council_message',
        'council_artifact',
      ]);
      expect(records.slice(1).every((record) => record['run_id'] === council.runId)).toBe(true);
      expect(records[1]).toMatchObject({ objective: 'What should we build?' });
      expect(records[2]).toMatchObject({ agent_name: 'Lead', output: 'Written by the lead' });
      expect(records[4]).toMatchObject({ content: 'Shared draft' });
    });
  });
});
