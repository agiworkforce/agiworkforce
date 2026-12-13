import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockRequireCurrentUserId, mockNeonQuery } = vi.hoisted(() => ({
  mockRequireCurrentUserId: vi.fn(),
  mockNeonQuery: vi.fn(),
}));

vi.mock('@/lib/rate-limit', () => ({
  withRateLimit: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/lib/csrf', () => ({
  requireCsrfToken: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/lib/server/neon-chat', () => ({
  requireCurrentUserId: mockRequireCurrentUserId,
}));

vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: vi.fn(() => ({
    query: (...args: unknown[]) => mockNeonQuery(...args),
  })),
}));

vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => ({
    db: { query: (...args: unknown[]) => mockNeonQuery(...args) },
    userId: await mockRequireCurrentUserId(),
    organizationId: null,
  })),
}));

import { POST, DELETE } from '../route';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { getNeonDb } from '@/lib/server/neon-db';

const DEVICE_ID = '11111111-1111-4111-8111-111111111111';

function makePostRequest(body: unknown) {
  return new Request('http://localhost:3000/api/mobile/push-token', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }) as never;
}

function makeDeleteRequest(deviceId?: string, release?: string) {
  const url = new URL('http://localhost:3000/api/mobile/push-token');
  if (deviceId) url.searchParams.set('deviceId', deviceId);
  if (release) url.searchParams.set('release', release);
  return new Request(url, { method: 'DELETE' }) as never;
}

describe('POST /api/mobile/push-token', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireCurrentUserId.mockResolvedValue('user-1');
  });

  it('upserts the device row for the current user', async () => {
    mockNeonQuery.mockResolvedValue([]);

    const res = await POST(
      makePostRequest({
        deviceId: DEVICE_ID,
        pushToken: 'ExponentPushToken[abc]',
        platform: 'ios',
      }),
    );

    expect(res.status).toBe(200);
    expect(getUserScopedDb).toHaveBeenCalledWith(expect.any(Request), {
      resolveOrganization: false,
    });
    const body = (await res.json()) as Record<string, unknown>;
    expect(body['success']).toBe(true);
  });

  it('stores the delivery preferences the phone sends with its token', async () => {
    mockNeonQuery.mockResolvedValue([]);
    const preferences = {
      version: 1,
      timezone: 'UTC',
      categories: { approvals: true },
      eventTypes: { task_completed: false },
      quietHours: {
        enabled: false,
        days: [],
        startTime: '22:00',
        endTime: '07:00',
        timezone: 'UTC',
      },
    };

    const res = await POST(
      makePostRequest({ deviceId: DEVICE_ID, pushToken: 'ExponentPushToken[abc]', preferences }),
    );

    expect(res.status).toBe(200);
    const [sql, params] = mockNeonQuery.mock.calls.at(-1)!;
    expect(String(sql)).toContain('push_preferences');
    expect(JSON.parse(String((params as unknown[])[5]))).toEqual(preferences);
  });

  it('rejects a device another account holds with a different push token', async () => {
    mockNeonQuery.mockResolvedValueOnce([
      { user_id: 'someone-else', push_token: 'ExponentPushToken[theirs]' },
    ]);

    const res = await POST(
      makePostRequest({ deviceId: DEVICE_ID, pushToken: 'ExponentPushToken[abc]' }),
    );

    expect(res.status).toBe(403);
    expect(mockNeonQuery).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['signed out and its token was cleared', null],
    ['never released its row and still holds this phone token', 'ExponentPushToken[abc]'],
  ])(
    'takes over the row of an earlier account on this phone that %s',
    async (_label, heldToken) => {
      mockNeonQuery
        .mockResolvedValueOnce([{ user_id: 'earlier-account', push_token: heldToken }])
        .mockResolvedValue([]);

      const res = await POST(
        makePostRequest({ deviceId: DEVICE_ID, pushToken: 'ExponentPushToken[abc]' }),
      );

      expect(res.status).toBe(200);
      const statements = mockNeonQuery.mock.calls.map(([sql, params]) => ({
        sql: String(sql).replace(/\s+/g, ' ').trim(),
        params,
      }));
      expect(statements[1]).toEqual({
        sql: expect.stringMatching(
          /^delete from public\.mobile_devices where id = \$1 and user_id = \$2/,
        ),
        params: [DEVICE_ID, 'earlier-account', 'ExponentPushToken[abc]'],
      });
      expect(statements[2]).toEqual({
        sql: expect.stringMatching(
          /set push_token = null.*where push_token = \$1 and user_id <> \$2/,
        ),
        params: ['ExponentPushToken[abc]', 'user-1'],
      });
      expect(statements[3]?.sql).toMatch(/^insert into public\.mobile_devices/);
    },
  );

  it('clears this phone token from every other account before registering it', async () => {
    mockNeonQuery.mockResolvedValue([]);

    await POST(makePostRequest({ deviceId: DEVICE_ID, pushToken: 'ExponentPushToken[abc]' }));

    const [sql, params] = mockNeonQuery.mock.calls[1]!;
    expect(String(sql)).toMatch(/where push_token = \$1 and user_id <> \$2/);
    expect(params).toEqual(['ExponentPushToken[abc]', 'user-1']);
  });

  it('returns 400 on an invalid payload', async () => {
    const res = await POST(makePostRequest({ deviceId: 'not-a-uuid', pushToken: 'x' }));
    expect(res.status).toBe(400);
  });
});

