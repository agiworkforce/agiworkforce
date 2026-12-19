// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, describe, expect, it, vi } from 'vitest';

type LoggerModule = typeof import('@/lib/logger');

const liveDatabaseUrl = process.env['AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

// A loopback host or a local unix socket; never a remote database.
function isLocalDatabase(connectionString: string): boolean {
  try {
    const address = new URL(connectionString);
    return (
      LOOPBACK_HOSTS.has(address.hostname) ||
      (address.searchParams.get('host') ?? '').startsWith('/')
    );
  } catch {
    return false;
  }
}

const live = isLocalDatabase(liveDatabaseUrl);

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));

const context = await import('../managed-memory-context-service');
const { runMemoryCommand } = await import('../memory-commands');
const {
  SAVE_MEMORY_TOOL_NAME,
  SEARCH_MEMORY_TOOL_NAME,
  FORGET_MEMORY_TOOL_NAME,
  executeMemoryTool,
} = await import('@/lib/server/tools/memory-tools');
const agentMemory = await import('../agent-memory-service');
const { resolveInteractiveTurnContext } = await import('../turn-context-service');
const { loadPastChatExcerpts } = await import('../past-chat-context-service');

// One client per case, inside a transaction that is always rolled back. The
// code under test only needs query and execute, so this stands in for the
// adapter without the TLS rule that rejects a local unix socket.
class RolledBack extends Error {}

// One pooled connection through the data layer; each case runs in a transaction
// that is always rolled back, so nothing it writes survives the case.
const liveDb: DatabaseAdapter | null = live
  ? createDatabaseClient({ provider: 'postgres', connectionString: liveDatabaseUrl, poolSize: 1 })
  : null;

afterAll(async () => {
  await liveDb?.dispose();
});

async function inTransaction(run: (tx: DatabaseAdapter) => Promise<void>): Promise<void> {
  if (!liveDb) throw new Error('The live database is not configured.');
  await liveDb
    .transaction(async (tx) => {
      await run(tx);
      throw new RolledBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RolledBack)) throw error;
    });
}

interface World {
  tx: DatabaseAdapter;
  userId: string;
  otherUserId: string;
  agentA: string;
  agentB: string;
  conversationA: string;
  conversationB: string;
  plainConversation: string;
}

async function inWorld(run: (world: World) => Promise<void>) {
  const userId = `qa-agent-memory-${randomUUID()}`;
  const otherUserId = `qa-agent-memory-other-${randomUUID()}`;
  await inTransaction(async (tx) => {
    await tx.execute(`insert into public.profiles (id) values ($1), ($2)`, [userId, otherUserId]);
    await tx.execute(
      `insert into public.user_settings (user_id, settings) values ($1, $2::jsonb), ($3, $2::jsonb)`,
      [
        userId,
        JSON.stringify({ capabilities: { memory: true, allowToolAssistedGeneration: true } }),
        otherUserId,
      ],
    );
    const agent = async (): Promise<string> => {
      const [row] = await tx.query<{ id: string }>(
        `insert into public.user_agents (user_id, name) values ($1, 'Agent') returning id`,
        [userId],
      );
      return row!.id;
    };
    const conversation = async (agentId: string | null): Promise<string> => {
      const [row] = await tx.query<{ id: string }>(
        `insert into public.web_conversations (user_id, agent_id) values ($1, $2) returning id`,
        [userId, agentId],
      );
      return row!.id;
    };
    const agentA = await agent();
    const agentB = await agent();
    const conversationA = await conversation(agentA);
    const conversationB = await conversation(agentB);
    const plainConversation = await conversation(null);
    await tx.execute(
      `insert into public.user_agent_threads (agent_id, user_id, conversation_id)
         values ($1, $2, $3), ($4, $2, $5)`,
      [agentA, userId, conversationA, agentB, conversationB],
    );
    await run({
      tx,
      userId,
      otherUserId,
      agentA,
      agentB,
      conversationA,
      conversationB,
      plainConversation,
    });
  });
}

