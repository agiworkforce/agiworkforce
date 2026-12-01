import { beforeEach, describe, expect, it, vi } from 'vitest';

const CONVERSATION_ID = '11111111-1111-4111-8111-111111111111';
const MESSAGE_ID = '55555555-5555-4555-8555-555555555555';
const USER_ID = 'user-1';
const ORGANIZATION_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

type NeonChatModule = typeof import('@/lib/server/neon-chat');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type LoggerModule = typeof import('@/lib/logger');
type TierUnitQuotaServiceModule = typeof import('@/lib/services/tier-unit-quota-service');
type GenerateTitleModule = typeof import('../generate-title');
type IndexArtifactsModule = typeof import('../index-artifacts');

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  execute: vi.fn(),
  serviceExecute: vi.fn(),
}));

const db = {
  query: mocks.query,
  execute: mocks.execute,
  transaction: <T>(fn: (tx: unknown) => Promise<T>) => fn(db),
};

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-chat', async (importOriginal) => ({
  ...(await importOriginal<NeonChatModule>()),
  normalizeMessageMetadata: (value: unknown) => value,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => {
  const pool = {
    query: vi.fn(async () => []),
    execute: mocks.serviceExecute,
    transaction: <T>(fn: (tx: unknown) => Promise<T>) => fn(pool),
  };
  return {
    ...(await importOriginal<NeonDbModule>()),
    getNeonDb: () => pool,
  };
});
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/services/tier-unit-quota-service', async (importOriginal) => ({
  ...(await importOriginal<TierUnitQuotaServiceModule>()),
  assertFreeDailyAllowance: vi.fn(async () => undefined),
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
const { scheduleConversationTitleGeneration } = await import('../generate-title');

const scope = { conversationId: CONVERSATION_ID, userId: USER_ID, organizationId: ORGANIZATION_ID };
const TITLE_STATEMENT = /update web_conversations\s+set title = \$1/;

function savedRow() {
  return {
    id: MESSAGE_ID,
    parent_id: null,
    role: 'user',
    content: 'Remember that I prefer metric units',
    model: null,
    provider: null,
    input_tokens: 0,
    output_tokens: 0,
    created_at: '2026-11-30T00:00:00.000Z',
    metadata: {},
  };
}

async function sendFirstMessage() {
  mocks.query
    .mockResolvedValueOnce([
      { id: CONVERSATION_ID, model: null, active_leaf_message_id: null, is_temporary: false },
    ])
    .mockResolvedValueOnce([savedRow()]);
  await persistConversationMessage({
    db: db as never,
    scope,
    message: {
      id: MESSAGE_ID,
      role: 'user',
      content: 'Remember that I prefer metric units',
      metadata: {},
    },
  });
}

function titleStatement(): string | undefined {
  return mocks.execute.mock.calls
    .map(([sql]) => String(sql))
    .find((sql) => TITLE_STATEMENT.test(sql));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.query.mockReset();
  mocks.execute.mockResolvedValue(1);
  mocks.serviceExecute.mockResolvedValue(1);
});

describe('the title a first message gives its conversation', () => {
  it('is written from the message for an ordinary chat, then refined in the background', async () => {
    await sendFirstMessage();

    expect(titleStatement()).toBeDefined();
    expect(scheduleConversationTitleGeneration).toHaveBeenCalledTimes(1);
  });

  // An agent's home thread is named for the agent. A statement that also matches
  // the thread row is how the database refuses to retitle it, so the refinement
  // that follows a successful retitle is never scheduled for it either.
  it('never retitles the home thread of an agent', async () => {
    await sendFirstMessage();

    const sql = titleStatement() ?? '';
    expect(sql).toMatch(
      /not exists \(\s*select 1\s*from user_agent_threads home\s*where home\.conversation_id = \$2\s*\)/,
    );
  });

  it('schedules no refinement when the database retitled nothing', async () => {
    mocks.execute.mockImplementation(async (sql: string) => (TITLE_STATEMENT.test(sql) ? 0 : 1));

    await sendFirstMessage();

    expect(scheduleConversationTitleGeneration).not.toHaveBeenCalled();
  });
});
