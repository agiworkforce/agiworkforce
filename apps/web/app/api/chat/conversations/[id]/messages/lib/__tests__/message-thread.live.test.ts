// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  ChatSyncPullResponseSchema,
  ChatSyncPushResponseSchema,
  FreeOfferingRequestSchema,
  SYNC_PROTOCOL_VERSION,
  resolveVisibleThread,
} from '@agiworkforce/cloud-contracts';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { ThreadScope } from '../message-thread';

type RlsDbModule = typeof import('@/lib/server/rls-db');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');
type CorsModule = typeof import('@/lib/cors');
type GateModule = typeof import('@/lib/managed-compute-gate');
type QuotaModule = typeof import('@/lib/services/tier-unit-quota-service');
type GoogleUserDataModule = typeof import('@/lib/connectors/google-user-data');
type GenerateTitleModule = typeof import('../generate-title');
type IndexArtifactsModule = typeof import('../index-artifacts');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type ClaimedScopeModule = typeof import('@/lib/server/claimed-user-scope-db');
type CompactionModule = typeof import('@/app/api/llm/v1/chat/completions/lib/context-compaction');

const scope = vi.hoisted(() => ({
  db: null as DatabaseAdapter | null,
  userId: '',
  summarized: [] as string[],
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    db: scope.db,
    userId: scope.userId,
    organizationId: null,
  })),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: vi.fn(() => scope.db),
}));
vi.mock('@/lib/server/claimed-user-scope-db', async (importOriginal) => ({
  ...(await importOriginal<ClaimedScopeModule>()),
  createClaimedUserScopedDb: vi.fn(() => scope.db),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: vi.fn(async () => null),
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
  handleCorsPreflightRequest: vi.fn(() => null),
}));
vi.mock('@/lib/managed-compute-gate', async (importOriginal) => ({
  ...(await importOriginal<GateModule>()),
  buildChatSyncGateResponse: vi.fn(async () => null),
}));
vi.mock('@/lib/services/tier-unit-quota-service', async (importOriginal) => ({
  ...(await importOriginal<QuotaModule>()),
  assertFreeDailyAllowance: vi.fn(async () => undefined),
}));
vi.mock('@/lib/connectors/google-user-data', async (importOriginal) => ({
  ...(await importOriginal<GoogleUserDataModule>()),
  markSyncedConversationsGoogleUserData: vi.fn(async () => undefined),
}));
vi.mock('../generate-title', async (importOriginal) => ({
  ...(await importOriginal<GenerateTitleModule>()),
  scheduleConversationTitleGeneration: vi.fn(),
}));
vi.mock('../index-artifacts', async (importOriginal) => ({
  ...(await importOriginal<IndexArtifactsModule>()),
  scheduleArtifactIndexing: vi.fn(),
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/context-compaction', async (importOriginal) => ({
  ...(await importOriginal<CompactionModule>()),
  summarizeConversationForContinuation: vi.fn(
    async ({ spanMessages }: { spanMessages: Array<{ content: unknown }> }) => {
      scope.summarized = spanMessages.map((message) => String(message.content));
      return { summary: 'summary', completed: async () => {}, absorb: async () => {} };
    },
  ),
}));
vi.mock('../resolve-source-urls', () => ({
  resolveSavedMessageSourceUrls: async (metadata: Record<string, unknown>) => metadata,
}));

const { persistConversationMessage, withdrawConversationQuestion } =
  await import('../persist-message');
const { admitConversationTurn } =
  await import('@/app/api/llm/v1/chat/completions/lib/conversation-turn-admission');
const { readRefusedQuestion } =
  await import('@/app/api/llm/v1/chat/completions/lib/conversation-run-conflict');
const { DELETE, PATCH } = await import('../../[messageId]/route');
const { POST: SAVE } = await import('../../route');
const { persistFreeOfferingUser } = await import('@/lib/server/persist-free-offering-user');
const { POST: POST_BULK } = await import('../../bulk/route');
const { GET } = await import('../../../route');
const { persistAssistantTurn } =
  await import('@/app/api/llm/v1/chat/completions/lib/assistant-turn-persistence');
const { GET: PULL, POST: PUSH } = await import('@/app/api/chat/sync/route');
const { postAgentThreadCard } = await import('@/lib/agents/agent-thread-cards');
const { createAgent, getOrCreateAgentThread } = await import('@/lib/services/custom-agent-service');
const { POST: CONTINUE } = await import('../../../continuations/route');
const { loadLiveVoiceContext } =
  await import('@/app/api/voice/live/sessions/lib/live-voice-context');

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
const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;

afterAll(async () => {
  await database?.dispose();
});

class RollBack extends Error {}

function joined(tx: DatabaseAdapter): DatabaseAdapter {
  return {
    query: (sql, params) => tx.query(sql, params),
    execute: (sql, params) => tx.execute(sql, params),
    transaction: (run) => run(tx),
    withUser: (token) => tx.withUser(token),
    withOrg: (organizationId) => tx.withOrg(organizationId),
    dispose: () => tx.dispose(),
  };
}

/** Runs `after` once, right after the first statement that matches, on whichever transaction it is. */
function pausing(db: DatabaseAdapter, read: RegExp, after: () => Promise<void>): DatabaseAdapter {
  let pending = true;
  const wrap = (inner: DatabaseAdapter): DatabaseAdapter => {
    const paused =
      (run: 'query' | 'execute') =>
      async (sql: string, params?: unknown[]): Promise<never> => {
        const result = await inner[run](sql, params);
        if (pending && read.test(sql)) {
          pending = false;
          await after();
        }
        return result as never;
      };
    return {
      ...joined(inner),
      query: paused('query'),
      execute: paused('execute'),
      transaction: (run) => inner.transaction((tx) => run(wrap(tx))),
    };
  };
  return wrap(db);
}

/** Resolves once another connection of this database waits for a lock. */
async function untilBlocked(): Promise<void> {
  await vi.waitFor(async () => {
    const [blocked] = await database!.query<{ waits: boolean }>(
      `select exists (
         select 1
           from pg_stat_activity
          where datname = current_database()
            and pid <> pg_backend_pid()
            and cardinality(pg_blocking_pids(pid)) > 0
       ) as waits`,
    );
    expect(blocked?.waits).toBe(true);
  });
}

async function pulled(since = '0') {
  const pull = await PULL(new NextRequest(`https://agiworkforce.com/api/chat/sync?since=${since}`));
  return ChatSyncPullResponseSchema.parse(await pull.json());
}

const FIRST_TURN_AT = Date.parse('2026-01-01T00:00:00.000Z');

type SeedRow = [
  name: string,
  role: 'user' | 'assistant',
  parent: string | null,
  extra?: { metadata?: Record<string, unknown>; minute?: number; deleted?: boolean },
];

interface Chat {
  conversationId: string;
  id: (name: string) => string;
  /** Every live row as `name<-parent`, in the order the page reads them. */
  tree: () => Promise<string[]>;
  leaf: () => Promise<string | null>;
  answerDeleted: () => Promise<string[]>;
  metadata: (name: string) => Promise<Record<string, unknown>>;
  askAgain: (name: string) => Promise<void>;
  version: (name: string) => Promise<string>;
  send: (
    name: string,
    role: 'user' | 'assistant',
    extra?: { parentId?: string | null; continues?: boolean; replacesMessageIds?: string[] },
  ) => Promise<void>;
  remove: (name: string, subtree?: boolean) => Promise<string | null | undefined>;
  push: (messages: Array<Record<string, unknown>>) => Promise<Map<string, string>>;
  bulk: (messages: Array<{ name: string; role: 'user' | 'assistant' }>) => Promise<void>;
  /** Saves the answer of a run the way the server does after the stream. */
  answer: (name: string, question: string) => Promise<void>;
  /** The visible path the page read gives, and the same path from a sync pull. */
  shown: () => Promise<{ page: string[]; pull: string[] }>;
  /** What a live voice call and a new chat with a summary are told of the chat. */
  told: () => Promise<{ voice: string[]; summary: string[] }>;
  /** Syncs as a phone does, from where it stopped, and gives the path it then shows. */
  phone: () => () => Promise<string[]>;
  /** Runs `other` once, right after the next read that matches: another device writing in between. */
  between: (read: RegExp, other: () => Promise<void>) => void;
  /** Deletes the whole chat, as the person does from the list. */
  removeChat: () => Promise<void>;
  /** Reads the page that starts at `offset`, and nothing else, as `name<-parent`. */
  readPage: (offset: number) => Promise<string[]>;
}

/** What every surface shows of the rows and the end it was sent. */
function pathOf(
  rows: Array<{ id: string; parent_id?: string | null; created_at: string; role: string }>,
  leaf: string | null | undefined,
): string[] {
  return resolveVisibleThread(
    rows.map((row) => ({
      id: row.id,
      parentId: row.parent_id ?? null,
      createdAt: row.created_at,
      role: row.role,
    })),
    leaf ?? null,
  ).map((row) => row.id);
}

