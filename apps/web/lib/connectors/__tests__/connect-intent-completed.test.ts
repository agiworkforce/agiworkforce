import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const mockQuery = vi.fn();
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({ query: (...a: unknown[]) => mockQuery(...a), execute: vi.fn() }),
}));

import { connectIntentCompleted } from '../oauth-store';

const NONCE = '0f'.repeat(16);
const OTHER = 'aa'.repeat(16);
const CONSUMED_AT = '2026-12-07T10:00:00.000Z';

beforeEach(() => {
  mockQuery.mockReset();
});

describe('connectIntentCompleted', () => {
  it('is true when this user’s consumed authorization carried the nonce and a newer grant exists', async () => {
    mockQuery
      .mockResolvedValueOnce([
        { return_path: `/chat/c1?connect_intent=${NONCE}`, consumed_at: CONSUMED_AT },
      ])
      .mockResolvedValueOnce([{ id: 'grant-1' }]);

    await expect(connectIntentCompleted('user-1', 'notion', NONCE)).resolves.toBe(true);

    const [authorizationSql, authorizationParams] = mockQuery.mock.calls[0]!;
    expect(authorizationSql).toContain('user_id = $1');
    expect(authorizationSql).toContain('connector_id = $2');
    expect(authorizationSql).toContain('consumed_at is not null');
    expect(authorizationParams).toEqual(['user-1', 'notion']);
    const [grantSql, grantParams] = mockQuery.mock.calls[1]!;
    expect(grantSql).toContain('revoked_at is null');
    expect(grantSql).toContain('connected_at >= $3');
    expect(grantParams).toEqual(['user-1', 'notion', CONSUMED_AT]);
  });

  it('is false when no consumed authorization carries this nonce, as after a Settings connect', async () => {
    mockQuery.mockResolvedValueOnce([
      { return_path: '/settings/connectors', consumed_at: CONSUMED_AT },
      { return_path: `/chat/c1?connect_intent=${OTHER}`, consumed_at: CONSUMED_AT },
    ]);

    await expect(connectIntentCompleted('user-1', 'notion', NONCE)).resolves.toBe(false);
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });

  it('is false when the authorization was consumed but no grant was written after it', async () => {
    mockQuery
      .mockResolvedValueOnce([
        { return_path: `/chat/c1?connect_intent=${NONCE}`, consumed_at: CONSUMED_AT },
      ])
      .mockResolvedValueOnce([]);

    await expect(connectIntentCompleted('user-1', 'notion', NONCE)).resolves.toBe(false);
  });
});
