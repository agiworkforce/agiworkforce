// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { PERSONAL_ASSISTANT_TEMPLATE_ID } from '@agiworkforce/cloud-contracts';

vi.mock('server-only', () => ({}));

/**
 * The assistant, the thread and an agent's deletion against PostgreSQL, run
 * through the same claimed-scope handle the routes use, so every statement
 * executes as app_rls with the person's row-level security in force. The
 * fixture database holds the full chain through 0454. Cases commit, so each
 * uses its own people and the whole set is removed afterwards.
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

const run = connectionString ? describe : describe.skip;
const SUFFIX = randomUUID().slice(0, 8);
const ALICE = `agent_live_alice_${SUFFIX}`;
const BOB = `agent_live_bob_${SUFFIX}`;
const CAROL = `agent_live_carol_${SUFFIX}`;

let service: DatabaseAdapter;
let organizationId: string;

type ServiceModule = typeof import('@/lib/services/custom-agent-service');
type ScopeModule = typeof import('@/lib/server/claimed-user-scope-db');
let agents: ServiceModule;
let scopeAs: (userId: string, org?: string | null) => DatabaseAdapter;

beforeAll(async () => {
  if (!connectionString) return;
  service = createDatabaseClient({
    provider: 'postgres',
    connectionString,
    poolSize: 2,
  });
  const scope = (await import('@/lib/server/claimed-user-scope-db')) as ScopeModule;
  agents = await import('@/lib/services/custom-agent-service');
  scopeAs = (userId, org = null) =>
    scope.createClaimedUserScopedDb(service, { userId, organizationId: org });
  await service.execute(
    `insert into public.profiles (id) values ($1), ($2), ($3) on conflict do nothing`,
    [ALICE, BOB, CAROL],
  );
  const [org] = await service.query<{ id: string }>(
    `insert into public.organizations (name, slug, created_by, owner_user_id, licensed_seats)
     values ($1, $1, $2, $2, 5) returning id`,
    [`agents-live-${SUFFIX}`, ALICE],
  );
  organizationId = org?.id as string;
  await service.execute(
    `insert into public.organization_members (organization_id, user_id, role)
     values ($1, $2, 'owner'), ($1, $3, 'member')`,
    [organizationId, ALICE, BOB],
  );
});

afterAll(async () => {
  if (!service) return;
  await service.execute(`delete from public.organizations where id = $1`, [organizationId]);
  await service.execute(`delete from public.profiles where id = any($1::text[])`, [
    [ALICE, BOB, CAROL],
  ]);
  await service.dispose();
});

async function publishedWorkspaceAgent(owner: string): Promise<string> {
  const db = scopeAs(owner, organizationId);
  const row = await agents.createAgent(db, owner, organizationId, { name: 'Shared helper' });
  await agents.publishAgent(db, owner, row.id, null);
  await agents.shareAgent(db, owner, row.id, { visibility: 'workspace', userIds: [] });
  return row.id;
}

run('the personal assistant', () => {
  it('is created once per person and workspace, private, from the catalog entry', async () => {
    const db = scopeAs(CAROL);
    const first = await agents.createAssistant(db, CAROL, null);
    const second = await agents.createAssistant(db, CAROL, null);
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.agent.id).toBe(first.agent.id);
    expect(first.agent).toMatchObject({
      kind: 'assistant',
      template_id: PERSONAL_ASSISTANT_TEMPLATE_ID,
      visibility: 'private',
      organization_id: null,
      status: 'active',
    });
    const [count] = await service.query<{ total: string }>(
      `select count(*) as total from public.user_agents where user_id = $1 and kind = 'assistant'`,
      [CAROL],
    );
    expect(Number(count?.total)).toBe(1);
  });

  it('answers concurrent first calls with one agent', async () => {
    const results = await Promise.all(
      [1, 2, 3, 4].map(() => agents.createAssistant(scopeAs(ALICE), ALICE, null)),
    );
    expect(new Set(results.map((result) => result.agent.id)).size).toBe(1);
    expect(results.filter((result) => result.created)).toHaveLength(1);
  });

  it('keeps one assistant per workspace and refuses a second in the same one', async () => {
    const personal = await agents.createAssistant(scopeAs(ALICE), ALICE, null);
    const inWorkspace = await agents.createAssistant(
      scopeAs(ALICE, organizationId),
      ALICE,
      organizationId,
    );
    expect(inWorkspace.agent.id).not.toBe(personal.agent.id);
    await expect(
      agents.createAgent(
        scopeAs(ALICE),
        ALICE,
        null,
        { name: 'Another' },
        { kind: 'assistant', templateId: PERSONAL_ASSISTANT_TEMPLATE_ID, environment: 'cloud' },
      ),
    ).rejects.toMatchObject({ code: '23505' });
  });

  it('makes a new assistant once the old one is retired, and will not bring the old one back beside it', async () => {
    const db = scopeAs(BOB);
    const old = await agents.createAssistant(db, BOB, null);
    await agents.setAgentStatus(db, BOB, old.agent.id, 'retired');
    const fresh = await agents.createAssistant(db, BOB, null);
    expect(fresh).toMatchObject({ created: true });
    expect(fresh.agent.id).not.toBe(old.agent.id);
    await expect(agents.setAgentStatus(db, BOB, old.agent.id, 'active')).rejects.toThrow(
      'You already have an assistant.',
    );
  });
});

run('an agent’s thread', () => {
  it('returns the same conversation on repeat calls, as an agent conversation of the person', async () => {
    const db = scopeAs(ALICE);
    const { agent } = await agents.createAssistant(db, ALICE, null);
    const first = await agents.getOrCreateAgentThread(db, agent.id, ALICE);
    const second = await agents.getOrCreateAgentThread(db, agent.id, ALICE);
    expect(second).toEqual(first);
    expect(await agents.readAgentThread(db, agent.id, ALICE)).toEqual(first);
    const [conversation] = await service.query<{
      user_id: string;
      agent_id: string;
      organization_id: string | null;
    }>(`select user_id, agent_id, organization_id from public.web_conversations where id = $1`, [
      first.conversationId,
    ]);
    expect(conversation).toMatchObject({ user_id: ALICE, agent_id: agent.id });
  });

  it('opens one conversation when the first calls come together', async () => {
    const db = scopeAs(CAROL);
    const { agent } = await agents.createAssistant(db, CAROL, null);
    const threads = await Promise.all(
      [1, 2, 3].map(() => agents.getOrCreateAgentThread(scopeAs(CAROL), agent.id, CAROL)),
    );
    expect(new Set(threads.map((thread) => thread.conversationId)).size).toBe(1);
    const [count] = await service.query<{ total: string }>(
      `select count(*) as total from public.web_conversations where agent_id = $1 and user_id = $2`,
      [agent.id, CAROL],
    );
    expect(Number(count?.total)).toBe(1);
  });

  it('gives another member of a shared agent a different thread and changes only their own settings', async () => {
    const agentId = await publishedWorkspaceAgent(ALICE);
    const alice = await agents.getOrCreateAgentThread(
      scopeAs(ALICE, organizationId),
      agentId,
      ALICE,
    );
    const bob = await agents.getOrCreateAgentThread(scopeAs(BOB, organizationId), agentId, BOB);
    expect(bob.conversationId).not.toBe(alice.conversationId);

    const changed = await agents.updateAgentThreadSettings(
      scopeAs(BOB, organizationId),
      agentId,
      BOB,
      { notifyLevel: 'off', memoryEnabled: false, usesAccountMemory: false },
    );
    expect(changed.settings).toEqual({
      notifyLevel: 'off',
      memoryEnabled: false,
      usesAccountMemory: false,
    });
    expect(
      (await agents.readAgentThread(scopeAs(ALICE, organizationId), agentId, ALICE))?.settings,
    ).toEqual({ notifyLevel: 'needs_me', memoryEnabled: true, usesAccountMemory: true });
    expect(
      await agents.readAgentThreadSettings(scopeAs(BOB, organizationId), agentId, BOB),
    ).toEqual(changed.settings);
  });

  it('refuses a thread to a person who cannot read the agent', async () => {
    const { agent } = await agents.createAssistant(scopeAs(ALICE), ALICE, null);
    await expect(agents.getOrCreateAgentThread(scopeAs(BOB), agent.id, BOB)).rejects.toThrow(
      'Agent not found',
    );
    await expect(
      agents.getOrCreateAgentThread(scopeAs(BOB, organizationId), agent.id, BOB),
    ).rejects.toThrow('Agent not found');
  });

  it('opens a new conversation when the person deleted the old one, keeping their settings', async () => {
    const db = scopeAs(BOB);
    const { agent } = await agents.createAssistant(db, BOB, null);
    const first = await agents.getOrCreateAgentThread(db, agent.id, BOB);
    await agents.updateAgentThreadSettings(db, agent.id, BOB, { notifyLevel: 'all' });
    await service.execute(`update public.web_conversations set deleted_at = now() where id = $1`, [
      first.conversationId,
    ]);
    const next = await agents.getOrCreateAgentThread(db, agent.id, BOB);
    expect(next.conversationId).not.toBe(first.conversationId);
    expect(next.settings.notifyLevel).toBe('all');
    expect(await agents.getOrCreateAgentThread(db, agent.id, BOB)).toEqual(next);
  });

  it('lists the person’s threads for a set of agents in one query', async () => {
    const db = scopeAs(ALICE);
    const { agent } = await agents.createAssistant(db, ALICE, null);
    const thread = await agents.getOrCreateAgentThread(db, agent.id, ALICE);
    const map = await agents.listAgentThreadConversationIds(db, ALICE, [agent.id, randomUUID()]);
    expect([...map.entries()]).toEqual([[agent.id, thread.conversationId]]);
  });
});

run('switching the model of an agent (R30)', () => {
  it('keeps the thread, the memory rows and the runs from Auto to a named model and back', async () => {
    const db = scopeAs(ALICE);
    const { agent } = await agents.createAssistant(db, ALICE, null);
    const thread = await agents.getOrCreateAgentThread(db, agent.id, ALICE);
    await service.execute(
      `insert into public.user_memories (user_id, content, agent_id) values ($1, 'likes tea', $2)`,
      [ALICE, agent.id],
    );
    await service.execute(
      `insert into public.cloud_agent_runs
         (user_id, request_id, origin_surface, work_mode, provider, model, agent_id)
       values ($1, $2, 'web', 'chat', 'openai', 'fixture-model', $3)`,
      [ALICE, `request-r30-${SUFFIX}`, agent.id],
    );
    const snapshot = async () => {
      const [row] = await service.query<{ threads: string; memories: string; runs: string }>(
        `select
           (select count(*) from public.user_agent_threads where agent_id = $1) as threads,
           (select count(*) from public.user_memories
             where agent_id = $1 and is_deleted = false and content = 'likes tea') as memories,
           (select count(*) from public.cloud_agent_runs where agent_id = $1) as runs`,
        [agent.id],
      );
      return row;
    };
    const before = await snapshot();
    expect(before).toEqual({ threads: '1', memories: '1', runs: '1' });

    const { getSelectableModels } = await import('@agiworkforce/types');
    const named = getSelectableModels()[0]?.id as string;
    await agents.updateAgentDraft(db, ALICE, agent.id, { model: named });
    expect(await snapshot()).toEqual(before);
    await agents.updateAgentDraft(db, ALICE, agent.id, { model: 'auto' });
    expect(await snapshot()).toEqual(before);
    expect(await agents.getOrCreateAgentThread(db, agent.id, ALICE)).toEqual(thread);
  });
});

run('deleting an agent', () => {
  it('tombstones every person’s memory for the agent, so none reaches account memory', async () => {
    const agentId = await publishedWorkspaceAgent(ALICE);
    const owner = scopeAs(ALICE, organizationId);
    await agents.getOrCreateAgentThread(owner, agentId, ALICE);
    await agents.getOrCreateAgentThread(scopeAs(BOB, organizationId), agentId, BOB);
    await service.execute(
      `insert into public.user_memories (user_id, content, agent_id)
       values ($1, 'owner secret plan', $3), ($2, 'member private note', $3)`,
      [ALICE, BOB, agentId],
    );
    await service.execute(
      `insert into public.user_memories (user_id, content) values ($1, 'account fact')`,
      [BOB],
    );

    await agents.deleteAgent(owner, ALICE, agentId, service);

    const leaked = await service.query<{ content: string }>(
      `select content from public.user_memories
        where user_id = any($1::text[]) and is_deleted = false
          and content in ('owner secret plan', 'member private note')`,
      [[ALICE, BOB]],
    );
    expect(leaked).toEqual([]);
    const tombstones = await service.query<{ user_id: string; agent_id: string | null }>(
      `select user_id, agent_id from public.user_memories
        where user_id = any($1::text[]) and is_deleted = true and content = ''
          and category is null and import_key is null
        order by user_id`,
      [[ALICE, BOB]],
    );
    expect(tombstones.map((row) => row.user_id)).toEqual([ALICE, BOB]);
    expect(tombstones.every((row) => row.agent_id === null)).toBe(true);
    const [account] = await service.query<{ content: string }>(
      `select content from public.user_memories where user_id = $1 and content = 'account fact'`,
      [BOB],
    );
    expect(account?.content).toBe('account fact');
    const [gone] = await service.query<{ total: string }>(
      `select count(*) as total from public.user_agents where id = $1`,
      [agentId],
    );
    expect(Number(gone?.total)).toBe(0);
    const [threads] = await service.query<{ total: string }>(
      `select count(*) as total from public.user_agent_threads where agent_id = $1`,
      [agentId],
    );
    expect(Number(threads?.total)).toBe(0);
  });

  it('removes the agent’s schedules and moves every person’s thread to Recently deleted, keeping side chats', async () => {
    const agentId = await publishedWorkspaceAgent(ALICE);
    const owner = scopeAs(ALICE, organizationId);
    const member = scopeAs(BOB, organizationId);
    const aliceThread = await agents.getOrCreateAgentThread(owner, agentId, ALICE);
    const bobThread = await agents.getOrCreateAgentThread(member, agentId, BOB);
    const row = await agents.requireReadableAgent(member, agentId);
    const sideChat = await agents.createAgentConversation(member, BOB, organizationId, row);
    const [task] = await service.query<{ id: string }>(
      `insert into public.scheduled_tasks
         (user_id, organization_id, name, schedule_type, interval_ms, action_type, prompt, agent_id,
          next_execution_at)
       values ($1, $2, 'Member routine', 'interval', 900000, 'agent', 'Post the time', $3, now())
       returning id`,
      [BOB, organizationId, agentId],
    );

    await agents.deleteAgent(owner, ALICE, agentId, service);

    const chats = await service.query<{ id: string; deleted: boolean; agent_id: string | null }>(
      `select id, deleted_at is not null as deleted, agent_id
         from public.web_conversations where id = any($1::uuid[])`,
      [[aliceThread.conversationId, bobThread.conversationId, sideChat]],
    );
    const byId = new Map(chats.map((chat) => [chat.id, chat]));
    expect(byId.get(aliceThread.conversationId)).toMatchObject({ deleted: true, agent_id: null });
    expect(byId.get(bobThread.conversationId)).toMatchObject({ deleted: true, agent_id: null });
    expect(byId.get(sideChat)).toMatchObject({ deleted: false, agent_id: null });
    const [due] = await service.query<{ total: string }>(
      `select count(*) as total from public.scheduled_tasks where id = $1`,
      [task?.id],
    );
    expect(Number(due?.total)).toBe(0);
  });

  it('stops every person’s active run of the agent before it goes, and no step of one runs after', async () => {
    const agentId = await publishedWorkspaceAgent(ALICE);
    const owner = scopeAs(ALICE, organizationId);
    const runs = await import('@/lib/services/cloud-agent-run-service');
    const insertRun = async (userId: string, key: string, state: string) => {
      const [row] = await service.query<{ id: string }>(
        `insert into public.cloud_agent_runs
           (user_id, organization_id, request_id, origin_surface, work_mode, provider, model,
            agent_id, state)
         values ($1, $2, $3, 'web', 'chat', 'openai', 'fixture-model', $4, $5)
         returning id`,
        [userId, organizationId, `${key}-${SUFFIX}`, agentId, state],
      );
      return row?.id as string;
    };
    const working = await insertRun(BOB, 'stop-working', 'running');
    const parked = await insertRun(BOB, 'stop-parked', 'awaiting_approval');
    const ownersOwn = await insertRun(ALICE, 'stop-owner', 'queued');
    const finished = await insertRun(BOB, 'stop-finished', 'completed');
    const [task] = await service.query<{ id: string }>(
      `insert into public.scheduled_tasks
         (user_id, organization_id, name, schedule_type, interval_ms, action_type, prompt, agent_id)
       values ($1, $2, 'Routine', 'interval', 900000, 'agent', 'Post the time', $3)
       returning id`,
      [BOB, organizationId, agentId],
    );
    await service.execute(
      `insert into public.scheduled_task_runs (task_id, status, idempotency_key)
       values ($1, 'awaiting_approval', $2)`,
      [task?.id, `schedule-run-${SUFFIX}`],
    );

    await agents.deleteAgent(owner, ALICE, agentId, service);

    const stateOf = async (runId: string) => {
      const [row] = await service.query<{
        state: string;
        stop: boolean;
        agent_id: string | null;
      }>(
        `select state, cancellation_requested_at is not null as stop, agent_id
           from public.cloud_agent_runs where id = $1`,
        [runId],
      );
      return row;
    };
    expect(await stateOf(parked)).toEqual({ state: 'cancelled', stop: true, agent_id: null });
    expect(await stateOf(working)).toMatchObject({ stop: true, agent_id: null });
    expect(await stateOf(ownersOwn)).toMatchObject({ stop: true, agent_id: null });
    expect(await stateOf(finished)).toEqual({ state: 'completed', stop: false, agent_id: null });
    // The check every durable step makes before it starts the next one.
    for (const [userId, runId] of [
      [BOB, working],
      [ALICE, ownersOwn],
    ] as const) {
      await expect(
        runs.cloudAgentWorkflowStopRequested(service, {
          userId,
          organizationId,
          runId,
          workflowRunId: null,
        }),
      ).resolves.toBe('cancelled');
    }
  });

  it('keeps the agent when one of its runs cannot be stopped', async () => {
    const agentId = await publishedWorkspaceAgent(ALICE);
    const failing = {
      query: async () => {
        throw new Error('database unavailable');
      },
      execute: async () => 0,
    } as unknown as DatabaseAdapter;
    await expect(
      agents.deleteAgent(scopeAs(ALICE, organizationId), ALICE, agentId, failing),
    ).rejects.toThrow('database unavailable');
    const [kept] = await service.query<{ total: string }>(
      `select count(*) as total from public.user_agents where id = $1`,
      [agentId],
    );
    expect(Number(kept?.total)).toBe(1);
  });

  it('leaves everything when a member, not the owner, tries it', async () => {
    const agentId = await publishedWorkspaceAgent(ALICE);
    await service.execute(
      `insert into public.user_memories (user_id, content, agent_id) values ($1, 'kept note', $2)`,
      [BOB, agentId],
    );
    await expect(
      agents.deleteAgent(scopeAs(BOB, organizationId), BOB, agentId, service),
    ).rejects.toThrow('Only the agent’s owner can change it.');
    const [still] = await service.query<{ content: string; agent_id: string }>(
      `select content, agent_id from public.user_memories where user_id = $1 and content = 'kept note'`,
      [BOB],
    );
    expect(still).toEqual({ content: 'kept note', agent_id: agentId });
  });
});
