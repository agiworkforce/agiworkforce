import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { DEVICE_HEARTBEAT_INTERVAL_MS } from '@agiworkforce/cloud-contracts';
import { IdentityRequestRejectedError } from '@agiworkforce/identity';

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  getUserScopedDb: vi.fn(),
  verifyDeveloperTokenSignature: vi.fn(),
  verifyIdentitySessionToken: vi.fn(),
  getRequestIdentity: vi.fn(),
  getSession: vi.fn(),
  requireCsrfToken: vi.fn(async () => null),
  notifyNewDeviceRegistered: vi.fn(async (..._args: unknown[]) => undefined),
}));

vi.mock('@/lib/services/account-activity-notifications', () => ({
  notifyNewDeviceRegistered: (...args: unknown[]) => mocks.notifyNewDeviceRegistered(...args),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: mocks.requireCsrfToken }));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: (...args: unknown[]) => mocks.getUserScopedDb(...args),
}));
vi.mock('@/lib/server/developer-token', () => ({
  verifyDeveloperTokenSignature: (...args: unknown[]) =>
    mocks.verifyDeveloperTokenSignature(...args),
}));
vi.mock('@/lib/server/identity', () => ({
  getIdentityAuthorizedParties: vi.fn(() => []),
  verifyIdentitySessionToken: (...args: unknown[]) => mocks.verifyIdentitySessionToken(...args),
  getRequestIdentity: (...args: unknown[]) => mocks.getRequestIdentity(...args),
  getIdentityProvider: () => ({ name: 'clerk', getSession: mocks.getSession }),
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

import { POST } from './route';

const DEVICE_ID = '11111111-2222-4333-8444-555555555555';
const WORKSPACE_ID = '33333333-4444-4555-8666-777777777777';

function heartbeat(body: unknown, authorization?: string) {
  return new NextRequest('http://localhost:3000/api/devices/heartbeat', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(authorization ? { authorization } : {}),
    },
    body: JSON.stringify(body),
  });
}

const CLI_BODY = {
  surface: 'cli',
  installId: 'cli-install-0001',
  name: 'build-box',
  os: 'linux',
  osVersion: '6.8.0',
  architecture: 'x64',
  appVersion: '0.9.2',
  capabilities: { browser: false, computerUse: false, localModels: true, localMcp: true },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.query.mockResolvedValue([{ id: DEVICE_ID }]);
  mocks.getUserScopedDb.mockResolvedValue({
    db: { query: mocks.query },
    userId: 'user-1',
    organizationId: WORKSPACE_ID,
  });
  mocks.verifyDeveloperTokenSignature.mockReturnValue(null);
  mocks.verifyIdentitySessionToken.mockResolvedValue(null);
  mocks.getRequestIdentity.mockResolvedValue({ sessionId: null });
});

