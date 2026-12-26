// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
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
const { DELETE } = await import('../../[messageId]/route');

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

type SeedRow = [name: string, role: 'user' | 'assistant', parent: string | null];

interface Chat {
  conversationId: string;
  id: (name: string) => string;
  answerDeleted: () => Promise<string[]>;
  send: (
    name: string,
    role: 'user' | 'assistant',
    extra?: { parentId?: string | null; replacesMessageIds?: string[] },
  ) => Promise<void>;
  remove: (name: string, subtree?: boolean) => Promise<string | null | undefined>;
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
      for (const [index, [name, role, parent]] of rows.entries()) {
        await tx.execute(
          `insert into public.web_messages (id, conversation_id, role, content, parent_id, created_at)
           values ($1, $2, $3, $4, $5, $6)`,
          [
            id(name),
            conversationId,
            role,
            name,
            parent === null ? null : id(parent),
            new Date(FIRST_TURN_AT + index * 60_000).toISOString(),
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
        answerDeleted: async () =>
          (
            await tx.query<{ id: string }>(
              `select id from public.web_messages
                where conversation_id = $1 and metadata ->> 'answerDeleted' = 'true'
                order by created_at`,
              [conversationId],
            )
          ).map((row) => nameOf(row.id) ?? ''),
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
const TWO_ANSWERS: SeedRow[] = [...SIRI, ['a1b', 'assistant', 'q1'], ['q2', 'user', 'a1b']];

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

  it('forgets it when the question is asked again', async () => {
    await withChat(LINEAR, null, async (chat) => {
      await chat.remove('a2');
      await chat.send('q2', 'user');
      expect(await chat.answerDeleted()).toEqual([]);
    });
  });
});
