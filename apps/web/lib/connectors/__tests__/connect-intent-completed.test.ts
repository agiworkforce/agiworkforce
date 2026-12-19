import { beforeEach, describe, expect, it, vi } from 'vitest';

type LoggerModule = typeof import('@/lib/logger');
type NeonDbModule = typeof import('@/lib/server/neon-db');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const mockQuery = vi.fn();
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({ query: (...a: unknown[]) => mockQuery(...a), execute: vi.fn() }),
}));

import { spendCompletedConnectIntent } from '../oauth-store';

const NONCE = '0f'.repeat(16);
const OTHER = 'aa'.repeat(16);
const CONSUMED_AT = '2026-12-07T10:00:00.000Z';

beforeEach(() => {
  mockQuery.mockReset();
});

describe('spendCompletedConnectIntent', () => {
  it('is true once when this user’s consumed authorization carried the nonce and a newer grant exists', async () => {
    mockQuery
      .mockResolvedValueOnce([
        { id: 'auth-1', return_path: `/chat/c1?connect_intent=${NONCE}`, consumed_at: CONSUMED_AT },
      ])
      .mockResolvedValueOnce([{ id: 'grant-1' }])
      .mockResolvedValueOnce([{ id: 'auth-1' }]);

    await expect(spendCompletedConnectIntent('user-1', 'notion', NONCE)).resolves.toBe(true);

    const [authorizationSql, authorizationParams] = mockQuery.mock.calls[0]!;
    expect(authorizationSql).toContain('user_id = $1');
    expect(authorizationSql).toContain('connector_id = $2');
    expect(authorizationSql).toContain('consumed_at is not null');
    expect(authorizationParams).toEqual(['user-1', 'notion']);
    const [grantSql, grantParams] = mockQuery.mock.calls[1]!;
    expect(grantSql).toContain('revoked_at is null');
    expect(grantSql).toContain('connected_at >= $3');
    expect(grantParams).toEqual(['user-1', 'notion', CONSUMED_AT]);
    const [spendSql, spendParams] = mockQuery.mock.calls[2]!;
    expect(spendSql).toContain('delete from public.connector_oauth_authorizations');
    expect(spendParams).toEqual(['auth-1', 'user-1', 'notion']);
  });

  it('is false when a concurrent ask already spent the nonce', async () => {
    mockQuery
      .mockResolvedValueOnce([
        { id: 'auth-1', return_path: `/chat/c1?connect_intent=${NONCE}`, consumed_at: CONSUMED_AT },
      ])
      .mockResolvedValueOnce([{ id: 'grant-1' }])
      .mockResolvedValueOnce([]);
    await expect(spendCompletedConnectIntent('user-1', 'notion', NONCE)).resolves.toBe(false);
  });

  it('is false when no consumed authorization carries this nonce, as after a Settings connect', async () => {
    mockQuery.mockResolvedValueOnce([
      { id: 'auth-0', return_path: '/settings/connectors', consumed_at: CONSUMED_AT },
      { id: 'auth-2', return_path: `/chat/c1?connect_intent=${OTHER}`, consumed_at: CONSUMED_AT },
    ]);

    await expect(spendCompletedConnectIntent('user-1', 'notion', NONCE)).resolves.toBe(false);
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });

  it('is false when the authorization was consumed but no grant was written after it', async () => {
    mockQuery
      .mockResolvedValueOnce([
        { id: 'auth-1', return_path: `/chat/c1?connect_intent=${NONCE}`, consumed_at: CONSUMED_AT },
      ])
      .mockResolvedValueOnce([]);

    await expect(spendCompletedConnectIntent('user-1', 'notion', NONCE)).resolves.toBe(false);
  });
});
