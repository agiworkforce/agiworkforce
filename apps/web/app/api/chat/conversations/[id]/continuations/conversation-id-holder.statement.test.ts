import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({ query: vi.fn() }));

type NeonDbOriginalModule = typeof import('@/lib/server/neon-db');
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbOriginalModule>()),
  getNeonDb: vi.fn(() => ({ query: (...args: unknown[]) => mocks.query(...args) })),
}));

import {
  accountHoldsConversationId,
  anotherAccountHoldsConversationId,
} from '@/lib/server/conversation-id-holder';

/**
 * CHAT-CONTINUATION-FOREIGN-ID-SPEND-01: the route mocks this module, so nothing else reads the
 * statement. It runs on the service connection and sees other accounts' rows, which is why the
 * operator, the column and the parameter order are the whole of its meaning. These tests pin the
 * statement text and its parameters; they do not execute it against Postgres.
 */
const normalised = (): string =>
  (mocks.query.mock.calls[0]![0] as string).replace(/\s+/gu, ' ').trim();

beforeEach(() => {
  vi.clearAllMocks();
});

describe('anotherAccountHoldsConversationId', () => {
  it('asks whether a row with this id belongs to any account other than the caller', async () => {
    mocks.query.mockResolvedValueOnce([{ held: true }]);

    await expect(anotherAccountHoldsConversationId('user-1', 'conv-1')).resolves.toBe(true);

    expect(normalised()).toContain('from web_conversations where id = $1 and user_id <> $2');
    expect(mocks.query.mock.calls[0]![1]).toEqual(['conv-1', 'user-1']);
  });

  it.each([[[{ held: false }]], [[]]])('answers false for %j', async (rows) => {
    mocks.query.mockResolvedValueOnce(rows);
    await expect(anotherAccountHoldsConversationId('user-1', 'conv-1')).resolves.toBe(false);
  });

  it('returns a flag only, never a row', async () => {
    mocks.query.mockResolvedValueOnce([{ held: true, user_id: 'someone-else', title: 'secret' }]);
    await expect(anotherAccountHoldsConversationId('user-1', 'conv-1')).resolves.toBe(true);
    expect(normalised()).toMatch(/^select exists \(/u);
  });
});

describe('accountHoldsConversationId', () => {
  it('asks only about the caller, so the two probes cannot be swapped', async () => {
    mocks.query.mockResolvedValueOnce([{ held: true }]);

    await expect(accountHoldsConversationId('user-1', 'conv-1')).resolves.toBe(true);

    expect(normalised()).toContain('from web_conversations where id = $1 and user_id = $2');
    expect(normalised()).not.toContain('<>');
    expect(mocks.query.mock.calls[0]![1]).toEqual(['conv-1', 'user-1']);
  });
});
