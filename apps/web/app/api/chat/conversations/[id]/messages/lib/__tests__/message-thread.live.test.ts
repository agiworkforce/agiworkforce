// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  ChatSyncPullResponseSchema,
  ChatSyncPushResponseSchema,
  SYNC_PROTOCOL_VERSION,
} from '@agiworkforce/cloud-contracts';
import { afterAll, describe, expect, it, vi } from 'vitest';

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
vi.mock('../resolve-source-urls', () => ({
  resolveSavedMessageSourceUrls: async (metadata: Record<string, unknown>) => metadata,
}));

const { persistConversationMessage } = await import('../persist-message');
const { DELETE, PATCH } = await import('../../[messageId]/route');
const { POST: POST_BULK } = await import('../../bulk/route');
const { GET } = await import('../../../route');
const { GET: PULL, POST: PUSH } = await import('@/app/api/chat/sync/route');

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
    extra?: { parentId?: string | null; replacesMessageIds?: string[] },
  ) => Promise<void>;
  remove: (name: string, subtree?: boolean) => Promise<string | null | undefined>;
  push: (messages: Array<Record<string, unknown>>) => Promise<Map<string, string>>;
}

/** Runs one chat against the migrated schema and takes every row of it back afterwards. */
async function withChat(
  rows: SeedRow[],
  leaf: string | null,
  run: (chat: Chat) => Promise<void>,
): Promise<void> {
  await database!
    .transaction(async (tx) => {
      scope.db = joined(tx);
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
            db: joined(tx),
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
          return body.activeLeafMessageId === undefined
            ? undefined
            : nameOf(body.activeLeafMessageId);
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
      });
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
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
  const pulledLeaf = async (chat: Chat): Promise<string | null | undefined> => {
    const pull = await PULL(new NextRequest('https://agiworkforce.com/api/chat/sync?since=0'));
    return ChatSyncPullResponseSchema.parse(await pull.json()).conversations.find(
      (conversation) => conversation.id === chat.conversationId,
    )?.active_leaf_message_id;
  };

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
