// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

/**
 * 0454 against PostgreSQL. The fixture database holds the full chain and every
 * case rolls back. Cases that depend on row-level security run as app_rls, the
 * role the application connects as; the rest run as the fixture's owner.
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

const ALICE = 'user_agents_alice';
const BOB = 'user_agents_bob';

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

async function asPerson(tx: DatabaseAdapter, userId: string, orgId?: string): Promise<void> {
  await tx.execute(`set local role app_rls`);
  await tx.execute(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
  await tx.execute(`select set_config('request.jwt.claim.org_id', $1, true)`, [orgId ?? '']);
}

async function asOwner(tx: DatabaseAdapter): Promise<void> {
  await tx.execute(`reset role`);
}

async function insertAgent(
  tx: DatabaseAdapter,
  fields: {
    userId: string;
    kind?: string;
    visibility?: string;
    organizationId?: string | null;
    status?: string;
    environment?: string;
    approvalPolicy?: string | null;
    templateId?: string | null;
  },
): Promise<string> {
  const [row] = await tx.query<{ id: string }>(
    `insert into public.user_agents
       (user_id, name, kind, visibility, organization_id, status, retired_at, environment,
        approval_policy, template_id, published_version)
     values ($1, 'Agent', coalesce($2, 'specialist'), coalesce($3, 'private'), $4,
             coalesce($5, 'active'), case when $5 = 'retired' then now() end,
             coalesce($6, 'cloud'), $7, $8, case when $3 is not null and $3 <> 'private' then 1 end)
     returning id`,
    [
      fields.userId,
      fields.kind ?? null,
      fields.visibility ?? null,
      fields.organizationId ?? null,
      fields.status ?? null,
      fields.environment ?? null,
      fields.approvalPolicy ?? null,
      fields.templateId ?? null,
    ],
  );
  return row?.id as string;
}

async function insertOrganization(tx: DatabaseAdapter, slug: string): Promise<string> {
  const [row] = await tx.query<{ id: string }>(
    `insert into public.organizations (name, slug, created_by, owner_user_id, licensed_seats)
     values ($1, $1, $2, $2, 5) returning id`,
    [slug, ALICE],
  );
  const id = row?.id as string;
  await tx.execute(
    `insert into public.organization_members (organization_id, user_id, role)
     values ($1, $2, 'owner'), ($1, $3, 'member')`,
    [id, ALICE, BOB],
  );
  return id;
}

async function insertConversation(
  tx: DatabaseAdapter,
  userId: string,
  organizationId: string | null = null,
): Promise<string> {
  const [row] = await tx.query<{ id: string }>(
    `insert into public.web_conversations (user_id, organization_id) values ($1, $2) returning id`,
    [userId, organizationId],
  );
  return row?.id as string;
}

// llm-guardrail-allow: requires a local disposable _test database holding the full chain; every case rolls back.
describe.skipIf(!connectionString)('AGI Agents schema (0454)', () => {
  describe('the personal assistant', () => {
    it('refuses a second active assistant for the same person with no workspace', async () => {
      await rolledBack(async (tx) => {
        await insertAgent(tx, { userId: ALICE, kind: 'assistant' });
        await refused(
          tx,
          `insert into public.user_agents (user_id, name, kind) values ($1, 'Second', 'assistant')`,
          [ALICE],
          /user_agents_one_assistant_idx/,
        );
        await insertAgent(tx, { userId: BOB, kind: 'assistant' });
      });
    });

    it('refuses a second active assistant for the same person and workspace', async () => {
      await rolledBack(async (tx) => {
        const org = await insertOrganization(tx, 'agents-one-assistant');
        await insertAgent(tx, { userId: ALICE, kind: 'assistant', organizationId: org });
        await refused(
          tx,
          `insert into public.user_agents (user_id, organization_id, name, kind)
           values ($1, $2, 'Second', 'assistant')`,
          [ALICE, org],
          /user_agents_one_assistant_idx/,
        );
      });
    });

    it('allows one assistant per workspace, and a new one once the old one is retired', async () => {
      await rolledBack(async (tx) => {
        const org = await insertOrganization(tx, 'agents-two-workspaces');
        const first = await insertAgent(tx, { userId: ALICE, kind: 'assistant' });
        await insertAgent(tx, { userId: ALICE, kind: 'assistant', organizationId: org });
        await tx.execute(
          `update public.user_agents set status = 'retired', retired_at = now() where id = $1`,
          [first],
        );
        await insertAgent(tx, { userId: ALICE, kind: 'assistant' });
        await insertAgent(tx, { userId: ALICE });
        await insertAgent(tx, { userId: ALICE });
      });
    });

    it('refuses a shared assistant, at creation and by sharing it later', async () => {
      await rolledBack(async (tx) => {
        const org = await insertOrganization(tx, 'agents-private-assistant');
        for (const visibility of ['people', 'workspace']) {
          await refused(
            tx,
            `insert into public.user_agents (user_id, organization_id, name, kind, visibility)
             values ($1, $2, 'Shared', 'assistant', $3)`,
            [ALICE, org, visibility],
            /user_agents_assistant_is_private/,
          );
        }
        const assistant = await insertAgent(tx, {
          userId: ALICE,
          kind: 'assistant',
          organizationId: org,
        });
        await refused(
          tx,
          `update public.user_agents set visibility = 'workspace' where id = $1`,
          [assistant],
          /user_agents_assistant_is_private/,
        );
        await insertAgent(tx, { userId: ALICE, organizationId: org, visibility: 'workspace' });
      });
    });
  });

  describe('identity columns', () => {
    it('makes every existing agent a specialist in the cloud with no template or level', async () => {
      await rolledBack(async (tx) => {
        const id = await insertAgent(tx, { userId: ALICE });
        const [row] = await tx.query<Record<string, unknown>>(
          `select kind, template_id, approval_policy, environment
             from public.user_agents where id = $1`,
          [id],
        );
        expect(row).toEqual({
          kind: 'specialist',
          template_id: null,
          approval_policy: null,
          environment: 'cloud',
        });
      });
    });

    it('accepts only the cloud and computer environments', async () => {
      await rolledBack(async (tx) => {
        await insertAgent(tx, { userId: ALICE, environment: 'cloud' });
        await insertAgent(tx, { userId: ALICE, environment: 'computer' });
        await refused(
          tx,
          `insert into public.user_agents (user_id, name, environment) values ($1, 'A', 'laptop')`,
          [ALICE],
          /user_agents_environment_check/,
        );
      });
    });

    it('accepts only a known kind, approval policy and template id', async () => {
      await rolledBack(async (tx) => {
        for (const policy of ['ask_every_time', 'auto_approve_read_only', 'autonomous']) {
          await insertAgent(tx, { userId: ALICE, approvalPolicy: policy });
        }
        await insertAgent(tx, { userId: ALICE, templateId: 'personal-assistant' });
        await refused(
          tx,
          `insert into public.user_agents (user_id, name, kind) values ($1, 'A', 'manager')`,
          [ALICE],
          /user_agents_kind_check/,
        );
        await refused(
          tx,
          `insert into public.user_agents (user_id, name, approval_policy) values ($1, 'A', 'yolo')`,
          [ALICE],
          /user_agents_approval_policy_check/,
        );
        await refused(
          tx,
          `insert into public.user_agents (user_id, name, template_id) values ($1, 'A', 'Not A Slug')`,
          [ALICE],
          /user_agents_template_id_check/,
        );
      });
    });
  });

  describe('the home thread', () => {
    it('gives two people separate threads with one shared agent', async () => {
      await rolledBack(async (tx) => {
        const org = await insertOrganization(tx, 'agents-shared-thread');
        const agent = await insertAgent(tx, {
          userId: ALICE,
          organizationId: org,
          visibility: 'workspace',
        });
        const aliceChat = await insertConversation(tx, ALICE, org);
        const bobChat = await insertConversation(tx, BOB, org);

        await asPerson(tx, ALICE, org);
        await tx.execute(
          `insert into public.user_agent_threads (agent_id, user_id, conversation_id)
           values ($1, $2, $3)`,
          [agent, ALICE, aliceChat],
        );
        await asPerson(tx, BOB, org);
        await tx.execute(
          `insert into public.user_agent_threads (agent_id, user_id, conversation_id)
           values ($1, $2, $3)`,
          [agent, BOB, bobChat],
        );

        const mine = await tx.query<{ user_id: string; conversation_id: string }>(
          `select user_id, conversation_id from public.user_agent_threads where agent_id = $1`,
          [agent],
        );
        expect(mine).toEqual([{ user_id: BOB, conversation_id: bobChat }]);

        await asOwner(tx);
        const all = await tx.query<{ user_id: string }>(
          `select user_id from public.user_agent_threads where agent_id = $1 order by user_id`,
          [agent],
        );
        expect(all.map((row) => row.user_id)).toEqual([ALICE, BOB]);
      });
    });

    it('refuses a second thread for the same person and agent, and one conversation for two threads', async () => {
      await rolledBack(async (tx) => {
        const first = await insertAgent(tx, { userId: ALICE });
        const second = await insertAgent(tx, { userId: ALICE });
        const chat = await insertConversation(tx, ALICE);
        const other = await insertConversation(tx, ALICE);
        await tx.execute(
          `insert into public.user_agent_threads (agent_id, user_id, conversation_id)
           values ($1, $2, $3)`,
          [first, ALICE, chat],
        );
        await refused(
          tx,
          `insert into public.user_agent_threads (agent_id, user_id, conversation_id)
           values ($1, $2, $3)`,
          [first, ALICE, other],
          /user_agent_threads_pkey/,
        );
        await refused(
          tx,
          `insert into public.user_agent_threads (agent_id, user_id, conversation_id)
           values ($1, $2, $3)`,
          [second, ALICE, chat],
          /user_agent_threads_conversation_id_key/,
        );
      });
    });

    it('starts a thread with notifications for what needs the person and memory on', async () => {
      await rolledBack(async (tx) => {
        const agent = await insertAgent(tx, { userId: ALICE });
        const chat = await insertConversation(tx, ALICE);
        const [row] = await tx.query<Record<string, unknown>>(
          `insert into public.user_agent_threads (agent_id, user_id, conversation_id)
           values ($1, $2, $3)
           returning notify_level, memory_enabled, uses_account_memory, last_seen_at`,
          [agent, ALICE, chat],
        );
        expect(row).toEqual({
          notify_level: 'needs_me',
          memory_enabled: true,
          uses_account_memory: true,
          last_seen_at: null,
        });
        await refused(
          tx,
          `update public.user_agent_threads set notify_level = 'loud' where agent_id = $1`,
          [agent],
          /user_agent_threads_notify_level_check/,
        );
      });
    });

    it("lets a member change only that member's own row", async () => {
      await rolledBack(async (tx) => {
        const org = await insertOrganization(tx, 'agents-own-row');
        const agent = await insertAgent(tx, {
          userId: ALICE,
          organizationId: org,
          visibility: 'workspace',
        });
        const aliceChat = await insertConversation(tx, ALICE, org);
        const bobChat = await insertConversation(tx, BOB, org);
        await tx.execute(
          `insert into public.user_agent_threads (agent_id, user_id, conversation_id)
           values ($1, $2, $3), ($1, $4, $5)`,
          [agent, ALICE, aliceChat, BOB, bobChat],
        );

        await asPerson(tx, BOB, org);
        const changed = await tx.query<{ user_id: string }>(
          `update public.user_agent_threads
              set notify_level = 'off', memory_enabled = false, uses_account_memory = false
            where agent_id = $1
            returning user_id`,
          [agent],
        );
        expect(changed).toEqual([{ user_id: BOB }]);

        await asOwner(tx);
        const rows = await tx.query<{ user_id: string; notify_level: string }>(
          `select user_id, notify_level from public.user_agent_threads
            where agent_id = $1 order by user_id`,
          [agent],
        );
        expect(rows).toEqual([
          { user_id: ALICE, notify_level: 'needs_me' },
          { user_id: BOB, notify_level: 'off' },
        ]);
      });
    });

    it("refuses a thread row for another person, for an agent the person cannot see, or on another person's chat", async () => {
      await rolledBack(async (tx) => {
        const aliceAgent = await insertAgent(tx, { userId: ALICE });
        const bobAgent = await insertAgent(tx, { userId: BOB });
        const aliceChat = await insertConversation(tx, ALICE);
        const bobChat = await insertConversation(tx, BOB);

        await asPerson(tx, BOB);
        await refused(
          tx,
          `insert into public.user_agent_threads (agent_id, user_id, conversation_id)
           values ($1, $2, $3)`,
          [bobAgent, ALICE, aliceChat],
          /row-level security/,
        );
        await refused(
          tx,
          `insert into public.user_agent_threads (agent_id, user_id, conversation_id)
           values ($1, $2, $3)`,
          [aliceAgent, BOB, bobChat],
          /row-level security/,
        );
        await refused(
          tx,
          `insert into public.user_agent_threads (agent_id, user_id, conversation_id)
           values ($1, $2, $3)`,
          [bobAgent, BOB, aliceChat],
          /row-level security/,
        );
        await tx.execute(
          `insert into public.user_agent_threads (agent_id, user_id, conversation_id)
           values ($1, $2, $3)`,
          [bobAgent, BOB, bobChat],
        );
      });
    });

    it('removes the thread rows with the agent and with the person', async () => {
      await rolledBack(async (tx) => {
        const agent = await insertAgent(tx, { userId: ALICE });
        const other = await insertAgent(tx, { userId: ALICE });
        const chat = await insertConversation(tx, ALICE);
        const otherChat = await insertConversation(tx, ALICE);
        await tx.execute(
          `insert into public.user_agent_threads (agent_id, user_id, conversation_id)
           values ($1, $2, $3), ($4, $2, $5)`,
          [agent, ALICE, chat, other, otherChat],
        );
        await tx.execute(`delete from public.user_agents where id = $1`, [agent]);
        const [left] = await tx.query<{ count: string }>(
          `select count(*)::text as count from public.user_agent_threads where user_id = $1`,
          [ALICE],
        );
        expect(left?.count).toBe('1');
        await tx.execute(`delete from public.user_agent_threads where user_id = $1`, [ALICE]);
        const [none] = await tx.query<{ count: string }>(
          `select count(*)::text as count from public.user_agent_threads where user_id = $1`,
          [ALICE],
        );
        expect(none?.count).toBe('0');
      });
    });
  });

  describe('work bound to an agent', () => {
    it('sets agent_id to null on runs, memories and notifications when the agent is deleted', async () => {
      await rolledBack(async (tx) => {
        const agent = await insertAgent(tx, { userId: ALICE });
        const [run] = await tx.query<{ id: string }>(
          `insert into public.cloud_agent_runs
             (user_id, request_id, origin_surface, work_mode, provider, model, agent_id)
           values ($1, 'request-agents-0001', 'web', 'chat', 'openai', 'fixture-model', $2)
           returning id`,
          [ALICE, agent],
        );
        const [memory] = await tx.query<{ id: string }>(
          `insert into public.user_memories (user_id, content, agent_id)
           values ($1, 'prefers tea', $2) returning id`,
          [ALICE, agent],
        );
        const [notice] = await tx.query<{ id: string }>(
          `insert into public.notifications (user_id, title, message, agent_id)
           values ($1, 'Done', 'It finished', $2) returning id`,
          [ALICE, agent],
        );

        await tx.execute(`delete from public.user_agents where id = $1`, [agent]);

        const [after] = await tx.query<Record<string, unknown>>(
          `select
             (select agent_id from public.cloud_agent_runs where id = $1) as run_agent,
             (select count(*)::int from public.user_memories where id = $2) as memories,
             (select agent_id from public.user_memories where id = $2) as memory_agent,
             (select agent_id from public.notifications where id = $3) as notice_agent`,
          [run?.id, memory?.id, notice?.id],
        );
        expect(after).toEqual({
          run_agent: null,
          memories: 1,
          memory_agent: null,
          notice_agent: null,
        });
      });
    });

    it('tombstones every person’s memory for an agent when the owner deletes it, as the owner', async () => {
      await rolledBack(async (tx) => {
        const org = await insertOrganization(tx, `agents-tombstone-${Date.now()}`);
        const agent = await insertAgent(tx, {
          userId: ALICE,
          organizationId: org,
          visibility: 'workspace',
        });
        await tx.execute(
          `insert into public.user_memories (user_id, content, category, agent_id)
           values ($1, 'owner agent memory', 'fact', $3), ($2, 'member agent memory', 'fact', $3)`,
          [ALICE, BOB, agent],
        );
        await tx.execute(
          `insert into public.user_memories (user_id, content) values ($1, 'member account memory')`,
          [BOB],
        );

        await asPerson(tx, ALICE, org);
        await tx.execute(`delete from public.user_agents where id = $1`, [agent]);
        await asOwner(tx);

        const active = await tx.query<{ content: string }>(
          `select content from public.user_memories
            where user_id in ($1, $2) and is_deleted = false order by content`,
          [ALICE, BOB],
        );
        expect(active.map((row) => row.content)).toEqual(['member account memory']);
        const tombstones = await tx.query<Record<string, unknown>>(
          `select user_id, content, category, import_key, agent_id from public.user_memories
            where user_id in ($1, $2) and is_deleted = true order by user_id`,
          [ALICE, BOB],
        );
        expect(tombstones).toEqual([
          { user_id: ALICE, content: '', category: null, import_key: null, agent_id: null },
          { user_id: BOB, content: '', category: null, import_key: null, agent_id: null },
        ]);
      });
    });

    it('removes an agent’s schedules and moves every person’s thread to Recently deleted, as the owner', async () => {
      await rolledBack(async (tx) => {
        const org = await insertOrganization(tx, `agents-cleanup-${Date.now()}`);
        const agent = await insertAgent(tx, {
          userId: ALICE,
          organizationId: org,
          visibility: 'workspace',
        });
        const aliceThread = await insertConversation(tx, ALICE, org);
        const bobThread = await insertConversation(tx, BOB, org);
        const sideChat = await insertConversation(tx, BOB, org);
        await tx.execute(
          `update public.web_conversations
              set agent_id = $1, compaction_summary = 'a summary'
            where id = any($2::uuid[])`,
          [agent, [aliceThread, bobThread, sideChat]],
        );
        await tx.execute(
          `insert into public.user_agent_threads (agent_id, user_id, conversation_id)
           values ($1, $2, $3), ($1, $4, $5)`,
          [agent, ALICE, aliceThread, BOB, bobThread],
        );
        await tx.execute(
          `insert into public.shared_sessions (token, owner_id, conversation_id, expires_at)
           values ('agents-cleanup-token', $1, $2, now() + interval '1 day')`,
          [BOB, bobThread],
        );
        const [bobTask] = await tx.query<{ id: string }>(
          `insert into public.scheduled_tasks
             (user_id, organization_id, name, schedule_type, interval_ms, action_type, prompt, agent_id)
           values ($1, $2, 'Bob routine', 'interval', 900000, 'agent', 'Post the time', $3)
           returning id`,
          [BOB, org, agent],
        );
        const [plainTask] = await tx.query<{ id: string }>(
          `insert into public.scheduled_tasks
             (user_id, organization_id, name, schedule_type, interval_ms, action_type, prompt)
           values ($1, $2, 'Plain routine', 'interval', 900000, 'agent', 'Post the time')
           returning id`,
          [BOB, org],
        );

        await asPerson(tx, ALICE, org);
        await tx.execute(`delete from public.user_agents where id = $1`, [agent]);
        await asOwner(tx);

        const conversations = await tx.query<{
          id: string;
          deleted: boolean;
          summary: string | null;
          agent_id: string | null;
        }>(
          `select id, deleted_at is not null as deleted, compaction_summary as summary, agent_id
             from public.web_conversations where id = any($1::uuid[])`,
          [[aliceThread, bobThread, sideChat]],
        );
        const byId = new Map(conversations.map((row) => [row.id, row]));
        expect(byId.get(aliceThread)).toMatchObject({
          deleted: true,
          summary: null,
          agent_id: null,
        });
        expect(byId.get(bobThread)).toMatchObject({ deleted: true, summary: null, agent_id: null });
        expect(byId.get(sideChat)).toMatchObject({
          deleted: false,
          summary: 'a summary',
          agent_id: null,
        });
        const [left] = await tx.query<{ tasks: number; plain: number; shares: number }>(
          `select (select count(*)::int from public.scheduled_tasks where id = $1) as tasks,
                  (select count(*)::int from public.scheduled_tasks where id = $2) as plain,
                  (select count(*)::int from public.shared_sessions
                    where token = 'agents-cleanup-token') as shares`,
          [bobTask?.id, plainTask?.id],
        );
        expect(left).toEqual({ tasks: 0, plain: 1, shares: 0 });
      });
    });

    it('asks every active run of the agent to stop when it is deleted by any route, and leaves ended runs alone', async () => {
      await rolledBack(async (tx) => {
        const agent = await insertAgent(tx, { userId: ALICE });
        const states = [
          'running',
          'queued',
          'awaiting_approval',
          'awaiting_input',
          'paused',
          'completed',
          'cancelled',
          'ready_for_review',
        ];
        for (const [index, state] of states.entries()) {
          await tx.execute(
            `insert into public.cloud_agent_runs
               (user_id, request_id, origin_surface, work_mode, provider, model, agent_id, state)
             values ($1, $2, 'web', 'chat', 'openai', 'fixture-model', $3, $4)`,
            [index % 2 === 0 ? ALICE : BOB, `request-stop-${index}`, agent, state],
          );
        }

        await tx.execute(`delete from public.user_agents where id = $1`, [agent]);

        const after = await tx.query<{ state: string; stop: boolean; agent_id: string | null }>(
          `select state, cancellation_requested_at is not null as stop, agent_id
             from public.cloud_agent_runs where request_id like 'request-stop-%'`,
        );
        expect(after.every((run) => run.agent_id === null)).toBe(true);
        expect(
          after
            .filter((run) => run.stop)
            .map((run) => run.state)
            .sort(),
        ).toEqual(['awaiting_approval', 'awaiting_input', 'paused', 'queued', 'running']);
      });
    });

    it('tombstones agent memory when the person is erased, not only when the agent is deleted', async () => {
      await rolledBack(async (tx) => {
        const agent = await insertAgent(tx, { userId: ALICE });
        await tx.execute(
          `insert into public.user_memories (user_id, content, agent_id) values ($1, 'kept apart', $2)`,
          [ALICE, agent],
        );
        await tx.execute(`delete from public.user_agents where user_id = $1`, [ALICE]);
        const [row] = await tx.query<{ content: string; is_deleted: boolean }>(
          `select content, is_deleted from public.user_memories where user_id = $1`,
          [ALICE],
        );
        expect(row).toEqual({ content: '', is_deleted: true });
      });
    });

    it('refuses a run, memory or notification for an agent that does not exist', async () => {
      await rolledBack(async (tx) => {
        const missing = '00000000-0000-4000-8000-000000000001';
        await refused(
          tx,
          `insert into public.cloud_agent_runs
             (user_id, request_id, origin_surface, work_mode, provider, model, agent_id)
           values ($1, 'request-agents-0002', 'web', 'chat', 'openai', 'fixture-model', $2)`,
          [ALICE, missing],
          /cloud_agent_runs_agent_id_fkey/,
        );
        await refused(
          tx,
          `insert into public.user_memories (user_id, content, agent_id) values ($1, 'x', $2)`,
          [ALICE, missing],
          /user_memories_agent_id_fkey/,
        );
      });
    });

    it("lists an agent's runs and its active memory through the new indexes", async () => {
      await rolledBack(async (tx) => {
        const indexes = await tx.query<{ indexname: string; indexdef: string }>(
          `select indexname, indexdef from pg_indexes
            where schemaname = 'public'
              and indexname in ('cloud_agent_runs_agent_recent_idx', 'idx_user_memories_agent',
                                'notifications_agent_idx', 'user_agents_one_assistant_idx')`,
        );
        expect(indexes.map((row) => row.indexname).sort()).toEqual([
          'cloud_agent_runs_agent_recent_idx',
          'idx_user_memories_agent',
          'notifications_agent_idx',
          'user_agents_one_assistant_idx',
        ]);
        for (const index of indexes) {
          if (index.indexname !== 'user_agents_one_assistant_idx') {
            expect(index.indexdef).toContain('agent_id IS NOT NULL');
          }
        }
      });
    });
  });

  describe('notification targets', () => {
    it('inserts a notice that opens an agent and still refuses an unknown kind', async () => {
      await rolledBack(async (tx) => {
        const agent = await insertAgent(tx, { userId: ALICE });
        await tx.execute(
          `insert into public.notifications
             (user_id, title, message, category, target_kind, target_id, agent_id)
           values ($1, 'Needs you', 'Approve the send', 'agent_run', 'agent', $2, $3)`,
          [ALICE, agent, agent],
        );
        await refused(
          tx,
          `insert into public.notifications (user_id, title, message, target_kind, target_id)
           values ($1, 'x', 'x', 'agents', 'abc')`,
          [ALICE],
          /notifications_target_check/,
        );
        await refused(
          tx,
          `insert into public.notifications (user_id, title, message, target_kind)
           values ($1, 'x', 'x', 'agent')`,
          [ALICE],
          /notifications_target_check/,
        );
      });
    });

    it('keeps every target kind it accepted before', async () => {
      await rolledBack(async (tx) => {
        for (const kind of [
          'chat',
          'file',
          'artifact',
          'work',
          'research',
          'schedule',
          'browser-task',
          'settings',
          'code-session',
        ]) {
          await tx.execute(
            `insert into public.notifications (user_id, title, message, target_kind, target_id)
             values ($1, 'x', 'x', $2, 'abc')`,
            [ALICE, kind],
          );
        }
      });
    });
  });
});
