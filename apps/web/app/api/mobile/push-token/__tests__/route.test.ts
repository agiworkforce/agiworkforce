import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockRegister, mockRelease, mockSessionLink, scopedDb, ownerDb } = vi.hoisted(() => ({
  mockRegister: vi.fn(),
  mockRelease: vi.fn(),
  mockSessionLink: vi.fn(),
  scopedDb: { name: 'scoped' },
  ownerDb: { name: 'owner' },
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

vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: vi.fn(() => ownerDb),
}));

vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => ({ db: scopedDb, userId: 'user-1', organizationId: null })),
}));

vi.mock('@/lib/server/device-credential-link', () => ({
  resolveDeviceCredentialLink: mockSessionLink,
}));

vi.mock('@/lib/server/mobile-push-registration', () => ({
  registerMobilePushDevice: mockRegister,
  releaseMobilePushDevice: mockRelease,
}));

import { POST, DELETE } from '../route';
import { getUserScopedDb } from '@/lib/server/rls-db';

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

beforeEach(() => {
  vi.clearAllMocks();
  mockSessionLink.mockResolvedValue({ credentialFamilyId: null, identitySessionId: 'sess_1' });
  mockRegister.mockResolvedValue('registered');
  mockRelease.mockResolvedValue(undefined);
});

describe('POST /api/mobile/push-token', () => {
  it('registers the token over the owner connection under the request session', async () => {
    const res = await POST(
      makePostRequest({
        deviceId: DEVICE_ID,
        pushToken: 'ExponentPushToken[abc]',
        platform: 'ios',
      }),
    );

    expect(res.status).toBe(200);
    expect(((await res.json()) as Record<string, unknown>)['success']).toBe(true);
    expect(getUserScopedDb).toHaveBeenCalledWith(expect.any(Request), {
      resolveOrganization: false,
    });
    expect(mockRegister).toHaveBeenCalledWith(ownerDb, {
      deviceId: DEVICE_ID,
      userId: 'user-1',
      identitySessionId: 'sess_1',
      pushToken: 'ExponentPushToken[abc]',
      platform: 'ios',
      name: null,
      preferencesJson: null,
    });
  });

  it('stores the delivery preferences the phone sends with its token', async () => {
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
    const [, registration] = mockRegister.mock.calls[0]!;
    expect(JSON.parse(String(registration.preferencesJson))).toEqual(preferences);
  });

  it('refuses with 409 a registration whose session already signed out on this phone', async () => {
    mockRegister.mockResolvedValueOnce('ended');

    const res = await POST(
      makePostRequest({ deviceId: DEVICE_ID, pushToken: 'ExponentPushToken[abc]' }),
    );

    expect(res.status).toBe(409);
  });

  it('rejects a device another account holds with a different push token', async () => {
    mockRegister.mockResolvedValueOnce('foreign');

    const res = await POST(
      makePostRequest({ deviceId: DEVICE_ID, pushToken: 'ExponentPushToken[abc]' }),
    );

    expect(res.status).toBe(403);
  });

  it('registers nothing for a caller without a sign-in session', async () => {
    mockSessionLink.mockResolvedValueOnce({ credentialFamilyId: null, identitySessionId: null });

    const res = await POST(
      makePostRequest({ deviceId: DEVICE_ID, pushToken: 'ExponentPushToken[abc]' }),
    );

    expect(res.status).toBe(403);
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it('returns 500 without detail when the registration fails', async () => {
    mockRegister.mockRejectedValueOnce(new Error('connection reset'));

    const res = await POST(
      makePostRequest({ deviceId: DEVICE_ID, pushToken: 'ExponentPushToken[abc]' }),
    );

    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain('connection reset');
  });

  it('returns 400 on an invalid payload', async () => {
    const res = await POST(makePostRequest({ deviceId: 'not-a-uuid', pushToken: 'x' }));
    expect(res.status).toBe(400);
    expect(mockRegister).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/mobile/push-token', () => {
  it('clears the push token on the caller’s own scoped connection', async () => {
    const res = await DELETE(makeDeleteRequest(DEVICE_ID));

    expect(res.status).toBe(200);
    expect(((await res.json()) as Record<string, unknown>)['success']).toBe(true);
    expect(mockRelease).toHaveBeenCalledWith(scopedDb, {
      kind: 'token',
      deviceId: DEVICE_ID,
      userId: 'user-1',
    });
    expect(mockSessionLink).not.toHaveBeenCalled();
  });

  it('gives the phone back without ending the session when an account switches away', async () => {
    const res = await DELETE(makeDeleteRequest(DEVICE_ID, 'device'));

    expect(res.status).toBe(200);
    expect(mockRelease).toHaveBeenCalledWith(scopedDb, {
      kind: 'device',
      deviceId: DEVICE_ID,
      userId: 'user-1',
    });
  });

  it('ends the request session’s registration on a sign-out release', async () => {
    const res = await DELETE(makeDeleteRequest(DEVICE_ID, 'session'));

    expect(res.status).toBe(200);
    expect(mockRelease).toHaveBeenCalledWith(scopedDb, {
      kind: 'session',
      deviceId: DEVICE_ID,
      userId: 'user-1',
      identitySessionId: 'sess_1',
    });
  });

  it('refuses a sign-out release that carries no sign-in session', async () => {
    mockSessionLink.mockResolvedValueOnce({ credentialFamilyId: null, identitySessionId: null });

    const res = await DELETE(makeDeleteRequest(DEVICE_ID, 'session'));

    expect(res.status).toBe(403);
    expect(mockRelease).not.toHaveBeenCalled();
  });

  it('rejects a release value it does not know', async () => {
    const res = await DELETE(makeDeleteRequest(DEVICE_ID, 'everything'));

    expect(res.status).toBe(400);
    expect(mockRelease).not.toHaveBeenCalled();
  });

  it('returns 400 when deviceId is missing', async () => {
    const res = await DELETE(makeDeleteRequest());
    expect(res.status).toBe(400);
  });

  it('returns 400 when deviceId is not a valid UUID', async () => {
    const res = await DELETE(makeDeleteRequest('not-a-uuid'));
    expect(res.status).toBe(400);
  });
});
