// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { ChatSyncPushResponseSchema, SYNC_PROTOCOL_VERSION } from '@agiworkforce/cloud-contracts';
import { afterAll, describe, expect, it, vi } from 'vitest';

type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');
type CorsModule = typeof import('@/lib/cors');
type GateModule = typeof import('@/lib/managed-compute-gate');
type QuotaModule = typeof import('@/lib/services/tier-unit-quota-service');
type GoogleUserDataModule = typeof import('@/lib/connectors/google-user-data');
type IndexArtifactsModule =
  typeof import('@/app/api/chat/conversations/[id]/messages/lib/index-artifacts');
type StoppedRunTurnModule = typeof import('@/app/api/llm/v1/chat/completions/lib/stopped-run-turn');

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
vi.mock(
  '@/app/api/chat/conversations/[id]/messages/lib/index-artifacts',
  async (importOriginal) => ({
    ...(await importOriginal<IndexArtifactsModule>()),
    scheduleArtifactIndexing: vi.fn(),
  }),
);
vi.mock('@/app/api/llm/v1/chat/completions/lib/stopped-run-turn', async (importOriginal) => ({
  ...(await importOriginal<StoppedRunTurnModule>()),
  recordStoppedRunAssistantTurn: vi.fn(async () => undefined),
}));

const { POST } = await import('../route');

class RollBack extends Error {}

const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;

afterAll(async () => {
  await database?.dispose();
});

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

interface TurnPush {
  conversationBase: string;
  messages: Array<{ id: string; role: 'user' | 'assistant'; content: string }>;
}

async function pushTurns(turns: (conversationId: string) => TurnPush[][]): Promise<unknown[]> {
  const responses: unknown[] = [];
  scope.userId = `qa-sync-own-conversation-${randomUUID()}`;
  await database!
    .transaction(async (tx) => {
      scope.db = joined(tx);
      const conversationId = randomUUID();
      let base = '0';
      for (const [turn] of turns(conversationId)) {
        const response = await POST(
          new NextRequest('https://agiworkforce.com/api/chat/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              protocolVersion: SYNC_PROTOCOL_VERSION,
              conversations: [{ id: conversationId, title: 'Say hi', baseVersion: base }],
              messages: turn!.messages.map((message) => ({
                ...message,
                conversationId,
                baseVersion: '0',
              })),
            }),
          }),
        );
        const parsed = ChatSyncPushResponseSchema.parse(await response.json());
        responses.push(parsed);
        base =
          parsed.applied.conversations.find((row) => row.id === conversationId)?.server_version ??
          base;
      }
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    })
    .finally(() => {
      scope.db = null;
    });
  return responses;
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('chat sync of a conversation and its new messages', () => {
  it('reports the conversation version after its own messages, so the next push is not a conflict', async () => {
    const responses = (await pushTurns(() => [
      [
        {
          conversationBase: '0',
          messages: [
            { id: randomUUID(), role: 'user', content: 'Say hi in one word.' },
            { id: randomUUID(), role: 'assistant', content: 'Hi' },
          ],
        },
      ],
      [
        {
          conversationBase: 'from-first',
          messages: [
            { id: randomUUID(), role: 'user', content: 'Say bye in one word.' },
            { id: randomUUID(), role: 'assistant', content: 'Bye' },
          ],
        },
      ],
    ])) as Array<{
      conflicts: { conversations: unknown[] };
      applied: { conversations: unknown[] };
    }>;

    expect(responses).toHaveLength(2);
    expect(responses[1]!.conflicts.conversations).toEqual([]);
    expect(responses[1]!.applied.conversations).toHaveLength(1);
  });
});