/** Runs one chat against the migrated schema and takes every row of it back afterwards. */
async function withChat(
  rows: SeedRow[],
  leaf: string | null,
  run: (chat: Chat) => Promise<void>,
): Promise<void> {
  await database!
    .transaction(async (tx) => {
      await runChat(tx, rows, leaf, run);
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    });
}

/** The same with every row committed, for what only a second connection can show. */
async function withCommittedChat(
  rows: SeedRow[],
  leaf: string | null,
  run: (chat: Chat) => Promise<void>,
): Promise<void> {
  let conversationId = '';
  try {
    await runChat(database!, rows, leaf, async (chat) => {
      conversationId = chat.conversationId;
      scope.db = database;
      await run(chat);
    });
  } finally {
    await database!.execute('delete from public.web_conversations where id = $1', [
      conversationId || null,
    ]);
  }
}

async function runChat(
  tx: DatabaseAdapter,
  rows: SeedRow[],
  leaf: string | null,
  run: (chat: Chat) => Promise<void>,
): Promise<void> {
  let pause: { read: RegExp; other: () => Promise<void> } | null = null;
  const connection: DatabaseAdapter = {
    ...joined(tx),
    query: async <T>(sql: string, params?: unknown[]): Promise<T[]> => {
      const rows = await tx.query<T>(sql, params);
      if (pause?.read.test(sql)) {
        const { other } = pause;
        pause = null;
        await other();
      }
      return rows;
    },
    transaction: (inner) => inner(connection),
  };
  scope.db = connection;
  scope.userId = `qa-message-thread-${randomUUID()}`;
  const conversationId = randomUUID();
  const ids = new Map<string, string>();
  const id = (name: string): string => {
    const known = ids.get(name) ?? randomUUID();
    ids.set(name, known);
    return known;
  };
  const nameOf = (messageId: string | null): string | null =>
    messageId === null
      ? null
      : ([...ids].find(([, known]) => known === messageId)?.[0] ?? messageId);

  await tx.execute('insert into public.web_conversations (id, user_id) values ($1, $2)', [
    conversationId,
    scope.userId,
  ]);
  for (const [index, [name, role, parent, extra]] of rows.entries()) {
    await tx.execute(
      `insert into public.web_messages (id, conversation_id, role, content, parent_id, created_at, metadata, deleted_at)
           values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        id(name),
        conversationId,
        role,
        name,
        parent === null ? null : id(parent),
        new Date(FIRST_TURN_AT + (extra?.minute ?? index) * 60_000).toISOString(),
        JSON.stringify(extra?.metadata ?? {}),
        extra?.deleted ? new Date(FIRST_TURN_AT).toISOString() : null,
      ],
    );
  }
  await tx.execute(
    'update public.web_conversations set active_leaf_message_id = $1 where id = $2',
    [leaf === null ? null : id(leaf), conversationId],
  );
  const context = (messageId: string) => ({
    params: Promise.resolve({ id: conversationId, messageId }),
  });

  await run({
    conversationId,
    id,
    tree: async () =>
      (
        await tx.query<{ id: string; parent_id: string | null }>(
          `select id, parent_id from public.web_messages
                where conversation_id = $1 and deleted_at is null order by created_at, id`,
          [conversationId],
        )
      ).map((row) => `${nameOf(row.id)}<-${nameOf(row.parent_id)}`),
    leaf: async () => {
      const [row] = await tx.query<{ active_leaf_message_id: string | null }>(
        'select active_leaf_message_id from public.web_conversations where id = $1',
        [conversationId],
      );
      return nameOf(row?.active_leaf_message_id ?? null);
    },
    answerDeleted: async () =>
      (
        await tx.query<{ id: string }>(
          `select id from public.web_messages
                where conversation_id = $1 and metadata ->> 'answerDeleted' = 'true'
                order by created_at`,
          [conversationId],
        )
      ).map((row) => nameOf(row.id) ?? ''),
    metadata: async (name) => {
      const [row] = await tx.query<{ metadata: Record<string, unknown> }>(
        'select metadata from public.web_messages where id = $1',
        [id(name)],
      );
      return row?.metadata ?? {};
    },
    askAgain: async (name) => {
      const response = await PATCH(
        new NextRequest(
          `https://agiworkforce.com/api/chat/conversations/${conversationId}/messages/${id(name)}`,
          { method: 'PATCH', body: JSON.stringify({ answerDeleted: false }) },
        ),
        context(id(name)),
      );
      expect(response.status).toBe(200);
    },
    version: async (name) => {
      const [row] = await tx.query<{ server_version: string }>(
        'select server_version::text as server_version from public.web_messages where id = $1',
        [id(name)],
      );
      return row?.server_version ?? '0';
    },
    send: async (name, role, extra = {}) => {
      await persistConversationMessage({
        db: scope.db ?? connection,
        scope: { conversationId, userId: scope.userId, organizationId: null },
        message: { id: id(name), role, content: name, ...extra },
      });
    },
    remove: async (name, subtree = false) => {
      const response = await DELETE(
        new NextRequest(
          `https://agiworkforce.com/api/chat/conversations/${conversationId}/messages/${id(name)}${subtree ? '?subtree=true' : ''}`,
          { method: 'DELETE' },
        ),
        context(id(name)),
      );
      expect(response.status).toBe(200);
      const body = (await response.json()) as { activeLeafMessageId?: string | null };
      return body.activeLeafMessageId === undefined ? undefined : nameOf(body.activeLeafMessageId);
    },
    push: async (messages) => {
      const response = await PUSH(
        new NextRequest('https://agiworkforce.com/api/chat/sync', {
          method: 'POST',
          body: JSON.stringify({
            protocolVersion: SYNC_PROTOCOL_VERSION,
            messages: messages.map((message) => ({ conversationId, ...message })),
          }),
        }),
      );
      const parsed = ChatSyncPushResponseSchema.parse(await response.json());
      expect(parsed.conflicts.messages).toEqual([]);
      return new Map(
        parsed.applied.messages.map((row) => [nameOf(row.id) ?? '', row.server_version]),
      );
    },
    answer: async (name, question) => {
      await persistAssistantTurn({
        processed: {
          conversationId,
          assistantMessageId: id(name),
          userMessageId: id(question),
          organizationId: null,
          requestId: randomUUID(),
          requestedModel: 'qa-model',
          usedFallback: false,
        } as Parameters<typeof persistAssistantTurn>[0]['processed'],
        userId: scope.userId,
        snapshot: {
          content: name,
          model: 'qa-model',
          provider: 'qa-provider',
          inputTokens: 1,
          outputTokens: 1,
          truncated: false,
        } as Parameters<typeof persistAssistantTurn>[0]['snapshot'],
      });
    },
    bulk: async (messages) => {
      const response = await POST_BULK(
        new NextRequest('https://agiworkforce.com/bulk', {
          method: 'POST',
          body: JSON.stringify({
            messages: messages.map(({ name, role }) => ({ id: id(name), role, content: name })),
          }),
        }),
        { params: Promise.resolve({ id: conversationId }) },
      );
      expect(response.status).toBe(200);
    },
    shown: async () => {
      const page = await GET(new NextRequest('https://agiworkforce.com/chat'), {
        params: Promise.resolve({ id: conversationId }),
      });
      const { conversation, messages } = (await page.json()) as {
        conversation: { active_leaf_message_id: string | null };
        messages: Parameters<typeof pathOf>[0];
      };
      const pull = await pulled();
      const names = (path: string[]) => path.map((known) => nameOf(known) ?? '');
      return {
        page: names(pathOf(messages, conversation.active_leaf_message_id)),
        pull: names(
          pathOf(
            pull.messages.filter((row) => row.deleted_at === null),
            pull.conversations.find((row) => row.id === conversationId)?.active_leaf_message_id,
          ),
        ),
      };
    },
    told: async () => {
      const voice = await loadLiveVoiceContext(scope.db ?? connection, {
        userId: scope.userId,
        conversationId,
        memoryEnabled: false,
      });
      const response = await CONTINUE(
        new NextRequest('https://agiworkforce.com/continuations', {
          method: 'POST',
          body: JSON.stringify({ id: randomUUID() }),
        }),
        { params: Promise.resolve({ id: conversationId }) },
      );
      expect(response.status).toBe(201);
      return { voice: voice.turns.map((turn) => turn.content), summary: scope.summarized };
    },
    phone: () => {
      const held = new Map<string, Awaited<ReturnType<typeof pulled>>['messages'][number]>();
      let cursor = '0';
      let end: string | null | undefined;
      return async () => {
        const pull = await pulled(cursor);
        cursor = pull.cursor;
        for (const row of pull.messages) held.set(row.id, row);
        const conversation = pull.conversations.find((row) => row.id === conversationId);
        if (conversation) end = conversation.active_leaf_message_id;
        const rows = [...held.values()].filter((row) => row.deleted_at === null);
        return pathOf(
          rows.sort((left, right) => (left.created_at < right.created_at ? -1 : 1)),
          end,
        ).map((known) => nameOf(known) ?? '');
      };
    },
    between: (read, other) => {
      pause = { read, other };
    },
    removeChat: async () => {
      await tx.execute('update public.web_conversations set deleted_at = now() where id = $1', [
        conversationId,
      ]);
    },
    readPage: async (offset) => {
      const response = await GET(
        new NextRequest(`https://agiworkforce.com/chat?offset=${offset}`),
        { params: Promise.resolve({ id: conversationId }) },
      );
      const { messages } = (await response.json()) as {
        messages: Array<{ id: string; parent_id: string | null }>;
      };
      return messages.map((row) => `${nameOf(row.id)}<-${nameOf(row.parent_id)}`);
    },
  });
}

