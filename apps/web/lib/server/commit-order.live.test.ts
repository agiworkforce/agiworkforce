// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

const live = isLoopbackDatabase(liveDatabaseUrl);

type RlsDbModule = typeof import('@/lib/server/rls-db');
type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');
type CorsModule = typeof import('@/lib/cors');
type GateModule = typeof import('@/lib/managed-compute-gate');

const scope = vi.hoisted(() => ({ db: null as DatabaseAdapter | null, userId: '' }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    db: scope.db,
    userId: scope.userId,
    organizationId: null,
  })),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/cors', async (importOriginal) => ({
  ...(await importOriginal<CorsModule>()),
  withCorsRoute: <T>(handler: T) => handler,
}));
vi.mock('@/lib/managed-compute-gate', async (importOriginal) => ({
  ...(await importOriginal<GateModule>()),
  buildChatSyncGateResponse: vi.fn(async () => null),
}));

const { GET: pullChat } = await import('@/app/api/chat/sync/route');
const { GET: pullMemory } = await import('@/app/api/memory/sync/route');
const { GET: pullProjects } = await import('@/app/api/projects/sync/route');
const { createClaimedUserScopedDb } = await import('@/lib/server/claimed-user-scope-db');

const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;

afterAll(async () => {
  await database?.dispose();
});

interface Pull {
  cursor: string;
  hasMore: boolean;
  [rows: string]: unknown;
}

type Route = (request: NextRequest) => Promise<Response>;

async function pull(route: Route, path: string, since: string): Promise<Pull> {
  const response = await route(new NextRequest(`https://agiworkforce.com${path}?since=${since}`));
  expect(response.status).toBe(200);
  return (await response.json()) as Pull;
}

const ids = (page: Pull, table: string) => (page[table] as Array<{ id: string }>).map((r) => r.id);

