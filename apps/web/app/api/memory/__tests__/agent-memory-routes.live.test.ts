// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { NextRequest } from 'next/server';
import { afterAll, describe, expect, it, vi } from 'vitest';

const liveDatabaseUrl = process.env['AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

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

const session = vi.hoisted(() => ({ db: null as unknown, userId: '' }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => ({
    db: session.db,
    userId: session.userId,
    organizationId: null,
  })),
}));
vi.mock('@/lib/cors', () => ({
  withCorsRoute: <T>(handler: T) => handler,
  handleCorsPreflightRequest: vi.fn(() => null),
}));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));

const accountList = await import('@/app/api/memory/route');
const accountExport = await import('@/app/api/memory/export/route');
const accountSync = await import('@/app/api/memory/sync/route');
const accountItem = await import('@/app/api/memory/[id]/route');
const agentMemoryRoute = await import('@/app/api/custom-agents/[id]/memory/route');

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
  agentA: string;
  agentB: string;
  accountId: string;
  agentMemoryId: string;
  otherAgentMemoryId: string;
}

async function inWorld(run: (world: World) => Promise<void>): Promise<void> {
  const userId = `qa-agent-memory-routes-${randomUUID()}`;
  await inTransaction(async (tx) => {
    await tx.execute(`insert into public.profiles (id) values ($1)`, [userId]);
    await tx.execute(
      `insert into public.user_settings (user_id, settings) values ($1, $2::jsonb)`,
      [userId, JSON.stringify({ capabilities: { memory: true } })],
    );
    const agent = async (name: string): Promise<string> => {
      const [row] = await tx.query<{ id: string }>(
        `insert into public.user_agents (user_id, name) values ($1, $2) returning id`,
        [userId, name],
      );
      return row!.id;
    };
    const agentA = await agent('Assistant');
    const agentB = await agent('Researcher');
    const memory = async (content: string, agentId: string | null): Promise<string> => {
      const [row] = await tx.query<{ id: string }>(
        `insert into public.user_memories (user_id, content, source, agent_id)
         values ($1, $2, 'web', $3) returning id`,
        [userId, content, agentId],
      );
      return row!.id;
    };
    session.db = tx;
    session.userId = userId;
    await run({
      tx,
      userId,
      agentA,
      agentB,
      accountId: await memory('account fact', null),
      agentMemoryId: await memory('agent A fact', agentA),
      otherAgentMemoryId: await memory('agent B fact', agentB),
    });
  });
}

const context = (id: string) => ({ params: Promise.resolve({ id }) });
const request = (path: string, method = 'GET') =>
  new NextRequest(`https://agiworkforce.test${path}`, { method });