const LINEAR: SeedRow[] = [
  ['q1', 'user', null],
  ['a1', 'assistant', null],
  ['q2', 'user', null],
  ['a2', 'assistant', null],
];
const SIRI: SeedRow[] = [
  ['q1', 'user', null],
  ['a1', 'assistant', 'q1'],
];
/** Siri wrote both rows in one transaction, so they carry one time and either can sort first. */
const FROM_SIRI: SeedRow[] = [
  ['q1', 'user', null, { metadata: { source: 'siri' }, minute: 0 }],
  ['a1', 'assistant', 'q1', { metadata: { source: 'siri' }, minute: 0 }],
];
const SIRI_CONTINUED: SeedRow[] = [
  ...FROM_SIRI,
  ['q2', 'user', null],
  ['a2', 'assistant', null],
  ['q3', 'user', null],
  ['a3', 'assistant', null],
];
const TWO_ANSWERS: SeedRow[] = [...SIRI, ['a1b', 'assistant', 'q1'], ['q2', 'user', 'a1b']];
/** The opening message edited twice, and the last edit deleted by a build that lost the leaf. */
const LEAFLESS_VERSIONS: SeedRow[] = [...SIRI, ['q1b', 'user', null], ['a1b', 'assistant', 'q1b']];

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('a question whose answer was deleted', () => {
  it('says so in a chat that never branched, and only there', async () => {
    await withChat(LINEAR, null, async (chat) => {
      await chat.remove('a2');
      expect(await chat.answerDeleted()).toEqual(['q2']);
      await chat.remove('q2');
      expect(await chat.answerDeleted()).toEqual([]);
    });
  });

  it('says so in a chat with versions once the last answer goes', async () => {
    await withChat(TWO_ANSWERS.slice(0, 3), 'a1b', async (chat) => {
      expect(await chat.remove('a1b')).toBe('a1');
      expect(await chat.answerDeleted()).toEqual([]);
      expect(await chat.remove('a1')).toBe('q1');
      expect(await chat.answerDeleted()).toEqual(['q1']);
    });
  });

  it('says so for an answer that names no parent in a chat started through Siri', async () => {
    await withChat(SIRI_CONTINUED, null, async (chat) => {
      await chat.remove('a3');
      expect(await chat.answerDeleted()).toEqual(['q3']);
    });
  });

  it('forgets it when the question is asked again, and changes nothing else', async () => {
    const attachments = [{ id: 'photo' }];
    const rows: SeedRow[] = [
      ['q1', 'user', null, { metadata: { attachments } }],
      ['a1', 'assistant', 'q1'],
      ['q2', 'user', 'a1'],
      ['a2', 'assistant', 'q2'],
      ['a2b', 'assistant', 'q2'],
    ];
    await withChat(rows, 'a2', async (chat) => {
      await chat.remove('a1');
      expect(await chat.answerDeleted()).toEqual(['q1']);
      await chat.askAgain('q1');
      expect(await chat.answerDeleted()).toEqual([]);
      expect((await chat.metadata('q1'))['attachments']).toEqual(attachments);
      expect(await chat.leaf()).toBe('a2');
    });
  });
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('a message that names no parent', () => {
  it('continues a tree that never recorded where it ends', async () => {
    await withChat(SIRI, null, async (chat) => {
      await chat.send('q2', 'user');
      expect(await chat.tree()).toEqual(['q1<-null', 'a1<-q1', 'q2<-a1']);
      expect(await chat.leaf()).toBe('q2');
    });
  });

  it('keeps every turn of a chat started through Siri and continued without parents', async () => {
    const whole = ['q1<-null', 'a1<-q1', 'q2<-a1', 'a2<-q2', 'q3<-a2', 'a3<-q3', 'q4<-a3'];
    // The random ids decide which half of the Siri turn sorts first, so both orders come up.
    for (let round = 0; round < 6; round += 1) {
      await withChat(SIRI_CONTINUED, null, async (chat) => {
        await chat.send('q4', 'user');
        expect((await chat.tree()).toSorted()).toEqual(whole.toSorted());
        expect(await chat.leaf()).toBe('q4');
      });
    }
    await withChat(SIRI_CONTINUED, null, async (chat) => {
      await chat.send('q4', 'user', { parentId: chat.id('a3') });
      expect((await chat.tree()).toSorted()).toEqual(whole.toSorted());
    });
    await withChat(SIRI_CONTINUED, null, async (chat) => {
      await chat.push([{ id: chat.id('q4'), role: 'user', content: 'q4', baseVersion: '0' }]);
      expect((await chat.tree()).toSorted()).toEqual(whole.toSorted());
      expect(await chat.leaf()).toBe('q4');
    });
  });

  it('never hangs a turn off one the page is not sent', async () => {
    const rows: SeedRow[] = [
      ['q1', 'user', null],
      ['a1', 'assistant', null, { deleted: true }],
      ['q2', 'user', null],
      ['a2', 'assistant', null],
      ['q3', 'user', null, { deleted: true }],
    ];
    await withChat(rows, null, async (chat) => {
      await chat.send('q4', 'user', { parentId: chat.id('a2') });
      expect(await chat.tree()).toEqual(['q1<-null', 'q2<-q1', 'a2<-q2', 'q4<-a2']);
    });
  });

  it('keeps a Siri follow-up that has no answer yet', async () => {
    await withChat([...FROM_SIRI, ['q2', 'user', null]], null, async (chat) => {
      await chat.send('q3', 'user');
      expect((await chat.tree()).slice(2)).toEqual(['q2<-a1', 'q3<-q2']);
    });
  });

  it('leaves a chat that never branched without parents or a leaf', async () => {
    await withChat(LINEAR, null, async (chat) => {
      await chat.send('q3', 'user');
      expect(await chat.tree()).toEqual([
        'q1<-null',
        'a1<-null',
        'q2<-null',
        'a2<-null',
        'q3<-null',
      ]);
      expect(await chat.leaf()).toBeNull();
    });
  });

  it('keeps the earlier turns when it replaces the last one of such a chat', async () => {
    await withChat(LINEAR, null, async (chat) => {
      await chat.send('q2 again', 'user', {
        replacesMessageIds: [chat.id('q2'), chat.id('a2')],
      });
      expect(await chat.tree()).toEqual(['q1<-null', 'a1<-q1', 'q2 again<-a1']);
    });
  });

  it('continues the same line through the bulk save and the sync push', async () => {
    await withChat(SIRI, null, async (chat) => {
      const response = await POST_BULK(
        new NextRequest('https://agiworkforce.com/bulk', {
          method: 'POST',
          body: JSON.stringify({ messages: [{ id: chat.id('q2'), content: 'q2' }] }),
        }),
        { params: Promise.resolve({ id: chat.conversationId }) },
      );
      expect(response.status).toBe(200);
      expect(await chat.tree()).toContain('q2<-a1');
    });
    await withChat(SIRI, null, async (chat) => {
      await chat.push([
        { id: chat.id('q2'), role: 'user', content: 'q2', baseVersion: '0' },
        { id: chat.id('a2'), role: 'assistant', content: 'a2', baseVersion: '0' },
      ]);
      expect(await chat.tree()).toEqual(['q1<-null', 'a1<-q1', 'q2<-a1', 'a2<-q2']);
      expect(await chat.leaf()).toBe('a2');
    });
  });
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('a message another device deleted through the sync push', () => {
  const tombstone = async (chat: Chat, name: string, role: 'user' | 'assistant') => ({
    id: chat.id(name),
    role,
    content: '',
    baseVersion: await chat.version(name),
    isDeleted: true,
  });

  it('closes the thread up around it and moves a reader who stood on it', async () => {
    await withChat(TWO_ANSWERS, 'q2', async (chat) => {
      await chat.push([await tombstone(chat, 'a1b', 'assistant')]);
      expect(await chat.tree()).toEqual(['q1<-null', 'a1<-q1', 'q2<-q1']);
      expect(await chat.leaf()).toBe('q2');
    });
    await withChat(TWO_ANSWERS.slice(0, 3), 'a1b', async (chat) => {
      await chat.push([await tombstone(chat, 'a1b', 'assistant')]);
      expect(await chat.leaf()).toBe('a1');
      expect(await chat.answerDeleted()).toEqual([]);
    });
  });

  it('takes a question and its answer in one push, whichever comes first', async () => {
    const rows: SeedRow[] = [...SIRI, ['q2', 'user', 'a1'], ['a2', 'assistant', 'q2']];
    for (const order of [
      ['q2', 'a2'],
      ['a2', 'q2'],
    ]) {
      await withChat(rows, 'a2', async (chat) => {
        const roles = { q2: 'user', a2: 'assistant' } as Record<string, 'user' | 'assistant'>;
        const doomed = [];
        for (const name of order) doomed.push(await tombstone(chat, name, roles[name]!));
        await chat.push(doomed);
        expect(await chat.tree()).toEqual(['q1<-null', 'a1<-q1']);
        expect(await chat.leaf()).toBe('a1');
      });
    }
  });

  it('says that the answer was deleted in a chat that never branched', async () => {
    await withChat(LINEAR, null, async (chat) => {
      await chat.push([await tombstone(chat, 'a2', 'assistant')]);
      expect(await chat.answerDeleted()).toEqual(['q2']);
      expect(await chat.leaf()).toBeNull();
      expect(await chat.tree()).toEqual(['q1<-null', 'a1<-null', 'q2<-null']);
    });
  });

  it('reports the version a new row has after its parent went in the same push', async () => {
    await withChat(TWO_ANSWERS.slice(0, 3), 'a1b', async (chat) => {
      const applied = await chat.push([
        { id: chat.id('q2'), role: 'user', content: 'q2', baseVersion: '0' },
        await tombstone(chat, 'a1b', 'assistant'),
      ]);
      expect(await chat.tree()).toEqual(['q1<-null', 'a1<-q1', 'q2<-q1']);
      expect(await chat.leaf()).toBe('q2');
      expect(applied.get('q2')).toBe(await chat.version('q2'));
    });
  });
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('a chat with versions that lost its recorded end', () => {
  const readLeaf = async (chat: Chat): Promise<string | null> => {
    const response = await GET(new NextRequest('https://agiworkforce.com/chat'), {
      params: Promise.resolve({ id: chat.conversationId }),
    });
    const body = (await response.json()) as {
      conversation: { active_leaf_message_id: string | null };
    };
    return body.conversation.active_leaf_message_id;
  };
  const pulledLeaf = async (chat: Chat): Promise<string | null | undefined> =>
    (await pulled()).conversations.find((conversation) => conversation.id === chat.conversationId)
      ?.active_leaf_message_id;

  it('is read at the newest version, on the page and through sync, and continues there', async () => {
    await withChat(LEAFLESS_VERSIONS, null, async (chat) => {
      expect(await readLeaf(chat)).toBe(chat.id('a1b'));
      expect(await pulledLeaf(chat)).toBe(chat.id('a1b'));
      expect(await chat.leaf()).toBeNull();
      await chat.send('q2', 'user');
      expect(await chat.tree()).toContain('q2<-a1b');
    });
  });

  it('is left alone when its turns stand in a line', async () => {
    const continuedVersions: SeedRow[] = [
      ...LEAFLESS_VERSIONS,
      ['q2', 'user', null],
      ['a2', 'assistant', null],
    ];
    const waiting: SeedRow[] = [...FROM_SIRI, ['q2', 'user', null]];
    for (const rows of [LINEAR, SIRI_CONTINUED, waiting, continuedVersions]) {
      await withChat(rows, null, async (chat) => {
        expect(await readLeaf(chat)).toBeNull();
        expect(await pulledLeaf(chat)).toBeNull();
      });
    }
  });

  it('is read at the answer of a chat Siri started and nobody continued', async () => {
    await withChat(FROM_SIRI, null, async (chat) => {
      expect(await readLeaf(chat)).toBe(chat.id('a1'));
    });
  });

  it('gives what the same delete records today', async () => {
    const edited: SeedRow[] = [...LEAFLESS_VERSIONS, ['q1c', 'user', null]];
    await withChat(edited, 'q1c', async (chat) => {
      expect(await chat.remove('q1c')).toBe('a1b');
    });
  });
});

/** A chat that lost its end and was then continued without parents: only q1 and a1 hang together. */
const LOST_ITS_END: SeedRow[] = [...SIRI, ['q2', 'user', null], ['a2', 'assistant', null]];

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('a message deleted from a chat whose turns stand in a line', () => {
  const ways: Array<[string, (chat: Chat, name: string) => Promise<unknown>]> = [
    ['the delete route', (chat, name) => chat.remove(name)],
    [
      'the sync push',
      async (chat, name) =>
        chat.push([
          {
            id: chat.id(name),
            role: name.startsWith('q') ? 'user' : 'assistant',
            content: '',
            baseVersion: await chat.version(name),
            isDeleted: true,
          },
        ]),
    ],
  ];

  it.each(ways)('keeps every other turn after %s', async (_way, take) => {
    await withChat(LOST_ITS_END, null, async (chat) => {
      await take(chat, 'a2');
      expect(await chat.shown()).toEqual({ page: ['q1', 'a1', 'q2'], pull: ['q1', 'a1', 'q2'] });
      expect(await chat.answerDeleted()).toEqual(['q2']);
      await chat.send('q3', 'user');
      expect((await chat.shown()).page).toEqual(['q1', 'a1', 'q2', 'q3']);
    });
    await withChat(LOST_ITS_END, null, async (chat) => {
      await take(chat, 'a1');
      expect((await chat.shown()).page).toEqual(['q1', 'q2', 'a2']);
      expect(await chat.answerDeleted()).toEqual(['q1']);
    });
  });

  it.each(ways)('keeps an edited first message and its turns after %s', async (_way, take) => {
    const rows: SeedRow[] = [...LEAFLESS_VERSIONS, ['q2', 'user', null], ['a2', 'assistant', null]];
    await withChat(rows, null, async (chat) => {
      const left = ['q1', 'a1', 'q1b', 'a1b', 'q2'];
      expect((await chat.shown()).page).toEqual([...left, 'a2']);
      await take(chat, 'a2');
      expect(await chat.shown()).toEqual({ page: left, pull: left });
    });
  });

  it('takes nothing that followed when a version is deleted', async () => {
    const rows: SeedRow[] = [
      ...SIRI,
      ['a1b', 'assistant', 'q1'],
      ['q2', 'user', null],
      ['a2', 'assistant', null],
    ];
    await withChat(rows, null, async (chat) => {
      await chat.remove('a1b', true);
      expect((await chat.shown()).page).toEqual(['q1', 'a1', 'q2', 'a2']);
    });
  });

  it('keeps every turn when one push adds, changes and deletes messages', async () => {
    await withChat(LOST_ITS_END, null, async (chat) => {
      await chat.push([
        { id: chat.id('q3'), role: 'user', content: 'q3', baseVersion: '0' },
        {
          id: chat.id('a2'),
          role: 'assistant',
          content: '',
          baseVersion: await chat.version('a2'),
          isDeleted: true,
        },
        {
          id: chat.id('q2'),
          role: 'user',
          content: 'q2 changed',
          baseVersion: await chat.version('q2'),
        },
      ]);
      expect((await chat.shown()).page).toEqual(['q1', 'a1', 'q2', 'q3']);
    });
  });
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('a message sent while another device edits the chat', () => {
  const editsQ2 = (chat: Chat) => () => chat.send('q2b', 'user', { parentId: chat.id('a1') });
  const threadRead = /has_thread_parents|organization_id::text as organization_id/;
  const ways: Array<[string, (chat: Chat) => Promise<unknown>]> = [
    ['a single save', (chat) => chat.send('q3', 'user')],
    ['a bulk save', (chat) => chat.bulk([{ name: 'q3', role: 'user' }])],
    [
      'a sync push',
      (chat) => chat.push([{ id: chat.id('q3'), role: 'user', content: 'q3', baseVersion: '0' }]),
    ],
  ];

  it.each(ways)('joins the thread the edit made through %s', async (_way, write) => {
    await withChat(LINEAR, null, async (chat) => {
      chat.between(threadRead, editsQ2(chat));
      await write(chat);
      expect((await chat.shown()).page).toEqual(['q1', 'a1', 'q2b', 'q3']);
    });
  });

  it('gets its own answer and not one under the other question', async () => {
    await withChat([...LINEAR, ['q3', 'user', null]], null, async (chat) => {
      chat.between(threadRead, editsQ2(chat));
      await chat.answer('a3', 'q3');
      expect(await chat.tree()).toContain('a3<-q3');
      expect((await chat.shown()).page).toEqual(['q1', 'a1', 'q2', 'a2', 'q3', 'a3']);
    });
  });
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('an answer saved after another device asked something else', () => {
  const ways: Array<[string, (chat: Chat) => Promise<void>]> = [
    ['the server', (chat) => chat.answer('a3', 'q3')],
    ['the page', (chat) => chat.send('a3', 'assistant', { parentId: chat.id('q3') })],
  ];

  it.each(ways)('leaves that question on the path, saved by %s', async (_way, save) => {
    await withChat([...TWO_ANSWERS, ['a2', 'assistant', 'q2']], 'a2', async (chat) => {
      await chat.send('q3', 'user');
      await chat.send('q4', 'user');
      await save(chat);
      const whole = ['q1', 'a1b', 'q2', 'a2', 'q3', 'a3', 'q4'];
      expect(await chat.shown()).toEqual({ page: whole, pull: whole });
    });
  });

  it.each(ways)('keeps the versions of that question together, saved by %s', async (_way, save) => {
    await withChat([...TWO_ANSWERS, ['a2', 'assistant', 'q2']], 'a2', async (chat) => {
      await chat.send('q3', 'user');
      await chat.send('q4', 'user');
      await chat.send('q4b', 'user', { parentId: chat.id('q3') });
      await save(chat);
      expect(await chat.tree()).toEqual(expect.arrayContaining(['a3<-q3', 'q4<-a3', 'q4b<-a3']));
      expect(await chat.leaf()).toBe('q4b');
    });
  });

  it.each(ways)('still replaces an earlier answer, saved by %s', async (_way, save) => {
    const rows: SeedRow[] = [
      ['q3', 'user', null],
      ['a3old', 'assistant', 'q3'],
      ['q4', 'user', 'a3old'],
    ];
    await withChat(rows, 'q4', async (chat) => {
      await save(chat);
      expect((await chat.shown()).page).toEqual(['q3', 'a3']);
      expect(await chat.tree()).toContain('q4<-a3old');
    });
  });
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('an answer in a chat without versions', () => {
  const ways: Array<[string, (chat: Chat) => Promise<void>]> = [
    ['the server', (chat) => chat.answer('a3', 'q3')],
    ['the page', (chat) => chat.send('a3', 'assistant', { parentId: chat.id('q3') })],
  ];
  const ASKED: SeedRow[] = [...LINEAR, ['q3', 'user', null]];

  it.each(ways)('stays in the line after its question, saved by %s', async (_way, save) => {
    await withChat(ASKED, null, async (chat) => {
      await save(chat);
      expect((await chat.tree()).at(-1)).toBe('a3<-null');
      expect(await chat.leaf()).toBeNull();
      await chat.send('q4', 'user');
      await save(chat);
      expect((await chat.tree()).at(-1)).toBe('q4<-null');
    });
  });

  it.each(ways)(
    'stands under its question and not under one asked from another tab, saved by %s',
    async (_way, save) => {
      await withChat(ASKED, null, async (chat) => {
        await chat.send('q4', 'user');
        await chat.send('refused', 'assistant');
        await save(chat);
        const whole = ['q1', 'a1', 'q2', 'a2', 'q3', 'a3', 'q4', 'refused'];
        expect(await chat.shown()).toEqual({ page: whole, pull: whole });
      });
    },
  );

  it.each(ways)(
    'stays with its question when another tab edited an earlier one, saved by %s',
    async (_way, save) => {
      await withChat(ASKED, null, async (chat) => {
        await chat.send('q1b', 'user', { parentId: null });
        await save(chat);
        expect(await chat.tree()).toContain('a3<-q3');
      });
    },
  );
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('a question taken back because another turn began first', () => {
  const save = (chat: Chat, name: string, parentId?: string | null) =>
    persistConversationMessage({
      db: scope.db!,
      scope: { conversationId: chat.conversationId, userId: scope.userId, organizationId: null },
      message: {
        id: chat.id(name),
        role: 'user',
        content: name,
        ...(parentId === undefined ? {} : { parentId }),
      },
    });
  const takeBack = (chat: Chat, name: string) =>
    withdrawConversationQuestion({
      db: scope.db!,
      scope: { conversationId: chat.conversationId, userId: scope.userId, organizationId: null },
      messageId: chat.id(name),
    });

  it.each([
    ['without versions', LINEAR, null, ['q1', 'a1', 'q2', 'a2']],
    ['with versions', TWO_ANSWERS, 'q2', ['q1', 'a1b', 'q2']],
  ] as const)('leaves a chat %s as it was', async (_name, rows, leaf, whole) => {
    await withChat([...rows], leaf, async (chat) => {
      const before = await chat.tree();
      expect(await save(chat, 'late')).toMatchObject({ inserted: true });
      expect(await takeBack(chat, 'late')).toBe(true);
      expect(await chat.tree()).toEqual(before);
      expect(await chat.leaf()).toBe(leaf);
      expect((await chat.shown()).page).toEqual(whole);
    });
  });

  const admit = (chat: Chat, name: string) =>
    admitConversationTurn(scope.db!, {
      userId: scope.userId,
      requestId: `request-of-${name}-${randomUUID()}`,
      conversationId: chat.conversationId,
      questionId: chat.id(name),
      originSurface: 'web',
      workMode: 'chat',
      provider: 'qa-provider',
      model: 'qa-model',
      planTier: 'max',
    });

  it.each([
    ['without versions', LINEAR, null, 'a2', ['q1', 'a1', 'q2', 'a2', 'second', 'answer']],
    ['with versions', TWO_ANSWERS, 'a1b', 'a1b', ['q1', 'a1b', 'second', 'answer']],
  ] as const)(
    'leaves a chat %s although the question that won the race hangs from it',
    async (_name, rows, leaf, shownLast, whole) => {
      await withChat(
        rows.filter(([name]) => leaf === null || name !== 'q2'),
        leaf,
        async (chat) => {
          const continuing = { parentId: chat.id(shownLast), continues: true };
          await chat.send('first', 'user', continuing);
          await chat.send('second', 'user', continuing);
          expect(await admit(chat, 'second')).toMatchObject({ admitted: true });
          expect(await admit(chat, 'first')).toMatchObject({ admitted: false });
          expect(await takeBack(chat, 'first')).toBe(true);
          await chat.answer('answer', 'second');
          expect(await chat.shown()).toEqual({ page: [...whole], pull: [...whole] });
        },
      );
    },
  );

  it.each([
    ['without versions', LINEAR, null, ['q1', 'a1', 'q2', 'a2', 'late', 'answer']],
    ['with versions', TWO_ANSWERS, 'q2', ['q1', 'a1b', 'q2', 'late', 'answer']],
  ] as const)(
    'stays in a chat %s when it was sent again and that request is answering it',
    async (_name, rows, leaf, whole) => {
      await withChat([...rows], leaf, async (chat) => {
        const standing = (activeRunId: string) =>
          readRefusedQuestion(scope.db!, {
            conversationId: chat.conversationId,
            questionId: chat.id('late'),
            activeRunId,
          });
        expect(await save(chat, 'late')).toMatchObject({ inserted: true });
        expect(await standing(randomUUID())).toEqual({ saved: true, beingAnswered: false });
        expect(await save(chat, 'late')).toMatchObject({ inserted: false });
        const admission = await admit(chat, 'late');
        if (!admission.admitted) throw new Error('the turn was refused');
        // The slow first request saves it once more, and must not erase what the second one began.
        await save(chat, 'late');
        expect(await standing(admission.run.id)).toEqual({ saved: true, beingAnswered: true });
        expect(await takeBack(chat, 'late')).toBe(false);
        await chat.answer('answer', 'late');
        expect(await takeBack(chat, 'late')).toBe(false);
        expect((await chat.shown()).page).toEqual([...whole]);
      });
    },
  );

  it('keeps the run that answers it when a phone syncs its own copy of it', async () => {
    await withChat(LINEAR, null, async (chat) => {
      await save(chat, 'late');
      const admission = await admit(chat, 'late');
      if (!admission.admitted) throw new Error('the turn was refused');
      await chat.push([
        {
          id: chat.id('late'),
          role: 'user',
          content: 'late',
          metadata: { requestedModel: 'qa-model' },
          baseVersion: await chat.version('late'),
        },
      ]);
      expect(await chat.metadata('late')).toEqual({
        requestedModel: 'qa-model',
        answeringRunId: admission.run.id,
      });
    });
  });

  it('takes no word from a client about who answers it', async () => {
    await withChat(LINEAR, null, async (chat) => {
      await persistConversationMessage({
        db: scope.db!,
        scope: { conversationId: chat.conversationId, userId: scope.userId, organizationId: null },
        message: {
          id: chat.id('late'),
          role: 'user',
          content: 'late',
          metadata: { answeringRunId: randomUUID() },
        },
      });
      expect(await chat.metadata('late')).not.toHaveProperty('answeringRunId');
      expect(await takeBack(chat, 'late')).toBe(true);
    });
  });

  it('stays once something answers it, and is known when it is saved again', async () => {
    await withChat(TWO_ANSWERS, 'q2', async (chat) => {
      await save(chat, 'late', chat.id('q2'));
      expect(await save(chat, 'late')).toMatchObject({ inserted: false });
      await chat.answer('answer', 'late');
      expect(await takeBack(chat, 'late')).toBe(false);
      expect((await chat.shown()).page).toEqual(['q1', 'a1b', 'q2', 'late', 'answer']);
    });
  });
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('a question from a page that is behind the chat', () => {
  const continuing = (chat: Chat, from: string) => ({ parentId: chat.id(from), continues: true });

  it('follows what another tab added below the last message it shows', async () => {
    await withChat(TWO_ANSWERS.slice(0, 3), 'a1b', async (chat) => {
      await chat.send('fromTwo', 'user', continuing(chat, 'a1b'));
      await chat.answer('answerTwo', 'fromTwo');
      await chat.send('fromOne', 'user', continuing(chat, 'a1b'));
      const whole = ['q1', 'a1b', 'fromTwo', 'answerTwo', 'fromOne'];
      expect(await chat.shown()).toEqual({ page: whole, pull: whole });
    });
  });

  /** What a page sends to save a question whose turn was refused, and a free model's turn. */
  const waysToSave: Array<
    [name: string, save: (chat: Chat, id: string, parentId: string) => Promise<void>]
  > = [
    [
      'the page saves itself',
      async (chat, id, parentId) => {
        const response = await SAVE(
          new NextRequest(
            `https://agiworkforce.com/api/chat/conversations/${chat.conversationId}/messages`,
            {
              method: 'POST',
              body: JSON.stringify({ id, role: 'user', content: id, parentId, continues: true }),
            },
          ),
          { params: Promise.resolve({ id: chat.conversationId }) },
        );
        expect(response.status).toBe(200);
      },
    ],
    [
      'a free model is asked',
      async (chat, id, parentId) => {
        const request = FreeOfferingRequestSchema.parse({
          model: 'qa-offering',
          conversation_id: chat.conversationId,
          assistant_message_id: randomUUID(),
          user_message: { id, parent_id: parentId, continues: true },
          messages: [{ role: 'user', content: id }],
        });
        expect(
          await persistFreeOfferingUser({
            db: scope.db!,
            userId: scope.userId,
            organizationId: null,
            conversationId: chat.conversationId,
            messages: request.messages,
            userMessage: request.user_message!,
          }),
        ).toBeNull();
      },
    ],
  ];

  it.each(waysToSave)(
    'does not hide the answer another tab waits for when %s',
    async (_name, saveQuestion) => {
      await withChat(TWO_ANSWERS.slice(0, 3), 'a1b', async (chat) => {
        await chat.send('long', 'user', continuing(chat, 'a1b'));
        await saveQuestion(chat, chat.id('refused'), chat.id('a1b'));
        await chat.send('limit', 'assistant', { parentId: chat.id('refused') });
        await chat.answer('answerLong', 'long');
        const whole = ['q1', 'a1b', 'long', 'answerLong', 'refused', 'limit'];
        expect(await chat.shown()).toEqual({ page: whole, pull: whole });
      });
    },
  );

  it('stays in the version the person reads', async () => {
    await withChat([...SIRI, ['a1b', 'assistant', 'q1']], 'a1b', async (chat) => {
      await chat.send('q2', 'user', continuing(chat, 'a1'));
      expect((await chat.shown()).page).toEqual(['q1', 'a1', 'q2']);
    });
  });

  it('follows the end that is left when that message was deleted in another tab', async () => {
    await withChat(LEAFLESS_VERSIONS, 'a1b', async (chat) => {
      await chat.remove('q1b', true);
      await chat.send('q2', 'user', continuing(chat, 'a1b'));
      expect((await chat.shown()).page).toEqual(['q1', 'a1', 'q2']);
    });
  });

  it('gives a chat without versions no parents', async () => {
    await withChat(LINEAR, null, async (chat) => {
      await chat.send('q3', 'user', continuing(chat, 'a2'));
      expect((await chat.tree()).at(-1)).toBe('q3<-null');
      expect(await chat.leaf()).toBeNull();
    });
  });

  it('still makes a version of a message that is edited', async () => {
    await withChat(LINEAR, null, async (chat) => {
      await chat.send('q2b', 'user', { parentId: chat.id('a1') });
      expect((await chat.shown()).page).toEqual(['q1', 'a1', 'q2b']);
    });
  });
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('a message saved again', () => {
  const LINE: SeedRow[] = [
    ...SIRI,
    ['q2', 'user', 'a1'],
    ['a2', 'assistant', 'q2'],
    ['q3', 'user', 'a2'],
    ['a3', 'assistant', 'q3'],
  ];

  it('leaves the end of the chat where it is', async () => {
    await withChat(LINE, 'a3', async (chat) => {
      await chat.send('a1', 'assistant', { parentId: chat.id('q1') });
      expect(await chat.leaf()).toBe('a3');
      await chat.bulk([
        { name: 'q1', role: 'user' },
        { name: 'a1', role: 'assistant' },
      ]);
      expect(await chat.leaf()).toBe('a3');
    });
  });

  it('shows an answer and what followed it after its question was saved again', async () => {
    await withChat(LINE, 'a3', async (chat) => {
      await chat.send('q2', 'user', { parentId: chat.id('a1') });
      expect(await chat.leaf()).toBe('q2');
      await chat.send('a2', 'assistant', { parentId: chat.id('q2') });
      expect(await chat.leaf()).toBe('a3');
    });
  });

  const WHOLE = ['q1', 'a1', 'q2', 'a2', 'q3', 'a3'];
  const askQ2Again = (chat: Chat) => chat.send('q2', 'user', { parentId: chat.id('a1') });

  it('hides nothing when its question was saved again and no answer followed', async () => {
    await withChat(LINE, 'a3', async (chat) => {
      await askQ2Again(chat);
      expect(await chat.shown()).toEqual({ page: WHOLE, pull: WHOLE });
    });
  });

  it('is told whole to a live voice call and to the summary of a new chat', async () => {
    await withChat(LINE, 'a3', async (chat) => {
      await askQ2Again(chat);
      expect(await chat.told()).toEqual({ voice: WHOLE, summary: WHOLE });
    });
    await withChat(LINE, null, async (chat) => {
      expect(await chat.told()).toEqual({ voice: WHOLE, summary: WHOLE });
    });
    const inLine: SeedRow[] = [...SIRI, ['q2', 'user', null], ['a2', 'assistant', null]];
    await withChat(inLine, null, async (chat) => {
      const whole = ['q1', 'a1', 'q2', 'a2'];
      expect(await chat.told()).toEqual({ voice: whole, summary: whole });
    });
    await withChat(LEAFLESS_VERSIONS, null, async (chat) => {
      expect(await chat.told()).toEqual({ voice: ['q1b', 'a1b'], summary: ['q1b', 'a1b'] });
    });
  });

  it.each<[string, (chat: Chat) => Promise<unknown>]>([
    ['a single save', (chat) => chat.send('q4', 'user')],
    ['a bulk save', (chat) => chat.bulk([{ name: 'q4', role: 'user' }])],
    [
      'a sync push',
      (chat) => chat.push([{ id: chat.id('q4'), role: 'user', content: 'q4', baseVersion: '0' }]),
    ],
  ])('continues after the last turn then, through %s', async (_way, write) => {
    await withChat(LINE, 'a3', async (chat) => {
      await askQ2Again(chat);
      await write(chat);
      const whole = [...WHOLE, 'q4'];
      expect(await chat.shown()).toEqual({ page: whole, pull: whole });
    });
  });

  it.each<[string, (chat: Chat) => Promise<unknown>]>([
    ['the server', (chat) => chat.answer('a2b', 'q2')],
    [
      'the sync push of a phone',
      (chat) =>
        chat.push([{ id: chat.id('a2b'), role: 'assistant', content: 'a2b', baseVersion: '0' }]),
    ],
  ])('takes the answer that does follow, from %s', async (_way, write) => {
    await withChat(LINE, 'a3', async (chat) => {
      await askQ2Again(chat);
      await write(chat);
      const again = ['q1', 'a1', 'q2', 'a2b'];
      expect(await chat.shown()).toEqual({ page: again, pull: again });
    });
  });

  it('hides nothing in a chat whose end was left above its last turn', async () => {
    await withChat(SIRI, 'q1', async (chat) => {
      expect(await chat.shown()).toEqual({ page: ['q1', 'a1'], pull: ['q1', 'a1'] });
    });
  });

  it('records the end when an answer that is already there gives the chat its parents', async () => {
    await withChat(SIRI_CONTINUED, null, async (chat) => {
      await chat.answer('a3', 'q3');
      expect(await chat.leaf()).toBe('a3');
    });
  });

  it('never makes a deleted message the end', async () => {
    const rows: SeedRow[] = [...SIRI, ['a1b', 'assistant', 'q1', { deleted: true }]];
    await withChat(rows, 'a1', async (chat) => {
      await chat.send('a1b', 'assistant', { parentId: chat.id('q1') });
      expect(await chat.leaf()).toBe('a1');
    });
  });
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('a chat an older sync push deleted a message from', () => {
  const END_DELETED: SeedRow[] = [
    ...SIRI,
    ['q2', 'user', 'a1'],
    ['a2', 'assistant', 'q2', { deleted: true }],
  ];
  const MIDDLE_DELETED: SeedRow[] = [
    ['q1', 'user', null],
    ['a1', 'assistant', 'q1', { deleted: true }],
    ['q2', 'user', 'a1'],
    ['a2', 'assistant', 'q2'],
  ];

  it('is shown whole and continues when its recorded end is gone', async () => {
    await withChat(END_DELETED, 'a2', async (chat) => {
      expect(await chat.shown()).toEqual({ page: ['q1', 'a1', 'q2'], pull: ['q1', 'a1', 'q2'] });
      await chat.send('q3', 'user');
      expect((await chat.shown()).page).toEqual(['q1', 'a1', 'q2', 'q3']);
    });
    await withChat(END_DELETED, 'a2', async (chat) => {
      await chat.send('q3', 'user');
      expect((await chat.shown()).page).toEqual(['q1', 'a1', 'q2', 'q3']);
    });
    await withChat(END_DELETED, 'a2', async (chat) => {
      await chat.push([{ id: chat.id('q3'), role: 'user', content: 'q3', baseVersion: '0' }]);
      expect((await chat.shown()).page).toEqual(['q1', 'a1', 'q2', 'q3']);
    });
  });

  it('is shown whole when a message in the middle is gone', async () => {
    const whole = ['q1', 'q2', 'a2'];
    await withChat(MIDDLE_DELETED, 'a2', async (chat) => {
      expect(await chat.shown()).toEqual({ page: whole, pull: whole });
    });
    await withChat(MIDDLE_DELETED, 'a2', async (chat) => {
      const { messages } = await pulled();
      expect(messages.find((row) => row.id === chat.id('q2'))?.parent_id).toBe(chat.id('q1'));
    });
    await withChat(MIDDLE_DELETED, null, async (chat) => {
      await chat.send('q3', 'user');
      expect((await chat.shown()).page).toEqual([...whole, 'q3']);
    });
  });

  it('does not fail the pull of every chat when it is deleted meanwhile', async () => {
    await withChat(END_DELETED, 'a2', async (chat) => {
      chat.between(/as end_deleted/, chat.removeChat);
      const { conversations } = await pulled();
      expect(conversations.map((row) => [row.id, row.deleted_at !== null])).toEqual([
        [chat.conversationId, true],
      ]);
    });
  });

  it('is mended with its first page only, and has no gap on a later one', async () => {
    await withChat(MIDDLE_DELETED, 'a2', async (chat) => {
      expect(await chat.readPage(1)).toEqual(['q2<-q1', 'a2<-q2']);
      expect(await chat.tree()).toContain(`q2<-a1`);
      expect(await chat.readPage(0)).toEqual(['q1<-null', 'q2<-q1', 'a2<-q2']);
      expect(await chat.tree()).toContain('q2<-q1');
    });
  });

  /** Every shape such a chat has, with the turns a reader is shown of it. */
  const BROKEN: Array<[string, SeedRow[], string | null, string[]]> = [
    ['its end', END_DELETED, 'a2', ['q1', 'a1', 'q2']],
    ['its middle', MIDDLE_DELETED, 'a2', ['q1', 'q2', 'a2']],
    ['its middle, with no recorded end', MIDDLE_DELETED, null, ['q1', 'q2', 'a2']],
    ['its middle, with the end left above it', MIDDLE_DELETED, 'q1', ['q1', 'q2', 'a2']],
    [
      'two messages in a row and its end',
      [
        ['q1', 'user', null],
        ['a1', 'assistant', 'q1', { deleted: true }],
        ['q2', 'user', 'a1', { deleted: true }],
        ['a2', 'assistant', 'q2'],
        ['q3', 'user', 'a2', { deleted: true }],
      ],
      'q3',
      ['q1', 'a2'],
    ],
    [
      'its end, when the turns before it name no parent',
      [...LINEAR, ['q3', 'user', 'a2', { deleted: true }]],
      'q3',
      ['q1', 'a1', 'q2', 'a2'],
    ],
  ];

  it.each(BROKEN)(
    'is shown whole while another connection holds it, without %s',
    async (_gap, rows, leaf, whole) => {
      await withCommittedChat(rows, leaf, async (chat) => {
        const sync = chat.phone();
        await database!.transaction(async (tx) => {
          await tx.query('select id from public.web_conversations where id = $1 for update', [
            chat.conversationId,
          ]);
          const started = performance.now();
          expect(await chat.shown()).toEqual({ page: whole, pull: whole });
          expect(performance.now() - started).toBeLessThan(1_500);
          expect(await sync()).toEqual(whole);
        });
        expect(await sync()).toEqual(whole);
        expect((await chat.shown()).page).toEqual(whole);
        expect(await sync()).toEqual(whole);
      });
    },
  );

  it.each(BROKEN)(
    'is shown whole from a database that takes no writes, without %s',
    async (_gap, rows, leaf, whole) => {
      const readOnly = new URL(liveDatabaseUrl);
      readOnly.searchParams.set('options', '-c default_transaction_read_only=on');
      const replica = new PostgresDatabaseAdapter({ connectionString: readOnly.toString() });
      try {
        await withCommittedChat(rows, leaf, async (chat) => {
          scope.db = replica;
          expect(await chat.shown()).toEqual({ page: whole, pull: whole });
        });
      } finally {
        await replica.dispose();
      }
    },
  );

  it('ends on a message that is still there once the rest is deleted', async () => {
    await withChat(MIDDLE_DELETED, 'a2', async (chat) => {
      expect(await chat.remove('a2')).toBe('q2');
      expect(await chat.remove('q2')).toBe('q1');
      expect((await chat.shown()).page).toEqual(['q1']);
    });
  });
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; it commits one chat under ids it makes up, because a row lock is only seen from a second connection, and deletes it after.
describe.skipIf(!live)('a message that waits behind an edit another connection is making', () => {
  const question = randomUUID();
  const ways: Array<[string, (chat: Omit<ThreadScope, 'organizationId'>) => Promise<unknown>]> = [
    [
      'a single save',
      ({ conversationId, userId }) =>
        persistConversationMessage({
          db: database!,
          scope: { conversationId, userId, organizationId: null },
          message: { id: question, role: 'user', content: 'q3' },
        }),
    ],
    [
      'a sync push',
      ({ conversationId }) =>
        PUSH(
          new NextRequest('https://agiworkforce.com/api/chat/sync', {
            method: 'POST',
            body: JSON.stringify({
              protocolVersion: SYNC_PROTOCOL_VERSION,
              messages: [
                { id: question, conversationId, role: 'user', content: 'q3', baseVersion: '0' },
              ],
            }),
          }),
        ),
    ],
  ];

  it.each(ways)('joins the thread the edit made through %s', async (_way, write) => {
    const conversationId = randomUUID();
    const userId = `qa-message-thread-${randomUUID()}`;
    const [q1, a1, q2, edited] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    scope.db = database;
    scope.userId = userId;
    try {
      await database!.execute(
        'insert into public.web_conversations (id, user_id) values ($1, $2)',
        [conversationId, userId],
      );
      for (const [index, id] of [q1, a1, q2].entries()) {
        await database!.execute(
          `insert into public.web_messages (id, conversation_id, role, content, created_at)
           values ($1, $2, $3, 'seed', $4)`,
          [
            id,
            conversationId,
            index === 1 ? 'assistant' : 'user',
            new Date(FIRST_TURN_AT + index * 60_000).toISOString(),
          ],
        );
      }

      let waiting: Promise<unknown> = Promise.resolve();
      await database!.transaction(async (tx) => {
        await persistConversationMessage({
          db: joined(tx),
          scope: { conversationId, userId, organizationId: null },
          message: { id: edited, role: 'user', content: 'q2b', parentId: a1 },
        });
        waiting = write({ conversationId, userId });
        await untilBlocked();
      });
      await waiting;

      const [saved] = await database!.query<{ parent_id: string | null; is_end: boolean }>(
        `select message.parent_id, conversation.active_leaf_message_id = message.id as is_end
           from public.web_messages message
           join public.web_conversations conversation on conversation.id = message.conversation_id
          where message.id = $1`,
        [question],
      );
      expect(saved).toEqual({ parent_id: edited, is_end: true });
    } finally {
      await database!.execute('delete from public.web_conversations where id = $1', [
        conversationId,
      ]);
    }
  });
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; it commits chats under ids it makes up, because a lock is only seen from a second connection, and deletes them after.
describe.skipIf(!live)('two connections writing one chat', () => {
  it('keeps a bulk save in one line when an edit lands between its messages', async () => {
    await withCommittedChat(LINEAR, null, async (chat) => {
      let edit: Promise<void> = Promise.resolve();
      scope.db = pausing(database!, /insert into web_messages/, async () => {
        scope.db = database;
        edit = chat.send('q2b', 'user', { parentId: chat.id('a1') });
        await Promise.race([edit, untilBlocked()]);
      });
      await chat.bulk([
        { name: 'b1', role: 'user' },
        { name: 'b2', role: 'assistant' },
      ]);
      await edit;
      expect((await chat.tree()).sort()).toEqual([
        'a1<-q1',
        'a2<-q2',
        'b1<-a2',
        'b2<-b1',
        'q1<-null',
        'q2<-a1',
        'q2b<-a1',
      ]);
      expect((await chat.shown()).page).toEqual(['q1', 'a1', 'q2b']);
    });
  });

  it('saves edits and a delete that lock the same messages, one after the other', async () => {
    const rows: SeedRow[] = [...SIRI, ['q2', 'user', 'a1'], ['q2b', 'user', 'a1']];
    await withCommittedChat(rows, 'q2b', async (chat) => {
      // A search index entry is one row of the whole chat, which the first change locks.
      await database!.execute(
        `update public.retrieval_documents set status = 'indexed' where conversation_id = $1`,
        [chat.conversationId],
      );
      const change = async (name: string, role: string, extra: Record<string, unknown>) => ({
        id: chat.id(name),
        conversationId: chat.conversationId,
        role,
        content: `${name} changed`,
        baseVersion: await chat.version(name),
        ...extra,
      });
      const edits = [await change('q1', 'user', {}), await change('q2', 'user', {})];
      const deletion = await change('a1', 'assistant', { content: '', isDeleted: true });
      const push = async (messages: unknown[]) =>
        (
          await PUSH(
            new NextRequest('https://agiworkforce.com/api/chat/sync', {
              method: 'POST',
              body: JSON.stringify({ protocolVersion: SYNC_PROTOCOL_VERSION, messages }),
            }),
          )
        ).status;

      let edited: Promise<number> = Promise.resolve(0);
      scope.db = pausing(database!, /with input as materialized/, async () => {
        scope.db = database;
        edited = push(edits);
        await untilBlocked();
      });
      expect([await push([deletion]), await edited]).toEqual([200, 200]);
      expect(await chat.tree()).toEqual(['q1<-null', 'q2<-q1', 'q2b<-q1']);
      expect(await chat.answerDeleted()).toEqual(['q1']);
    });
  });

  it('continues an agent thread whose card was still being written', async () => {
    const userId = `qa-message-thread-${randomUUID()}`;
    await database!.execute('insert into public.profiles (id) values ($1) on conflict do nothing', [
      userId,
    ]);
    try {
      const agent = await createAgent(database!, userId, null, { name: 'Helper' });
      const { conversationId } = await getOrCreateAgentThread(database!, agent.id, userId);
      const threadScope = { conversationId, userId, organizationId: null };
      const save = (role: 'user' | 'assistant', content: string) =>
        persistConversationMessage({
          db: database!,
          scope: threadScope,
          message: { id: randomUUID(), role, content },
        });
      await save('user', 'q1');
      await save('assistant', 'a1');
      await save('user', 'q2');
      await database!.execute(
        `insert into public.cloud_agent_runs
           (user_id, conversation_id, request_id, origin_surface, work_mode, provider, model,
            agent_id, state)
         values ($1, $2, $3, 'web', 'chat', 'qa-provider', 'qa-model', $4, 'running')`,
        [userId, conversationId, `turn-${randomUUID()}`, agent.id],
      );

      let question: Promise<unknown> = Promise.resolve();
      await postAgentThreadCard(
        pausing(database!, /update web_messages set parent_id/, async () => {
          question = save('user', 'q3');
          await untilBlocked();
        }),
        {
          agentId: agent.id,
          userId,
          card: {
            kind: 'result',
            source: { type: 'run', runId: randomUUID() },
            title: 'card',
            summary: '',
            status: 'done',
            link: '/open/work/qa',
          },
        },
      );
      await question;

      scope.db = database;
      scope.userId = userId;
      const { conversations, messages } = await pulled();
      const path = pathOf(
        messages,
        conversations.find((row) => row.id === conversationId)?.active_leaf_message_id,
      );
      const contents = new Map(messages.map((row) => [row.id, row.content]));
      expect(path.map((id) => contents.get(id))).toEqual(['q1', 'a1', 'card', 'q2', 'q3']);
    } finally {
      await database!.execute('delete from public.web_conversations where user_id = $1', [userId]);
      await database!.execute('delete from public.profiles where id = $1', [userId]);
    }
  });
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('a spoken answer saved after a message typed meanwhile', () => {
  it.each([
    ['before', ['spokenA', 'typedA']],
    ['after', ['typedA', 'spokenA']],
  ])('hides nothing when it is saved %s the typed answer', async (_when, answers) => {
    await withChat(TWO_ANSWERS, 'a1b', async (chat) => {
      await chat.send('spokenQ', 'user', { parentId: chat.id('a1b') });
      await chat.send('typed', 'user', { parentId: chat.id('spokenQ') });
      for (const name of answers) {
        const question = name === 'typedA' ? 'typed' : 'spokenQ';
        await chat.send(name, 'assistant', { parentId: chat.id(question) });
      }
      const whole = ['q1', 'a1b', 'spokenQ', 'spokenA', 'typed', 'typedA'];
      expect(await chat.shown()).toEqual({ page: whole, pull: whole });
    });
  });
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('messages saved right after a bulk save', () => {
  // One transaction has one now(), so here every save comes before the times of the last are over.
  const batch = (from: number) =>
    Array.from({ length: 20 }, (_, index) => ({
      name: `m${from + index}`,
      role: index % 2 === 0 ? ('user' as const) : ('assistant' as const),
    }));
  const COPIED = [...batch(0), ...batch(20), ...batch(40)].map(({ name }) => name);
  const copy = async (chat: Chat) => {
    for (const from of [0, 20, 40]) await chat.bulk(batch(from));
  };

  it('stand in the order they were sent, before and after the chat gets versions', async () => {
    await withChat([], null, async (chat) => {
      await copy(chat);
      expect((await chat.shown()).page).toEqual(COPIED);
      await chat.send('next', 'user', { parentId: chat.id('m59') });
      expect((await chat.shown()).page).toEqual([...COPIED, 'next']);
    });
  });

  const ask = (chat: Chat) => chat.send('q', 'user');
  const pushed = (chat: Chat, name: string, role: string) =>
    chat.push([{ id: chat.id(name), role, content: name, baseVersion: '0' }]);
  it.each<[string, (chat: Chat) => Promise<unknown>, (chat: Chat) => Promise<unknown>]>([
    ['a page', ask, (chat) => chat.send('a', 'assistant')],
    ['the server', ask, (chat) => chat.answer('a', 'q')],
    ['a phone', (chat) => pushed(chat, 'q', 'user'), (chat) => pushed(chat, 'a', 'assistant')],
  ])('keep a question and its answer last, saved by %s', async (_way, question, answer) => {
    await withChat([], null, async (chat) => {
      await copy(chat);
      await question(chat);
      await answer(chat);
      expect((await chat.shown()).page).toEqual([...COPIED, 'q', 'a']);
    });
  });

  it('keep a question last after a push of several messages', async () => {
    await withChat([], null, async (chat) => {
      await chat.push(
        batch(0).map(({ name, role }) => ({
          id: chat.id(name),
          role,
          content: name,
          baseVersion: '0',
        })),
      );
      await ask(chat);
      expect((await chat.shown()).page).toEqual([...COPIED.slice(0, 20), 'q']);
    });
  });
});