describe('POST /api/devices/heartbeat', () => {
  it('records the install under the caller, its workspace and the credential family it holds', async () => {
    mocks.verifyDeveloperTokenSignature.mockReturnValue({
      userId: 'user-1',
      sessionFamilyId: 'family-7',
      jti: 'j',
      exp: 1,
    });

    const response = await POST(heartbeat(CLI_BODY, 'Bearer developer-token-value'));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      deviceId: DEVICE_ID,
      nextHeartbeatInMs: DEVICE_HEARTBEAT_INTERVAL_MS,
    });
    const [sql, values] = mocks.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('on conflict (user_id, surface, install_id) do update');
    expect(sql).toContain('last_seen_at = now()');
    expect(values).toEqual([
      'user-1',
      WORKSPACE_ID,
      'cli',
      'cli-install-0001',
      'build-box',
      'linux',
      '6.8.0',
      'x64',
      '0.9.2',
      null,
      false,
      false,
      true,
      true,
      false,
      'family-7',
      null,
      null,
      null,
      false,
    ]);
  });

  it('tells the account the first time an install reports in, and never again', async () => {
    mocks.query.mockResolvedValue([{ id: DEVICE_ID, first_seen: true }]);
    await POST(heartbeat(CLI_BODY));
    expect(mocks.notifyNewDeviceRegistered).toHaveBeenCalledWith(expect.anything(), {
      userId: 'user-1',
      deviceId: DEVICE_ID,
      surface: 'cli',
      name: 'build-box',
      os: 'linux',
    });

    mocks.notifyNewDeviceRegistered.mockClear();
    mocks.query.mockResolvedValue([{ id: DEVICE_ID, first_seen: false }]);
    await POST(heartbeat(CLI_BODY));
    expect(mocks.notifyNewDeviceRegistered).not.toHaveBeenCalled();
  });

  it('asks the upsert whether this install is new, rather than guessing', async () => {
    await POST(heartbeat(CLI_BODY));
    expect(mocks.query.mock.calls[0]?.[0] as string).toContain(
      'returning id, (xmax = 0) as first_seen',
    );
  });

  it('links a cookie-signed shell to the identity session it runs under', async () => {
    mocks.getRequestIdentity.mockResolvedValue({ sessionId: 'sess_shell' });

    const response = await POST(
      heartbeat({
        surface: 'desktop',
        installId: 'desktop-install-01',
        os: 'macos',
        architecture: 'arm64',
        shell: 'electron',
        capabilities: { remoteControl: true },
      }),
    );

    expect(response.status).toBe(200);
    const values = mocks.query.mock.calls[0]?.[1] as unknown[];
    expect(values[9]).toBe('electron');
    expect(values[14]).toBe(true);
    expect(values[15]).toBeNull();
    expect(values[16]).toBe('sess_shell');
  });

  describe('a desktop already registered to another sign-in', () => {
    const DESKTOP_BODY = {
      surface: 'desktop',
      installId: 'desktop-install-01',
      os: 'macos',
      capabilities: { remoteControl: false },
    };

    /** The upsert refuses the row until it is told which recorded sign-in has ended. */
    function heldBy(identitySessionId: string) {
      mocks.query.mockImplementation(async (sql: string, params: unknown[]) => {
        if (!sql.includes('insert into')) {
          return [
            {
              credential_family_id: null,
              identity_session_id: identitySessionId,
              live_credential: null,
            },
          ];
        }
        return params[18] === identitySessionId && params[19] === true
          ? [{ id: DEVICE_ID, first_seen: false }]
          : [];
      });
    }

    beforeEach(() => {
      heldBy('sess_mac');
      mocks.getRequestIdentity.mockResolvedValue({ sessionId: 'sess_other' });
    });

    it('stays with that sign-in while it is live', async () => {
      mocks.getSession.mockResolvedValue({ id: 'sess_mac', userId: 'user-1', status: 'active' });

      const response = await POST(heartbeat(DESKTOP_BODY));

      expect(response.status).toBe(409);
      expect(mocks.query.mock.calls.filter(([sql]) => sql.includes('insert into'))).toHaveLength(1);
    });

    it('moves to the new sign-in once the recorded one has ended', async () => {
      mocks.getSession.mockResolvedValue({ id: 'sess_mac', userId: 'user-1', status: 'ended' });

      const response = await POST(heartbeat(DESKTOP_BODY));

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toMatchObject({ deviceId: DEVICE_ID });
    });

    it('moves to the new sign-in once the provider no longer holds the recorded one', async () => {
      mocks.getSession.mockRejectedValue(
        new IdentityRequestRejectedError('Session not found', 'resource_not_found', true),
      );

      const response = await POST(heartbeat(DESKTOP_BODY));

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toMatchObject({ deviceId: DEVICE_ID });
    });

    it.each([
      ['is out of reach', new Error('provider unreachable')],
      [
        'refuses the question',
        new IdentityRequestRejectedError('Not allowed', 'authorization_invalid'),
      ],
    ])('does not move while the provider %s', async (_why, rejection) => {
      mocks.getSession.mockRejectedValue(rejection);

      const response = await POST(heartbeat(DESKTOP_BODY));

      expect(response.status).toBeGreaterThanOrEqual(500);
      expect(mocks.query.mock.calls.filter(([sql]) => sql.includes('insert into'))).toHaveLength(1);
    });

    it('is held in the write itself, so no reader in between can slip past', async () => {
      await POST(heartbeat(DESKTOP_BODY));

      const sql = mocks.query.mock.calls[0]?.[0] as string;
      expect(sql).toContain("where excluded.surface <> 'desktop'");
      expect(sql).toContain('identity_session_id is not distinct from $19::text');
    });
  });

  it('never turns remote work back on after the user stopped it', async () => {
    await POST(heartbeat(CLI_BODY, 'Bearer developer-token-value'));

    const sql = mocks.query.mock.calls[0]?.[0] as string;
    expect(sql).toContain(
      'remote_enabled = public.device_registrations.remote_enabled and excluded.remote_enabled',
    );
  });

  it('keeps a name the user chose over the one the client reports', async () => {
    await POST(heartbeat(CLI_BODY, 'Bearer developer-token-value'));
    const sql = mocks.query.mock.calls[0]?.[0] as string;
    expect(sql).toContain('name = coalesce(public.device_registrations.name, excluded.name)');
  });

  it('never links a developer token issued to another account', async () => {
    mocks.verifyDeveloperTokenSignature.mockReturnValue({
      userId: 'user-2',
      sessionFamilyId: 'family-other',
      jti: 'j',
      exp: 1,
    });

    await POST(heartbeat(CLI_BODY, 'Bearer developer-token-value'));

    const values = mocks.query.mock.calls[0]?.[1] as unknown[];
    expect(values[15]).toBeNull();
  });

  it('refuses a body that claims fields the registry does not accept', async () => {
    const response = await POST(heartbeat({ ...CLI_BODY, userId: 'user-2' }));
    expect(response.status).toBe(400);
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('stops at a failed CSRF check', async () => {
    mocks.requireCsrfToken.mockResolvedValueOnce(new Response(null, { status: 403 }) as never);
    const response = await POST(heartbeat(CLI_BODY));
    expect(response.status).toBe(403);
    expect(mocks.query).not.toHaveBeenCalled();
  });
});