/** A transaction that has written and waits to commit until it is told to. */
async function openWrite(write: (tx: DatabaseAdapter) => Promise<unknown>) {
  let commit!: () => void;
  let wrote!: () => void;
  const held = new Promise<void>((resolve) => (commit = resolve));
  const written = new Promise<void>((resolve) => (wrote = resolve));
  const done = database!.transaction(async (tx) => {
    await write(tx);
    wrote();
    await held;
  });
  await Promise.race([written, done]);
  return async () => {
    commit();
    await done;
  };
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; it removes what it made.
describe.skipIf(!live)('a cursor against writes that commit late (migration 0512)', () => {
  const account = `qa-commit-order-${randomUUID()}`;
  const chatA = randomUUID();
  const chatB = randomUUID();

  const addMessage = (db: DatabaseAdapter, chat: string, id: string) =>
    db.execute(
      `insert into public.web_messages (id, conversation_id, role, content)
       values ($1, $2, 'user', 'hello')`,
      [id, chat],
    );

  beforeAll(async () => {
    await database!.execute('insert into public.profiles (id, email) values ($1, $2)', [
      account,
      `${account}@example.test`,
    ]);
    for (const chat of [chatA, chatB]) {
      await database!.execute(
        `insert into public.web_conversations (id, user_id, title) values ($1, $2, 'Chat')`,
        [chat, account],
      );
    }
    scope.userId = account;
    scope.db = createClaimedUserScopedDb(database!, { userId: account, organizationId: null });
  });

  afterAll(async () => {
    await database!.execute('delete from public.web_conversations where user_id = $1', [account]);
    await database!.execute('delete from public.user_memories where user_id = $1', [account]);
    await database!.execute('delete from public.user_projects where user_id = $1', [account]);
    await database!.execute('delete from public.profiles where id = $1', [account]);
  });

  it('delivers a message that took its version first and committed last', async () => {
    const start = await pull(pullChat, '/api/chat/sync', '0');
    const slow = randomUUID();
    const fast = randomUUID();
    const commit = await openWrite((tx) => addMessage(tx, chatA, slow));
    await addMessage(database!, chatB, fast);

    const during = await pull(pullChat, '/api/chat/sync', start.cursor);
    expect(ids(during, 'messages')).toEqual([fast]);
    await commit();

    const after = await pull(pullChat, '/api/chat/sync', during.cursor);
    expect(ids(after, 'messages')).toContain(slow);
  });

  it('delivers a message that commits between the statements of one pull', async () => {
    const start = await pull(pullChat, '/api/chat/sync', '0');
    const between = randomUUID();
    const scoped = scope.db!;
    let messagesRead!: () => void;
    const afterMessages = new Promise<void>((resolve) => (messagesRead = resolve));
    scope.db = {
      ...scoped,
      query: async <T>(sql: string, params?: unknown[]) => {
        if (sql.includes('from web_conversations\n')) await afterMessages;
        const rows = await scoped.query<T>(sql, params);
        if (sql.includes('from web_messages m')) {
          await addMessage(database!, chatA, between);
          messagesRead();
        }
        return rows;
      },
    };

    const torn = await pull(pullChat, '/api/chat/sync', start.cursor);
    scope.db = scoped;
    expect(ids(torn, 'messages')).not.toContain(between);
    expect(ids(torn, 'conversations')).toContain(chatA);

    const next = await pull(pullChat, '/api/chat/sync', torn.cursor);
    expect(ids(next, 'messages')).toContain(between);
  });

  it('delivers a memory and a project that commit late', async () => {
    const memory = randomUUID();
    const project = randomUUID();
    const add = {
      memories: (db: DatabaseAdapter, id: string) =>
        db.execute(
          `insert into public.user_memories (id, user_id, content, category)
           values ($1::uuid, $2, 'Likes tea ' || $1::text, 'fact')`,
          [id, account],
        ),
      projects: (db: DatabaseAdapter, id: string) =>
        db.execute(
          `insert into public.user_projects (id, user_id, name) values ($1, $2, 'Project')`,
          [id, account],
        ),
    };
    for (const [table, route, path, slow] of [
      ['memories', pullMemory as Route, '/api/memory/sync', memory],
      ['projects', pullProjects as Route, '/api/projects/sync', project],
    ] as const) {
      const start = await pull(route, path, '0');
      const commit = await openWrite((tx) => add[table](tx, slow));
      await add[table](database!, randomUUID());
      const during = await pull(route, path, start.cursor);
      await commit();
      const after = await pull(route, path, during.cursor);
      expect(ids(after, table)).toContain(slow);
    }
  });

  it('moves the cursor to the newest row once nothing is open, and asks for no more', async () => {
    const latest = await pull(pullChat, '/api/chat/sync', '0');
    const again = await pull(pullChat, '/api/chat/sync', latest.cursor);
    expect(ids(again, 'messages')).toEqual([]);
    expect(ids(again, 'conversations')).toEqual([]);
    expect(again).toMatchObject({ cursor: latest.cursor, hasMore: false });
  });

  it('is not held back by another account whose write stays open', async () => {
    const start = await pull(pullChat, '/api/chat/sync', '0');
    // A neighbour in another lock bucket: 1,024 of them are shared by all accounts.
    const [{ neighbour } = { neighbour: '' }] = await database!.query<{ neighbour: string }>(
      `select 'qa-neighbour-' || n as neighbour from generate_series(1, 50) n
        where public.commit_order_bucket('qa-neighbour-' || n) <> public.commit_order_bucket($1)
        limit 1`,
      [account],
    );
    const commit = await openWrite((tx) =>
      tx.execute(`insert into public.web_conversations (user_id, title) values ($1, 'Other')`, [
        neighbour,
      ]),
    );
    const mine = randomUUID();
    await addMessage(database!, chatA, mine);
    const during = await pull(pullChat, '/api/chat/sync', start.cursor);
    expect(ids(during, 'messages')).toEqual([mine]);
    expect(BigInt(during.cursor)).toBeGreaterThan(BigInt(start.cursor));
    await commit();
    await database!.execute('delete from public.web_conversations where user_id = $1', [neighbour]);
  });

  it('leaves no lock behind on the connection that asked', async () => {
    await database!.transaction(async (tx) => {
      await tx.query('select public.commit_order_ceiling($1, $2)', ['cloud_sync', account]);
      const locks = await tx.query(
        `select 1 from pg_locks where locktype = 'advisory' and pid = pg_backend_pid()`,
      );
      expect(locks).toEqual([]);
    });
  });
});