// llm-guardrail-allow: needs a loopback or local-socket AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL at a migrated Postgres; every case rolls its transaction back.
describe.skipIf(!live)('memory routes against the real memory tables', () => {
  it('lists no agent memory in the account list', async () => {
    await inWorld(async () => {
      const response = await accountList.GET(request('/api/memory'));
      const body = (await response.json()) as { memories: { content: string }[] };
      expect(body.memories.map((memory) => memory.content)).toEqual(['account fact']);
    });
  });

  it('does not pull agent memory to a device through sync', async () => {
    await inWorld(async () => {
      const response = await accountSync.GET(request('/api/memory/sync?since=0'));
      const body = (await response.json()) as { memories: { content: string }[] };
      expect(body.memories.map((memory) => memory.content)).toEqual(['account fact']);
    });
  });

  it('exports agent memory with the agent named, beside the account memory', async () => {
    await inWorld(async () => {
      const response = await accountExport.GET(request('/api/memory/export'));
      const body = (await response.json()) as {
        content: string;
        agentId: string | null;
        agentName: string | null;
      }[];
      const byContent = new Map(body.map((row) => [row.content, row]));
      expect(byContent.get('account fact')).toMatchObject({ agentId: null, agentName: null });
      expect(byContent.get('agent A fact')).toMatchObject({ agentName: 'Assistant' });
      expect(byContent.get('agent B fact')).toMatchObject({ agentName: 'Researcher' });
    });
  });

  it('deletes only account memory when the person deletes all account memory', async () => {
    await inWorld(async ({ tx, userId }) => {
      const response = await accountList.DELETE(request('/api/memory', 'DELETE'));
      expect(await response.json()).toEqual({ deleted: 1 });
      const left = await tx.query<{ content: string }>(
        `select content from public.user_memories
          where user_id = $1 and is_deleted = false order by content`,
        [userId],
      );
      expect(left.map((row) => row.content)).toEqual(['agent A fact', 'agent B fact']);
    });
  });

  it('does not serve an agent memory through the account item route', async () => {
    await inWorld(async ({ agentMemoryId }) => {
      expect(
        (await accountItem.GET(request(`/api/memory/${agentMemoryId}`), context(agentMemoryId)))
          .status,
      ).toBe(404);
    });
  });

  describe('the agent’s own Memory tab', () => {
    it('lists that agent’s memory and the person’s two switches', async () => {
      await inWorld(async ({ agentA }) => {
        const response = await agentMemoryRoute.GET(
          request(`/api/custom-agents/${agentA}/memory`),
          context(agentA),
        );
        expect(await response.json()).toMatchObject({
          memories: [{ content: 'agent A fact' }],
          hasMore: false,
          memoryEnabled: true,
          usesAccountMemory: true,
        });
      });
    });

    it('deletes one memory, and then one that is no longer there is not found', async () => {
      await inWorld(async ({ agentA, agentMemoryId }) => {
        const path = `/api/custom-agents/${agentA}/memory?id=${agentMemoryId}`;
        const first = await agentMemoryRoute.DELETE(request(path, 'DELETE'), context(agentA));
        expect(await first.json()).toEqual({ deleted: 1 });
        expect(
          (await agentMemoryRoute.DELETE(request(path, 'DELETE'), context(agentA))).status,
        ).toBe(404);
      });
    });

    it('does not delete another agent’s memory by id', async () => {
      await inWorld(async ({ agentA, otherAgentMemoryId }) => {
        expect(
          (
            await agentMemoryRoute.DELETE(
              request(`/api/custom-agents/${agentA}/memory?id=${otherAgentMemoryId}`, 'DELETE'),
              context(agentA),
            )
          ).status,
        ).toBe(404);
      });
    });

    it('deletes all of the agent’s memory and nothing else', async () => {
      await inWorld(async ({ tx, userId, agentA }) => {
        const response = await agentMemoryRoute.DELETE(
          request(`/api/custom-agents/${agentA}/memory?all=true`, 'DELETE'),
          context(agentA),
        );
        expect(await response.json()).toEqual({ deleted: 1 });
        const left = await tx.query<{ content: string }>(
          `select content from public.user_memories
            where user_id = $1 and is_deleted = false order by content`,
          [userId],
        );
        expect(left.map((row) => row.content)).toEqual(['account fact', 'agent B fact']);
      });
    });

    it('refuses a delete that names neither one memory nor all of them', async () => {
      await inWorld(async ({ agentA }) => {
        expect(
          (
            await agentMemoryRoute.DELETE(
              request(`/api/custom-agents/${agentA}/memory`, 'DELETE'),
              context(agentA),
            )
          ).status,
        ).toBe(400);
      });
    });

    it('reports the off switch the person set on their thread', async () => {
      await inWorld(async ({ tx, userId, agentA }) => {
        const [conversation] = await tx.query<{ id: string }>(
          `insert into public.web_conversations (user_id, agent_id) values ($1, $2) returning id`,
          [userId, agentA],
        );
        await tx.execute(
          `insert into public.user_agent_threads
             (agent_id, user_id, conversation_id, memory_enabled, uses_account_memory)
           values ($1, $2, $3, false, false)`,
          [agentA, userId, conversation!.id],
        );
        const response = await agentMemoryRoute.GET(
          request(`/api/custom-agents/${agentA}/memory`),
          context(agentA),
        );
        expect(await response.json()).toMatchObject({
          memoryEnabled: false,
          usesAccountMemory: false,
        });
      });
    });
  });
});