async function insertMemory(
  tx: DatabaseAdapter,
  userId: string,
  content: string,
  agentId: string | null,
): Promise<string> {
  const [row] = await tx.query<{ id: string }>(
    `insert into public.user_memories (user_id, content, source, agent_id)
     values ($1, $2, 'web', $3) returning id`,
    [userId, content, agentId],
  );
  return row!.id;
}

async function contents(
  tx: DatabaseAdapter,
  userId: string,
  scope?: Awaited<ReturnType<typeof context.loadProjectMemoryScope>>,
): Promise<string[]> {
  const loaded = await context.loadManagedMemoryContext(tx, {
    userId,
    organizationId: null,
    ...(scope ? { scope } : {}),
  });
  return loaded.map((memory) => memory.content).sort();
}

async function agentScope(world: World, agentId: string) {
  const resolved = await context.agentMemoryScope(world.tx, {
    userId: world.userId,
    organizationId: null,
    agentId,
  });
  if (!resolved.enabled) throw new Error('expected the agent memory to be on');
  return resolved.scope;
}

async function activeRows(tx: DatabaseAdapter, userId: string) {
  return tx.query<{ content: string; agent_id: string | null }>(
    `select content, agent_id::text as agent_id
       from public.user_memories
      where user_id = $1 and is_deleted = false and superseded_by is null
      order by content, agent_id nulls first`,
    [userId],
  );
}

