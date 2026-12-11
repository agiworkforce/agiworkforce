import { beforeEach, describe, expect, it, vi } from 'vitest';
type RlsDbModule = typeof import('@/lib/server/rls-db');
type LoggerModule = typeof import('@/lib/logger');

vi.mock('server-only', () => ({}));

const rls = vi.hoisted(() => ({ getCurrentUserRlsDb: vi.fn() }));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  ...rls,
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { warn: vi.fn() },
}));

import { conversationMetadata } from '../conversation-title';

const ID = '3f0b6b84-6a5e-4c52-9d0e-7a4a2f7c9a11';

function metadataTitle(result: Awaited<ReturnType<typeof conversationMetadata>>): string {
  const title = result.title;
  return typeof title === 'object' && title !== null && 'absolute' in title
    ? title.absolute
    : String(title);
}

function readsConversation(rows: { title: string | null }[]) {
  rls.getCurrentUserRlsDb.mockResolvedValue({
    userId: 'user-1',
    db: { query: vi.fn().mockResolvedValue(rows) },
  });
}

beforeEach(() => {
  rls.getCurrentUserRlsDb.mockReset();
});

describe('conversationMetadata', () => {
  it('names the conversation in the tab once its title is read', async () => {
    readsConversation([{ title: 'Quarterly plan' }]);
    expect(metadataTitle(await conversationMetadata(Promise.resolve({ sessionId: ID })))).toBe(
      'Quarterly plan · AGI',
    );
  });

  it('calls a conversation with no title yet a new chat', async () => {
    readsConversation([{ title: null }]);
    expect(metadataTitle(await conversationMetadata(Promise.resolve({ sessionId: ID })))).toBe(
      'New chat · AGI',
    );
  });

  it.each([
    ['not found', () => readsConversation([])],
    [
      'no session',
      () =>
        rls.getCurrentUserRlsDb.mockImplementation(async () => {
          throw new Error('no session');
        }),
    ],
  ])('keeps the neutral product title when the conversation is %s', async (_label, arrange) => {
    arrange();
    expect(metadataTitle(await conversationMetadata(Promise.resolve({ sessionId: ID })))).toBe(
      'AGI',
    );
  });
});