describe('DELETE /api/mobile/push-token', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireCurrentUserId.mockResolvedValue('user-1');
  });

  it('clears the push token for the current user’s device', async () => {
    mockNeonQuery.mockResolvedValueOnce([]);

    const res = await DELETE(makeDeleteRequest(DEVICE_ID));

    expect(res.status).toBe(200);
    expect(getUserScopedDb).toHaveBeenCalledWith(expect.any(Request), {
      resolveOrganization: false,
    });
    const body = (await res.json()) as Record<string, unknown>;
    expect(body['success']).toBe(true);

    expect(mockNeonQuery).toHaveBeenCalledWith(expect.stringContaining('set push_token = null'), [
      DEVICE_ID,
      'user-1',
    ]);
  });

  it('releases the caller’s own device row on its own scoped connection', async () => {
    mockNeonQuery.mockResolvedValueOnce([]);

    const res = await DELETE(makeDeleteRequest(DEVICE_ID, 'device'));

    expect(res.status).toBe(200);
    expect(getNeonDb).not.toHaveBeenCalled();
    expect(mockNeonQuery).toHaveBeenCalledTimes(1);
    const [sql, params] = mockNeonQuery.mock.calls[0]!;
    expect(String(sql)).toMatch(
      /delete from public\.mobile_devices\s+where id = \$1 and user_id = \$2/,
    );
    expect(params).toEqual([DEVICE_ID, 'user-1']);
  });

  it('rejects a release value it does not know', async () => {
    const res = await DELETE(makeDeleteRequest(DEVICE_ID, 'everything'));

    expect(res.status).toBe(400);
    expect(mockNeonQuery).not.toHaveBeenCalled();
  });

  it('returns 400 when deviceId is missing', async () => {
    const res = await DELETE(makeDeleteRequest());
    expect(res.status).toBe(400);
  });

  it('returns 400 when deviceId is not a valid UUID', async () => {
    const res = await DELETE(makeDeleteRequest('not-a-uuid'));
    expect(res.status).toBe(400);
  });

  it('does not throw for a device owned by a different user (fire-and-forget contract)', async () => {
    mockNeonQuery.mockResolvedValueOnce([]);

    const res = await DELETE(makeDeleteRequest(DEVICE_ID));

    expect(res.status).toBe(200);
  });
});