// llm-guardrail-allow: needs a loopback or local-socket AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL at a migrated Postgres; every case rolls its transaction back.
describe.skipIf(!live)('agent memory against the real memory tables', () => {
  describe('who may read it', () => {
    it('keeps every agent memory out of a plain chat, whatever scope the caller built', async () => {
      await inWorld(async (world) => {
        const { tx, userId, agentA, agentB } = world;
        await insertMemory(tx, userId, 'account fact', null);
        await insertMemory(tx, userId, 'agent A fact', agentA);
        await insertMemory(tx, userId, 'agent B fact', agentB);

        expect(await contents(tx, userId)).toEqual(['account fact']);
        expect(await contents(tx, userId, context.GLOBAL_MEMORY_SCOPE)).toEqual(['account fact']);
        expect(
          await contents(
            tx,
            userId,
            await context.loadProjectMemoryScope(tx, {
              userId,
              organizationId: null,
              projectId: null,
            }),
          ),
        ).toEqual(['account fact']);
      });
    });

    it('gives an agent its own memory and the account memory, and no other agent memory', async () => {
      await inWorld(async (world) => {
        const { tx, userId, agentA, agentB } = world;
        await insertMemory(tx, userId, 'account fact', null);
        await insertMemory(tx, userId, 'agent A fact', agentA);
        await insertMemory(tx, userId, 'agent B fact', agentB);

        expect(await contents(tx, userId, await agentScope(world, agentA))).toEqual([
          'account fact',
          'agent A fact',
        ]);
        expect(await contents(tx, userId, await agentScope(world, agentB))).toEqual([
          'account fact',
          'agent B fact',
        ]);
      });
    });

    it('reads only the agent memory when the person does not let the agent use account memory', async () => {
      await inWorld(async (world) => {
        const { tx, userId, agentA } = world;
        await insertMemory(tx, userId, 'account fact', null);
        await insertMemory(tx, userId, 'agent A fact', agentA);
        await tx.execute(
          `update public.user_agent_threads set uses_account_memory = false
            where agent_id = $1 and user_id = $2`,
          [agentA, userId],
        );

        expect(await contents(tx, userId, await agentScope(world, agentA))).toEqual([
          'agent A fact',
        ]);
      });
    });

    it('reads nothing, and says so, when the person switched the agent memory off', async () => {
      await inWorld(async (world) => {
        const { tx, userId, agentA, conversationA, plainConversation } = world;
        await insertMemory(tx, userId, 'agent A fact', agentA);
        await tx.execute(
          `update public.user_agent_threads set memory_enabled = false
            where agent_id = $1 and user_id = $2`,
          [agentA, userId],
        );

        expect(
          await context.agentMemoryScope(tx, { userId, organizationId: null, agentId: agentA }),
        ).toEqual({
          enabled: false,
        });
        expect(
          await context.conversationAgentMemory(tx, {
            userId,
            organizationId: null,
            conversationId: conversationA,
          }),
        ).toEqual({ agentId: agentA, enabled: false });
        expect(
          await context.conversationAgentMemory(tx, {
            userId,
            organizationId: null,
            conversationId: plainConversation,
          }),
        ).toBeNull();
      });
    });

    it('never reads another person’s rows even for the same agent id', async () => {
      await inWorld(async (world) => {
        const { tx, userId, otherUserId, agentA } = world;
        await insertMemory(tx, otherUserId, 'their agent fact', agentA);
        await insertMemory(tx, userId, 'my agent fact', agentA);

        expect(await contents(tx, userId, await agentScope(world, agentA))).toEqual([
          'my agent fact',
        ]);
      });
    });

    it('does not read an agent memory once it is deleted', async () => {
      await inWorld(async (world) => {
        const { tx, userId, agentA } = world;
        const keep = await insertMemory(tx, userId, 'keep this', agentA);
        const drop = await insertMemory(tx, userId, 'drop this', agentA);

        const removed = await agentMemory.deleteAgentMemory(tx, {
          userId,
          agentId: agentA,
          organizationId: null,
          memoryId: drop,
        });

        expect(removed).toBe(1);
        expect(await contents(tx, userId, await agentScope(world, agentA))).toEqual(['keep this']);
        const [row] = await tx.query<{ content: string; is_deleted: boolean }>(
          `select content, is_deleted from public.user_memories where id = $1`,
          [drop],
        );
        expect(row).toEqual({ content: '', is_deleted: true });
        expect(keep).not.toBe(drop);
      });
    });

    it('deletes every memory of one agent and no other', async () => {
      await inWorld(async (world) => {
        const { tx, userId, agentA, agentB } = world;
        await insertMemory(tx, userId, 'account fact', null);
        await insertMemory(tx, userId, 'a1', agentA);
        await insertMemory(tx, userId, 'a2', agentA);
        await insertMemory(tx, userId, 'b1', agentB);

        const removed = await agentMemory.deleteAllAgentMemories(tx, {
          userId,
          agentId: agentA,
          organizationId: null,
        });

        expect(removed).toBe(2);
        expect((await activeRows(tx, userId)).map((row) => row.content)).toEqual([
          'account fact',
          'b1',
        ]);
      });
    });

    it('refuses to delete a memory that belongs to another agent or to the account', async () => {
      await inWorld(async (world) => {
        const { tx, userId, agentA, agentB } = world;
        const account = await insertMemory(tx, userId, 'account fact', null);
        const other = await insertMemory(tx, userId, 'b1', agentB);
        for (const memoryId of [account, other]) {
          expect(
            await agentMemory.deleteAgentMemory(tx, {
              userId,
              agentId: agentA,
              organizationId: null,
              memoryId,
            }),
          ).toBe(0);
        }
        expect(await activeRows(tx, userId)).toHaveLength(2);
      });
    });

    it('lists only that agent’s active memories', async () => {
      await inWorld(async (world) => {
        const { tx, userId, agentA, agentB } = world;
        await insertMemory(tx, userId, 'account fact', null);
        await insertMemory(tx, userId, 'a1', agentA);
        await insertMemory(tx, userId, 'b1', agentB);

        const listed = await agentMemory.listAgentMemories(tx, {
          userId,
          agentId: agentA,
          organizationId: null,
          limit: 50,
          offset: 0,
        });

        expect(listed.memories.map((memory) => memory.content)).toEqual(['a1']);
        expect(listed.hasMore).toBe(false);
      });
    });
  });

  describe('the context a turn carries', () => {
    const ENABLED_POLICY = {
      enabled: true,
      generateFromHistory: true,
      allowToolAssistedGeneration: true,
      searchPastChats: false,
      includeSensitiveTopics: false,
    };

    async function turnMemories(world: World, conversationId: string): Promise<string[]> {
      const turn = await resolveInteractiveTurnContext(world.tx, {
        turnId: randomUUID(),
        userId: world.userId,
        organizationId: null,
        projectId: null,
        conversationId,
        temporaryChat: false,
        surface: 'web',
        memoryEnabled: undefined,
        policy: ENABLED_POLICY,
        query: '',
        projectContext: null,
        pastChatLinksShown: false,
        recordManifest: false,
      });
      return turn.memories.map((memory) => memory.content).sort();
    }

    async function seed(world: World) {
      await insertMemory(world.tx, world.userId, 'account fact', null);
      await insertMemory(world.tx, world.userId, 'agent A fact', world.agentA);
      await insertMemory(world.tx, world.userId, 'agent B fact', world.agentB);
    }

    it('gives a plain chat the account memory and no agent memory', async () => {
      await inWorld(async (world) => {
        await seed(world);
        expect(await turnMemories(world, world.plainConversation)).toEqual(['account fact']);
      });
    });

    it('gives an agent turn its own memory and the account memory, never another agent’s', async () => {
      await inWorld(async (world) => {
        await seed(world);
        expect(await turnMemories(world, world.conversationA)).toEqual([
          'account fact',
          'agent A fact',
        ]);
        expect(await turnMemories(world, world.conversationB)).toEqual([
          'account fact',
          'agent B fact',
        ]);
      });
    });

    it('gives an agent turn only its own memory when "Use my memory" is off', async () => {
      await inWorld(async (world) => {
        await seed(world);
        await world.tx.execute(
          `update public.user_agent_threads set uses_account_memory = false
            where agent_id = $1 and user_id = $2`,
          [world.agentA, world.userId],
        );
        expect(await turnMemories(world, world.conversationA)).toEqual(['agent A fact']);
        expect(await turnMemories(world, world.plainConversation)).toEqual(['account fact']);
      });
    });

    it('reads no memory of either kind in an agent turn while the agent memory is off', async () => {
      await inWorld(async (world) => {
        await seed(world);
        await world.tx.execute(
          `update public.user_agent_threads set memory_enabled = false
            where agent_id = $1 and user_id = $2`,
          [world.agentA, world.userId],
        );
        expect(await turnMemories(world, world.conversationA)).toEqual([]);
        expect(await turnMemories(world, world.conversationB)).toEqual([
          'account fact',
          'agent B fact',
        ]);
      });
    });

    it('does not use a deleted agent memory in the next turn', async () => {
      await inWorld(async (world) => {
        const forgotten = await insertMemory(world.tx, world.userId, 'metric units', world.agentA);
        expect(await turnMemories(world, world.conversationA)).toEqual(['metric units']);
        await agentMemory.deleteAgentMemory(world.tx, {
          userId: world.userId,
          agentId: world.agentA,
          organizationId: null,
          memoryId: forgotten,
        });
        expect(await turnMemories(world, world.conversationA)).toEqual([]);
      });
    });
  });

  describe('past-chat recall', () => {
    async function say(world: World, conversationId: string, content: string) {
      await world.tx.execute(
        `insert into public.web_messages (conversation_id, role, content)
         values ($1, 'user', $2)`,
        [conversationId, content],
      );
    }

    async function recalled(
      world: World,
      scope: Awaited<ReturnType<typeof context.loadProjectMemoryScope>>,
      currentConversationId: string | null,
    ): Promise<string[]> {
      const excerpts = await loadPastChatExcerpts(world.tx, {
        userId: world.userId,
        query: 'remember metric units',
        organizationId: null,
        currentConversationId,
        scope,
      });
      return excerpts.map((excerpt) => excerpt.content).sort();
    }

    async function seedTalk(world: World) {
      await say(world, world.plainConversation, 'plain chat: remember metric units');
      await say(world, world.conversationA, 'agent A thread: remember metric units');
      await say(world, world.conversationB, 'agent B thread: remember metric units');
    }

    it('keeps every agent thread out of a plain chat’s recall', async () => {
      await inWorld(async (world) => {
        await seedTalk(world);
        const other = (
          await world.tx.query<{ id: string }>(
            `insert into public.web_conversations (user_id) values ($1) returning id`,
            [world.userId],
          )
        )[0]!.id;
        expect(await recalled(world, context.GLOBAL_MEMORY_SCOPE, other)).toEqual([
          'plain chat: remember metric units',
        ]);
      });
    });

    it('lets an agent thread recall its own conversations and the plain ones, not another agent’s', async () => {
      await inWorld(async (world) => {
        await seedTalk(world);
        const sibling = (
          await world.tx.query<{ id: string }>(
            `insert into public.web_conversations (user_id, agent_id) values ($1, $2) returning id`,
            [world.userId, world.agentA],
          )
        )[0]!.id;
        await say(world, sibling, 'agent A older chat: remember metric units');
        expect(
          await recalled(world, await agentScope(world, world.agentA), world.conversationA),
        ).toEqual([
          'agent A older chat: remember metric units',
          'plain chat: remember metric units',
        ]);
      });
    });

    it('recalls no plain chat in an agent thread when "Use my memory" is off', async () => {
      await inWorld(async (world) => {
        await seedTalk(world);
        const sibling = (
          await world.tx.query<{ id: string }>(
            `insert into public.web_conversations (user_id, agent_id) values ($1, $2) returning id`,
            [world.userId, world.agentA],
          )
        )[0]!.id;
        await say(world, sibling, 'agent A older chat: remember metric units');
        await world.tx.execute(
          `update public.user_agent_threads set uses_account_memory = false
            where agent_id = $1 and user_id = $2`,
          [world.agentA, world.userId],
        );
        expect(
          await recalled(world, await agentScope(world, world.agentA), world.conversationA),
        ).toEqual(['agent A older chat: remember metric units']);
      });
    });

    it('keeps "remember I prefer metric units" said to an agent out of a plain chat’s turn', async () => {
      await inWorld(async (world) => {
        await say(world, world.conversationA, 'please remember I prefer metric units');
        const turn = await resolveInteractiveTurnContext(world.tx, {
          turnId: randomUUID(),
          userId: world.userId,
          organizationId: null,
          projectId: null,
          conversationId: world.plainConversation,
          temporaryChat: false,
          surface: 'web',
          memoryEnabled: undefined,
          policy: {
            enabled: true,
            generateFromHistory: true,
            allowToolAssistedGeneration: true,
            searchPastChats: true,
            includeSensitiveTopics: false,
          },
          query: 'should you answer measurements in metric units for me',
          projectContext: null,
          pastChatLinksShown: false,
          recordManifest: false,
        });
        expect(turn.pastChatPrompt ?? '').not.toContain('metric units');
        expect(turn.pastChatSources).toEqual([]);
      });
    });

    it('lets an agent thread’s turn recall what was said to that agent', async () => {
      await inWorld(async (world) => {
        const earlier = (
          await world.tx.query<{ id: string }>(
            `insert into public.web_conversations (user_id, agent_id) values ($1, $2) returning id`,
            [world.userId, world.agentA],
          )
        )[0]!.id;
        await say(world, earlier, 'please remember I prefer metric units');
        const turn = await resolveInteractiveTurnContext(world.tx, {
          turnId: randomUUID(),
          userId: world.userId,
          organizationId: null,
          projectId: null,
          conversationId: world.conversationA,
          temporaryChat: false,
          surface: 'web',
          memoryEnabled: undefined,
          policy: {
            enabled: true,
            generateFromHistory: true,
            allowToolAssistedGeneration: true,
            searchPastChats: true,
            includeSensitiveTopics: false,
          },
          query: 'should you answer measurements in metric units for me',
          projectContext: null,
          pastChatLinksShown: false,
          recordManifest: false,
        });
        expect(turn.pastChatPrompt ?? '').toContain('metric units');
      });
    });
  });

  describe('what a write may touch', () => {
    it('keeps the same fact in account memory and in agent memory as two rows', async () => {
      await inWorld(async (world) => {
        const { tx, userId, agentA } = world;
        const account = await context.writeConsolidatedMemory(tx, {
          userId,
          content: 'I prefer metric units',
          category: 'preference',
          source: 'web',
        });
        const agent = await context.writeConsolidatedMemory(tx, {
          userId,
          content: 'I prefer metric units',
          category: 'preference',
          source: 'web',
          memoryAgentId: agentA,
        });

        expect(account?.outcome).toBe('inserted');
        expect(agent?.outcome).toBe('inserted');
        expect(agent?.id).not.toBe(account?.id);
        expect(await activeRows(tx, userId)).toEqual([
          { content: 'I prefer metric units', agent_id: null },
          { content: 'I prefer metric units', agent_id: agentA },
        ]);
      });
    });

    it('does not let an agent memory overrule a pinned account memory on the same topic', async () => {
      await inWorld(async (world) => {
        const { tx, userId, agentA } = world;
        await context.writeConsolidatedMemory(tx, {
          userId,
          content: 'My favorite color is teal',
          category: 'preference',
          source: 'web',
          pinned: true,
        });
        const agent = await context.writeConsolidatedMemory(tx, {
          userId,
          content: 'My favorite color is blue',
          category: 'preference',
          source: 'web',
          memoryAgentId: agentA,
        });

        expect(agent?.superseded_by).toBeNull();
        expect(await activeRows(tx, userId)).toHaveLength(2);
      });
    });

    it('does not let an agent memory replace an account memory on the same topic', async () => {
      await inWorld(async (world) => {
        const { tx, userId, agentA } = world;
        await context.writeConsolidatedMemory(tx, {
          userId,
          content: 'My favorite color is teal',
          category: 'preference',
          source: 'web',
        });
        const agent = await context.writeConsolidatedMemory(tx, {
          userId,
          content: 'My favorite color is blue',
          category: 'preference',
          source: 'web',
          memoryAgentId: agentA,
        });

        expect(agent?.superseded_ids).toEqual([]);
        const layers = (await activeRows(tx, userId)).map((row) => row.agent_id);
        expect(layers).toHaveLength(2);
        expect(layers).toContain(null);
        expect(layers).toContain(agentA);
      });
    });

    it('keeps the consolidation sweep from merging or superseding across the boundary', async () => {
      await inWorld(async (world) => {
        const { tx, userId, agentA } = world;
        await insertMemory(tx, userId, 'I prefer metric units', null);
        await insertMemory(tx, userId, 'I prefer metric units', agentA);
        await insertMemory(tx, userId, 'My favorite color is teal', null);
        await insertMemory(tx, userId, 'My favorite color is blue', agentA);

        await context.consolidateMemories(tx);

        const rows = await activeRows(tx, userId);
        expect(rows).toHaveLength(4);
      });
    });

    it('still merges a repeated fact inside one agent’s memory', async () => {
      await inWorld(async (world) => {
        const { tx, userId, agentA } = world;
        const first = await context.writeConsolidatedMemory(tx, {
          userId,
          content: 'I prefer metric units',
          category: 'preference',
          source: 'web',
          memoryAgentId: agentA,
        });
        const second = await context.writeConsolidatedMemory(tx, {
          userId,
          content: 'I prefer metric units',
          category: 'preference',
          source: 'web',
          memoryAgentId: agentA,
        });

        expect(second?.outcome).toBe('merged');
        expect(second?.id).toBe(first?.id);
      });
    });

    it('gives automatic memory a different id in each layer so neither blocks the other', async () => {
      await inWorld(async (world) => {
        const { tx, userId, agentA } = world;
        const candidates = ['I prefer metric units'];
        const account = await context.persistManagedAutoMemoryFacts(tx, { userId, candidates });
        const agent = await context.persistManagedAutoMemoryFacts(tx, {
          userId,
          candidates,
          memoryAgentId: agentA,
        });

        expect(account.inserted).toBe(1);
        expect(agent.inserted).toBe(1);
        const layers = (await activeRows(tx, userId)).map((row) => row.agent_id);
        expect(layers).toHaveLength(2);
        expect(layers).toContain(null);
        expect(layers).toContain(agentA);
      });
    });
  });

  describe('explicit commands in an agent thread', () => {
    it('saves "remember" to the agent memory, which a plain chat then cannot read', async () => {
      await inWorld(async (world) => {
        const { tx, userId, agentA, conversationA } = world;
        const result = await runMemoryCommand(
          tx,
          { userId, organizationId: null, conversationId: conversationA },
          { message: 'remember I prefer metric units' },
        );

        expect(result?.kind === 'remember' && result.outcome.status).toBe('stored');
        expect(await activeRows(tx, userId)).toEqual([
          { content: 'I prefer metric units', agent_id: agentA },
        ]);
        expect(await contents(tx, userId)).toEqual([]);
      });
    });

    it('saves "for all my chats" to the account memory, without the scope words', async () => {
      await inWorld(async (world) => {
        const { tx, userId, conversationA } = world;
        await runMemoryCommand(
          tx,
          { userId, organizationId: null, conversationId: conversationA },
          { message: 'remember I prefer metric units for all my chats' },
        );

        expect(await activeRows(tx, userId)).toEqual([
          { content: 'I prefer metric units', agent_id: null },
        ]);
      });
    });

    it('forgets only agent memory in an agent thread', async () => {
      await inWorld(async (world) => {
        const { tx, userId, agentA, conversationA } = world;
        await insertMemory(tx, userId, 'I prefer metric units', null);
        await insertMemory(tx, userId, 'I prefer metric paper sizes', agentA);

        const result = await runMemoryCommand(
          tx,
          { userId, organizationId: null, conversationId: conversationA },
          { message: 'forget metric', confirmed: true },
        );

        expect(result?.kind === 'forget' && result.outcome.status).toBe('forgotten');
        expect(await activeRows(tx, userId)).toEqual([
          { content: 'I prefer metric units', agent_id: null },
        ]);
      });
    });

    it('forgets only account memory in a plain chat', async () => {
      await inWorld(async (world) => {
        const { tx, userId, agentA, plainConversation } = world;
        await insertMemory(tx, userId, 'I prefer metric units', null);
        await insertMemory(tx, userId, 'I prefer metric paper sizes', agentA);

        await runMemoryCommand(
          tx,
          { userId, organizationId: null, conversationId: plainConversation },
          { message: 'forget metric', confirmed: true },
        );

        expect(await activeRows(tx, userId)).toEqual([
          { content: 'I prefer metric paper sizes', agent_id: agentA },
        ]);
      });
    });

    it('writes and forgets nothing while the agent memory is off', async () => {
      await inWorld(async (world) => {
        const { tx, userId, agentA, conversationA } = world;
        await insertMemory(tx, userId, 'I prefer metric paper sizes', agentA);
        await tx.execute(
          `update public.user_agent_threads set memory_enabled = false
            where agent_id = $1 and user_id = $2`,
          [agentA, userId],
        );

        const remembered = await runMemoryCommand(
          tx,
          { userId, organizationId: null, conversationId: conversationA },
          { message: 'remember I prefer metric units' },
        );
        const everywhere = await runMemoryCommand(
          tx,
          { userId, organizationId: null, conversationId: conversationA },
          { message: 'remember I prefer metric units for all my chats' },
        );
        const forgotten = await runMemoryCommand(
          tx,
          { userId, organizationId: null, conversationId: conversationA },
          { message: 'forget metric', confirmed: true },
        );

        expect(remembered?.kind === 'remember' && remembered.outcome.status).toBe('refused');
        expect(everywhere?.kind === 'remember' && everywhere.outcome.status).toBe('refused');
        expect(forgotten?.kind === 'forget' && forgotten.outcome.status).toBe('nothing_to_forget');
        expect(await activeRows(tx, userId)).toEqual([
          { content: 'I prefer metric paper sizes', agent_id: agentA },
        ]);
      });
    });
  });

  describe('the memory tools in an agent thread', () => {
    const toolContext = (world: World, conversationId: string) => ({
      db: world.tx,
      userId: world.userId,
      organizationId: null,
      source: 'web',
      temporaryChat: false,
      conversationId,
    });

    it('saves to the agent memory and searches agent plus account memory', async () => {
      await inWorld(async (world) => {
        const { tx, userId, agentA, agentB, conversationA } = world;
        await insertMemory(tx, userId, 'account note about units', null);
        await insertMemory(tx, userId, 'agent B note about units', agentB);

        const saved = await executeMemoryTool(
          SAVE_MEMORY_TOOL_NAME,
          { fact: 'The user prefers metric units.' },
          toolContext(world, conversationA),
        );
        const found = await executeMemoryTool(
          SEARCH_MEMORY_TOOL_NAME,
          { query: 'units' },
          toolContext(world, conversationA),
        );

        expect(JSON.parse(saved.content)).toMatchObject({ saved: true });
        expect(
          (await activeRows(tx, userId)).filter((row) => row.agent_id === agentA),
        ).toHaveLength(1);
        const memories = (JSON.parse(found.content) as { memories: string[] }).memories;
        expect(memories).toContain('account note about units');
        expect(memories).toContain('The user prefers metric units.');
        expect(memories).not.toContain('agent B note about units');
      });
    });

    it('searches no account memory when the person keeps it away from the agent', async () => {
      await inWorld(async (world) => {
        const { tx, userId, agentA, conversationA } = world;
        await insertMemory(tx, userId, 'account note about units', null);
        await insertMemory(tx, userId, 'agent note about units', agentA);
        await tx.execute(
          `update public.user_agent_threads set uses_account_memory = false
            where agent_id = $1 and user_id = $2`,
          [agentA, userId],
        );

        const found = await executeMemoryTool(
          SEARCH_MEMORY_TOOL_NAME,
          { query: 'units' },
          toolContext(world, conversationA),
        );

        expect((JSON.parse(found.content) as { memories: string[] }).memories).toEqual([
          'agent note about units',
        ]);
      });
    });

    it('reads, saves and forgets nothing while the agent memory is off', async () => {
      await inWorld(async (world) => {
        const { tx, userId, agentA, conversationA } = world;
        await insertMemory(tx, userId, 'account note about units', null);
        await insertMemory(tx, userId, 'agent note about units', agentA);
        await tx.execute(
          `update public.user_agent_threads set memory_enabled = false
            where agent_id = $1 and user_id = $2`,
          [agentA, userId],
        );

        const found = await executeMemoryTool(
          SEARCH_MEMORY_TOOL_NAME,
          { query: 'units' },
          toolContext(world, conversationA),
        );
        const saved = await executeMemoryTool(
          SAVE_MEMORY_TOOL_NAME,
          { fact: 'The user likes tea.' },
          toolContext(world, conversationA),
        );
        const forgotten = await executeMemoryTool(
          FORGET_MEMORY_TOOL_NAME,
          { subject: 'units' },
          toolContext(world, conversationA),
        );

        expect((JSON.parse(found.content) as { memories: string[] }).memories).toEqual([]);
        expect(JSON.parse(saved.content)).toMatchObject({ saved: false });
        expect(JSON.parse(forgotten.content)).toEqual({ forgotten: [] });
        expect(await activeRows(tx, userId)).toHaveLength(2);
      });
    });

    it('saves to the account memory in a plain chat, as before', async () => {
      await inWorld(async (world) => {
        const { tx, userId, plainConversation } = world;
        await executeMemoryTool(
          SAVE_MEMORY_TOOL_NAME,
          { fact: 'The user prefers metric units.' },
          toolContext(world, plainConversation),
        );

        expect(await activeRows(tx, userId)).toEqual([
          { content: 'The user prefers metric units.', agent_id: null },
        ]);
      });
    });
  });
});
