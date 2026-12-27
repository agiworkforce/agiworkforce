import { beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('@/lib/server/mobile-intent-tokens');

vi.mock('@/lib/server/mobile-intent-tokens', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  revokeEveryMobileIntentToken: vi.fn().mockResolvedValue(undefined),
  revokeMobileIntentTokens: vi.fn().mockResolvedValue(undefined),
  revokeOrganizationMobileIntentTokens: vi.fn().mockResolvedValue(0),
}));

vi.mock('server-only', () => ({}));

const {
  mockGetSession,
  mockRevokeSession,
  mockAuth,
  mockGetUserScopedDb,
  mockQuery,
  mockExecute,
  mockTransaction,
  mockAudit,
  mockNotifyDisconnected,
  mockListUserSessions,
} = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockRevokeSession: vi.fn(async () => undefined),
  mockNotifyDisconnected: vi.fn(async () => undefined),
  mockAuth: vi.fn(),
  mockGetUserScopedDb: vi.fn(),
  mockQuery: vi.fn(),
  mockExecute: vi.fn(async () => 1),
  mockTransaction: vi.fn(),
  mockAudit: vi.fn(async () => {}),
  mockListUserSessions: vi.fn(async (_userId: string, _page: { offset: number }) => ({
    sessions: [] as Array<Record<string, unknown>>,
    totalCount: 0,
  })),
}));

vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: (...a: unknown[]) => mockGetUserScopedDb(...a),
}));

vi.mock('@/lib/services/account-activity-notifications', () => ({
  notifyDeviceDisconnected: mockNotifyDisconnected,
  notifyDeviceSignInApproved: vi.fn(async () => undefined),
}));

vi.mock('@/lib/server/identity', () => ({
  getIdentityAuthorizedParties: vi.fn(() => []),
  getIdentityProvider: () => ({
    name: 'clerk',
    getSession: mockGetSession,
    revokeSession: mockRevokeSession,
    listUserSessions: mockListUserSessions,
  }),
  getRequestIdentity: vi.fn(async () => ({ sessionId: 'sess_current' })),
  verifyIdentitySessionToken: vi.fn(async () => null),
}));

vi.mock('@clerk/nextjs/server', () => ({ auth: (...a: unknown[]) => mockAuth(...a) }));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/security-audit', () => ({
  recordAuditEvent: mockAudit,
  BLOCK_APPEAL_PATH: '/support',
  logRateLimitExceeded: vi.fn(),
}));

import { IdentityRequestRejectedError } from '@agiworkforce/identity';
import { remoteControlReleased } from '@agiworkforce/types';
import { DEVICE_INSTALL_ID_HEADER } from '@agiworkforce/cloud-contracts';
import { IDENTITY_LOOKUP_TIMEOUT_MS } from '@/lib/server/identity-timeouts';
import { GET } from '../route';
import { DELETE, PATCH } from '../[deviceId]/route';

const DEVICE_ID = '11111111-2222-4333-8444-555555555555';

function req(url = 'http://localhost:3000/api/settings/devices') {
  return new Request(url) as never;
}

function params(deviceId: string) {
  return { params: Promise.resolve({ deviceId }) };
}

function legacyOnly(rows: unknown[]) {
  return async (sql: string) => (sql.includes('with live as') ? rows : []);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetSession.mockReset();
  mockRevokeSession.mockReset();
  mockRevokeSession.mockResolvedValue(undefined);
  mockTransaction.mockReset();
  mockQuery.mockReset();
  mockQuery.mockResolvedValue([]);
  mockAuth.mockResolvedValue({ userId: 'user-1', sessionId: 'sess_current' });
  mockListUserSessions.mockResolvedValue({ sessions: [], totalCount: 0 });
  mockGetUserScopedDb.mockResolvedValue({
    db: { query: mockQuery, execute: mockExecute, transaction: mockTransaction },
    userId: 'user-1',
    organizationId: null,
  });
});

describe('while Remote Control is coming soon', () => {
  it('is not released, yet a person can still list and unlink the devices on the account', async () => {
    expect(remoteControlReleased()).toBe(false);
    mockQuery.mockImplementation(
      legacyOnly([
        {
          device_id: DEVICE_ID,
          kind: 'desktop',
          name: 'Work laptop',
          platform: 'macos',
          version: '1.4.0',
          last_seen_at: null,
          registered_at: '2026-06-01T10:00:00.000Z',
          live_credentials: 1,
        },
      ]),
    );
    const listed = await GET(req());
    expect(listed.status).toBe(200);
    await expect(listed.json()).resolves.toMatchObject({ devices: [{ id: DEVICE_ID }] });

    mockQuery.mockImplementation(async (sql: string) =>
      sql.includes('from device_registrations')
        ? [
            {
              kind: 'mobile',
              name: 'Phone',
              install_id: null,
              credential_family_id: null,
              identity_session_id: null,
            },
          ]
        : [],
    );
    mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ query: vi.fn(async () => []), execute: mockExecute }),
    );
    const unlinked = await DELETE(
      new Request('http://localhost:3000/api/settings/devices/x', { method: 'DELETE' }) as never,
      params(REGISTERED_ID),
    );
    expect(unlinked.status).toBe(200);
  });
});

describe('listing linked devices', () => {
  it('scopes the query to the caller and reports whether a credential is still live', async () => {
    mockQuery.mockImplementation(
      legacyOnly([
        {
          device_id: DEVICE_ID,
          kind: 'desktop',
          name: 'Work laptop',
          platform: 'macos',
          version: '1.4.0',
          last_seen_at: '2026-08-19T10:00:00.000Z',
          registered_at: '2026-06-01T10:00:00.000Z',
          live_credentials: 2,
        },
        {
          device_id: '99999999-2222-4333-8444-555555555555',
          kind: 'mobile',
          name: null,
          platform: 'ios',
          version: null,
          last_seen_at: null,
          registered_at: '2026-05-01T10:00:00.000Z',
          live_credentials: 0,
        },
      ]),
    );

    const response = await GET(req());
    expect(response.status).toBe(200);
    const body = (await response.json()) as { devices: Array<Record<string, unknown>> };

    expect(mockQuery.mock.calls[0]?.[1]).toEqual(['user-1']);
    expect(body.devices[0]?.['hasLiveCredential']).toBe(true);
    expect(body.devices[1]?.['hasLiveCredential']).toBe(false);
  });

  it('never exposes a token hash or push token', async () => {
    mockQuery.mockResolvedValue([]);
    const response = await GET(req());
    const raw = await response.text();
    expect(raw).not.toMatch(/token_hash|push_token/);
  });
});

describe('device-code sign-ins', () => {
  const GRANT_ID = '74e6c589-0e63-4b6e-8dca-4504086a728d';

  it('lists a live CLI or VS Code sign-in that never registered as a device', async () => {
    mockQuery.mockImplementation(async (sql: string) =>
      sql.includes('device_authorization_codes')
        ? [
            {
              device_id: GRANT_ID,
              kind: 'vscode',
              name: 'AGI Code',
              registered_at: '2026-10-19T00:40:00.000Z',
              last_seen_at: '2026-10-19T00:50:00.000Z',
            },
          ]
        : [],
    );

    const response = await GET(req());
    const body = (await response.json()) as { devices: Array<Record<string, unknown>> };

    expect(body.devices).toContainEqual(
      expect.objectContaining({
        id: GRANT_ID,
        kind: 'vscode',
        name: 'AGI Code',
        hasLiveCredential: true,
      }),
    );
  });

  it('revokes such a sign-in by its device id', async () => {
    const txQuery = vi.fn(async (sql: string, _params?: unknown[]) => {
      if (sql.includes('device_registrations')) return [];
      if (sql.includes('from desktop_devices where id')) return [{ kind: 'cli', name: 'AGI CLI' }];
      if (sql.includes('update device_refresh_tokens')) return [{ id: 'row-1' }];
      return [];
    });
    mockQuery.mockResolvedValue([]);
    mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ query: txQuery, execute: mockExecute }),
    );

    const response = await DELETE(
      new Request('http://localhost:3000/api/settings/devices/x', { method: 'DELETE' }) as never,
      params(GRANT_ID),
    );

    expect(response.status).toBe(200);
    const ownership = txQuery.mock.calls.find(([sql]) =>
      String(sql).includes('from desktop_devices where id'),
    );
    expect(String(ownership?.[0])).toContain('from device_refresh_tokens t');
    const revoke = txQuery.mock.calls.find(([sql]) =>
      String(sql).includes('update device_refresh_tokens'),
    );
    expect(revoke?.[1]).toEqual([GRANT_ID, 'user-1', null]);
  });
});

describe('a missing credential link is an error, not a degraded panel', () => {
  it('fails the listing instead of reporting unknown sign-in state', async () => {
    mockQuery.mockRejectedValue(
      Object.assign(new Error('column "device_id" does not exist'), { code: '42703' }),
    );

    const response = await GET(req());

    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });

  it('does not treat an unrelated database failure as a pending migration', async () => {
    mockQuery.mockRejectedValue(
      Object.assign(new Error('connection terminated'), { code: '08006' }),
    );

    const response = await GET(req());
    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });
});

describe('unlinking a device', () => {
  it('rejects an id that is not a device identifier', async () => {
    const response = await DELETE(
      new Request('http://localhost:3000/api/settings/devices/x', { method: 'DELETE' }) as never,
      params('../../etc/passwd'),
    );
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(mockTransaction).not.toHaveBeenCalled();
  });

  it("refuses a device the caller does not own rather than revoking someone else's", async () => {
    mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ query: vi.fn(async () => []), execute: mockExecute }),
    );

    const response = await DELETE(
      new Request('http://localhost:3000/api/settings/devices/x', { method: 'DELETE' }) as never,
      params(DEVICE_ID),
    );

    expect(response.status).toBe(404);
  });

  it('fails without unregistering when the credential link cannot be revoked', async () => {
    const txQuery = vi.fn(async (sql: string) => {
      if (sql.includes('desktop_devices where id')) return [{ kind: 'desktop', name: 'Laptop' }];
      throw Object.assign(new Error('column "device_id" does not exist'), { code: '42703' });
    });
    mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ query: txQuery, execute: mockExecute }),
    );

    const response = await DELETE(
      new Request('http://localhost:3000/api/settings/devices/x', { method: 'DELETE' }) as never,
      params(DEVICE_ID),
    );

    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(mockExecute).not.toHaveBeenCalledWith(
      expect.stringContaining('delete from desktop_devices'),
      expect.anything(),
    );
  });

  it('revokes the whole credential family, not just rows tagged with the device', async () => {
    const statements: string[] = [];
    const txQuery = vi.fn(async (sql: string) => {
      statements.push(sql);
      if (sql.includes('desktop_devices where id')) return [{ kind: 'desktop', name: 'Laptop' }];
      return [{ id: 'tok-1' }, { id: 'tok-2' }];
    });
    mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ query: txQuery, execute: mockExecute }),
    );

    const response = await DELETE(
      new Request('http://localhost:3000/api/settings/devices/x', { method: 'DELETE' }) as never,
      params(DEVICE_ID),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ revokedCredentials: 2 });

    const revokeSql = statements.find((sql) => sql.includes('update device_refresh_tokens'));
    expect(revokeSql).toContain('family_id in');
    expect(revokeSql).toContain('user_id = $2');

    expect(mockExecute).toHaveBeenCalledWith(
      expect.stringContaining('delete from desktop_devices'),
      [DEVICE_ID, 'user-1'],
    );
    expect(mockExecute).toHaveBeenCalledWith(
      expect.stringContaining('delete from mobile_devices'),
      [DEVICE_ID, 'user-1'],
    );
    expect(mockAudit).toHaveBeenCalled();
    expect(mockNotifyDisconnected).toHaveBeenCalledWith(
      expect.objectContaining({ query: mockQuery }),
      { userId: 'user-1', deviceId: DEVICE_ID, kind: 'desktop', name: 'Laptop' },
    );
  });
});

const REGISTERED_ID = '22222222-3333-4444-8555-666666666666';

function registryRow(overrides: Record<string, unknown> = {}) {
  return {
    device_id: REGISTERED_ID,
    surface: 'cli',
    name: 'Build box',
    os: 'linux',
    os_version: '6.8',
    architecture: 'x64',
    app_version: '0.9.2',
    shell: null,
    organization_id: '33333333-4444-4555-8666-777777777777',
    browser_available: false,
    computer_use_available: false,
    local_models_available: true,
    local_mcp_available: true,
    remote_enabled: false,
    last_seen_at: new Date().toISOString(),
    created_at: '2026-09-01T10:00:00.000Z',
    live_credential: true,
    ...overrides,
  };
}

describe('the device registry', () => {
  it('lists every surface with workspace, architecture, capabilities and presence', async () => {
    mockQuery.mockImplementation(async (sql: string) =>
      sql.includes('device_registrations')
        ? [
            registryRow(),
            registryRow({
              device_id: '44444444-3333-4444-8555-666666666666',
              surface: 'desktop',
              os: 'macos',
              architecture: 'arm64',
              shell: 'electron',
              remote_enabled: true,
              last_seen_at: new Date(Date.now() - 3 * 60 * 60_000).toISOString(),
            }),
          ]
        : [],
    );

    const response = await GET(req());
    const body = (await response.json()) as { devices: Array<Record<string, unknown>> };

    expect(body.devices[0]).toMatchObject({
      id: REGISTERED_ID,
      kind: 'cli',
      platform: 'linux',
      architecture: 'x64',
      version: '0.9.2',
      workspaceId: '33333333-4444-4555-8666-777777777777',
      presence: 'online',
      hasLiveCredential: true,
      capabilities: {
        browser: false,
        computerUse: false,
        localModels: true,
        localMcp: true,
        remoteControl: false,
      },
    });
    expect(body.devices[1]).toMatchObject({
      kind: 'desktop',
      shell: 'electron',
      presence: 'sleeping',
      capabilities: expect.objectContaining({ remoteControl: true }),
    });
    const registrySql = mockQuery.mock.calls
      .map((call) => call[0] as string)
      .find((sql) => sql.includes('select r.id::text as device_id, r.surface'));
    expect(registrySql).toContain('from device_registrations r');
    expect(registrySql).toContain('where r.user_id = $1');
  });

  it('marks only the device this request signed in through, and never exposes its session id', async () => {
    mockQuery.mockImplementation(async (sql: string) =>
      sql.includes('device_registrations')
        ? [
            registryRow({ identity_session_id: 'sess_current' }),
            registryRow({
              device_id: '44444444-3333-4444-8555-666666666666',
              identity_session_id: 'sess_elsewhere',
            }),
            registryRow({
              device_id: '55555555-3333-4444-8555-666666666666',
              identity_session_id: null,
            }),
          ]
        : [],
    );

    const response = await GET(req());
    const body = (await response.json()) as { devices: Array<Record<string, unknown>> };

    expect(body.devices.slice(0, 3).map((device) => device['isCurrent'])).toEqual([
      true,
      false,
      false,
    ]);
    expect(JSON.stringify(body)).not.toContain('sess_');
  });

  describe('a computer that signed in with a session of its own', () => {
    const OTHER_ID = '44444444-3333-4444-8555-666666666666';
    const sessionOnly = (overrides: Record<string, unknown>) =>
      registryRow({ surface: 'desktop', live_credential: null, ...overrides });
    const session = (id: string) => ({ id, userId: 'user-1', status: 'active' });

    async function list(rows: unknown[], headers: Record<string, string> = {}) {
      mockQuery.mockImplementation(async (sql: string) =>
        sql.includes('device_registrations r\n   where r.user_id') ? rows : [],
      );
      const response = await GET(
        new Request('http://localhost:3000/api/settings/devices', { headers }) as never,
      );
      expect(response.status).toBe(200);
      return (await response.json()) as { devices: Array<Record<string, unknown>> };
    }

    it('is signed out once its session has ended, with one question for the whole list', async () => {
      mockListUserSessions.mockResolvedValue({ sessions: [session('sess_a')], totalCount: 1 });

      const { devices } = await list([
        sessionOnly({ identity_session_id: 'sess_a' }),
        sessionOnly({ device_id: OTHER_ID, identity_session_id: 'sess_b' }),
      ]);

      expect(devices.map((device) => device['hasLiveCredential'])).toEqual([true, false]);
      expect(mockListUserSessions).toHaveBeenCalledTimes(1);
    });

    it('is signed out also when the account has more sign-ins than one page', async () => {
      const many = Array.from({ length: 140 }, (_, index) => session(`sess_${index}`));
      mockListUserSessions.mockImplementation(async (_userId, { offset }) => ({
        sessions: many.slice(offset, offset + 100),
        totalCount: many.length,
      }));

      const { devices } = await list([
        sessionOnly({ identity_session_id: 'sess_120' }),
        sessionOnly({ device_id: OTHER_ID, identity_session_id: 'sess_ended' }),
      ]);

      expect(devices.map((device) => device['hasLiveCredential'])).toEqual([true, false]);
    });

    it('stays unknown when the provider cannot be read or did not list every session', async () => {
      mockListUserSessions.mockRejectedValueOnce(new Error('provider unreachable'));
      const unread = await list([sessionOnly({ identity_session_id: 'sess_b' })]);
      expect(unread.devices[0]?.['hasLiveCredential']).toBeNull();

      mockListUserSessions.mockResolvedValueOnce({ sessions: [session('sess_a')], totalCount: 2 });
      const partial = await list([sessionOnly({ identity_session_id: 'sess_b' })]);
      expect(partial.devices[0]?.['hasLiveCredential']).toBeNull();
    });

    it('is listed as unknown when the provider takes the question and never answers', async () => {
      vi.useFakeTimers();
      try {
        mockListUserSessions.mockReturnValueOnce(new Promise(() => undefined));
        const listed = list([sessionOnly({ identity_session_id: 'sess_b' })]);
        await vi.advanceTimersByTimeAsync(IDENTITY_LOOKUP_TIMEOUT_MS);
        expect((await listed).devices[0]?.['hasLiveCredential']).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps what the first page said when the further pages never answer', async () => {
      vi.useFakeTimers();
      try {
        const first = Array.from({ length: 100 }, (_, index) => session(`sess_${index}`));
        mockListUserSessions.mockImplementation((_userId, { offset }) =>
          offset === 0
            ? Promise.resolve({ sessions: first, totalCount: 140 })
            : new Promise(() => undefined),
        );
        const listed = list([
          sessionOnly({ identity_session_id: 'sess_7' }),
          sessionOnly({ device_id: OTHER_ID, identity_session_id: 'sess_120' }),
        ]);
        await vi.advanceTimersByTimeAsync(IDENTITY_LOOKUP_TIMEOUT_MS);
        const { devices } = await listed;
        expect(devices.map((device) => device['hasLiveCredential'])).toEqual([true, null]);
      } finally {
        vi.useRealTimers();
      }
    });

    it('is named as the app that asks, whichever sign-in holds it', async () => {
      const rows = [
        sessionOnly({ identity_session_id: 'sess_b', install_id: 'install-of-this-app' }),
        sessionOnly({ device_id: OTHER_ID, identity_session_id: null, install_id: 'install-else' }),
      ];

      const asked = await list(rows, { [DEVICE_INSTALL_ID_HEADER]: 'install-of-this-app' });
      expect(asked.devices.map((device) => device['isThisInstall'])).toEqual([true, false]);
      expect(asked.devices.map((device) => device['isCurrent'])).toEqual([false, false]);
      expect(JSON.stringify(asked)).not.toContain('install-of-this-app');

      const browser = await list(rows);
      expect(browser.devices.map((device) => device['isThisInstall'])).toEqual([false, false]);
    });
  });

  it('lists a phone once: its push-token row is left out when the phone has a registration', async () => {
    mockQuery.mockResolvedValue([]);

    await GET(req());

    const legacy = mockQuery.mock.calls
      .map((call) => call[0] as string)
      .find((sql) => sql.includes('from mobile_devices m'));
    expect(legacy).toContain(
      `not exists (
       select 1 from device_registrations r
        where r.user_id = $1 and r.surface = 'mobile' and r.install_id = m.id::text
     )`,
    );
  });

  it('revokes the credential family and identity session the device holds', async () => {
    mockQuery.mockImplementation(async (sql: string) =>
      sql.includes('from device_registrations')
        ? [
            {
              kind: 'mobile',
              name: 'Phone',
              install_id: '55555555-3333-4444-8555-666666666666',
              credential_family_id: 'family-9',
              identity_session_id: 'sess_phone',
            },
          ]
        : [],
    );
    const statements: Array<{ sql: string; values: unknown[] }> = [];
    const txQuery = vi.fn(async (sql: string, values: unknown[]) => {
      statements.push({ sql, values });
      return sql.includes('update device_refresh_tokens') ? [{ id: 'tok-1' }] : [];
    });
    mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ query: txQuery, execute: mockExecute }),
    );
    mockGetSession.mockResolvedValue({ id: 'sess_phone', userId: 'user-1', status: 'active' });

    const response = await DELETE(
      new Request('http://localhost:3000/api/settings/devices/x', { method: 'DELETE' }) as never,
      params(REGISTERED_ID),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ revokedCredentials: 2 });
    const revoke = statements.find((entry) => entry.sql.includes('update device_refresh_tokens'));
    expect(revoke?.sql).toContain('family_id::text = $3');
    expect(revoke?.values).toEqual([REGISTERED_ID, 'user-1', 'family-9']);
    expect(mockRevokeSession).toHaveBeenCalledWith('sess_phone');
    expect(mockExecute).toHaveBeenCalledWith(
      expect.stringContaining('delete from device_registrations'),
      [REGISTERED_ID, 'user-1'],
    );
    expect(mockExecute).toHaveBeenCalledWith(
      expect.stringContaining('delete from mobile_devices where id::text = $1'),
      ['55555555-3333-4444-8555-666666666666', 'user-1'],
    );
  });

  it('never revokes an identity session that belongs to someone else', async () => {
    mockQuery.mockImplementation(async (sql: string) =>
      sql.includes('from device_registrations')
        ? [
            {
              kind: 'desktop',
              name: 'Laptop',
              install_id: 'install-abcdef',
              credential_family_id: null,
              identity_session_id: 'sess_other',
            },
          ]
        : [],
    );
    mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ query: vi.fn(async () => []), execute: mockExecute }),
    );
    mockGetSession.mockResolvedValue({ id: 'sess_other', userId: 'user-2', status: 'active' });

    const response = await DELETE(
      new Request('http://localhost:3000/api/settings/devices/x', { method: 'DELETE' }) as never,
      params(REGISTERED_ID),
    );

    expect(response.status).toBe(503);
    expect(mockRevokeSession).not.toHaveBeenCalled();
    expect(mockNotifyDisconnected).not.toHaveBeenCalled();
  });
});

describe('device unlink identity session target binding', () => {
  const txQuery = vi.fn();

  beforeEach(() => {
    txQuery.mockReset();
    mockQuery.mockImplementation(async (sql: string) =>
      sql.includes('from device_registrations')
        ? [
            {
              kind: 'desktop',
              name: 'Laptop',
              install_id: 'install-abcdef',
              credential_family_id: 'family-9',
              identity_session_id: 'sess_linked',
            },
          ]
        : [],
    );
    txQuery.mockImplementation(async (sql: string) =>
      sql.includes('update device_refresh_tokens') ? [{ id: 'tok-1' }] : [],
    );
    mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ query: txQuery, execute: mockExecute }),
    );
  });

  async function expectUnlinked(identityRevoked: boolean) {
    const response = await DELETE(
      new Request('http://localhost:3000/api/settings/devices/x', { method: 'DELETE' }) as never,
      params(REGISTERED_ID),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      message: 'Device unlinked',
      revokedCredentials: identityRevoked ? 2 : 1,
      credentialFamilyCompromised: false,
    });
    expect(mockGetSession).toHaveBeenCalledExactlyOnceWith('sess_linked');
    expect(txQuery).toHaveBeenCalledWith(expect.stringContaining('update device_refresh_tokens'), [
      REGISTERED_ID,
      'user-1',
      'family-9',
    ]);
    expect(mockExecute).toHaveBeenCalledWith(
      expect.stringContaining('delete from device_registrations'),
      [REGISTERED_ID, 'user-1'],
    );
    expect(mockNotifyDisconnected).toHaveBeenCalledTimes(1);
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'session_revoked',
        detail: {
          resourceType: 'device:desktop',
          source: 'unlink_device',
          count: identityRevoked ? 2 : 1,
        },
      }),
    );
  }

  async function expectStillLinked() {
    const response = await DELETE(
      new Request('http://localhost:3000/api/settings/devices/x', { method: 'DELETE' }) as never,
      params(REGISTERED_ID),
    );

    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).toContain('still linked');
    expect(txQuery).toHaveBeenCalledWith(expect.stringContaining('update device_refresh_tokens'), [
      REGISTERED_ID,
      'user-1',
      'family-9',
    ]);
    expect(
      mockExecute.mock.calls.some(([sql]: unknown[]) =>
        String(sql).includes('delete from device_registrations'),
      ),
    ).toBe(false);
    expect(mockNotifyDisconnected).not.toHaveBeenCalled();
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'session_revoked', outcome: 'failure' }),
    );
  }

  describe.each(['active', 'revoked'])('returned %s session', (status) => {
    it('preserves revocation of the exact owned session regardless of status', async () => {
      mockGetSession.mockResolvedValue({ id: 'sess_linked', userId: 'user-1', status });

      await expectUnlinked(true);

      expect(mockRevokeSession).toHaveBeenCalledExactlyOnceWith('sess_linked');
    });

    it.each([
      { label: 'another session', id: 'sess_other' },
      { label: 'the caller session', id: 'sess_current' },
      { label: 'a missing ID', id: undefined },
      { label: 'a null ID', id: null },
      { label: 'an empty ID', id: '' },
      { label: 'a numeric ID', id: 123 },
      { label: 'an array ID', id: ['sess_linked'] },
      { label: 'an object ID', id: { toString: () => 'sess_linked' } },
    ])(
      'ends no session and keeps the device linked when the provider answers with $label',
      async ({ id }) => {
        mockGetSession.mockResolvedValue({ id, userId: 'user-1', status });

        await expectStillLinked();

        expect(mockRevokeSession).not.toHaveBeenCalled();
      },
    );
  });

  it('keeps the device linked when its session belongs to someone else', async () => {
    mockGetSession.mockResolvedValue({ id: 'sess_linked', userId: 'user-2', status: 'active' });

    await expectStillLinked();

    expect(mockRevokeSession).not.toHaveBeenCalled();
  });

  it('unlinks a device whose session the provider no longer holds', async () => {
    mockGetSession.mockResolvedValue(null);
    await expectUnlinked(false);

    vi.clearAllMocks();
    mockGetSession.mockRejectedValue(
      new IdentityRequestRejectedError('Session not found', 'resource_not_found', true),
    );
    await expectUnlinked(false);

    expect(mockRevokeSession).not.toHaveBeenCalled();
  });

  it('unlinks a device whose session ended earlier even if the provider refuses to end it again', async () => {
    mockGetSession.mockResolvedValue({ id: 'sess_linked', userId: 'user-1', status: 'ended' });
    mockRevokeSession.mockRejectedValue(new Error('session is not active'));

    await expectUnlinked(false);
  });

  it('keeps the device linked when the provider read fails, and a retry finishes', async () => {
    mockGetSession.mockRejectedValue(new Error('provider unavailable'));

    await expectStillLinked();
    expect(mockRevokeSession).not.toHaveBeenCalled();

    vi.clearAllMocks();
    mockGetSession.mockReset();
    mockGetSession.mockResolvedValue({ id: 'sess_linked', userId: 'user-1', status: 'active' });
    await expectUnlinked(true);
  });

  it('keeps the device linked when its session could not be ended', async () => {
    mockGetSession.mockResolvedValue({ id: 'sess_linked', userId: 'user-1', status: 'active' });
    mockRevokeSession.mockRejectedValue(new Error('revocation unavailable'));

    await expectStillLinked();

    expect(mockRevokeSession).toHaveBeenCalledExactlyOnceWith('sess_linked');
  });
});

describe('renaming a device', () => {
  function patch(body: unknown) {
    return new Request('http://localhost:3000/api/settings/devices/x', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }) as never;
  }

  it('renames a registered device inside the caller scope', async () => {
    mockExecute.mockResolvedValueOnce(1);

    const response = await PATCH(patch({ name: '  Studio Mac  ' }), params(REGISTERED_ID));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ id: REGISTERED_ID, name: 'Studio Mac' });
    expect(mockExecute).toHaveBeenCalledWith(
      expect.stringContaining('update device_registrations set name = $3'),
      [REGISTERED_ID, 'user-1', 'Studio Mac'],
    );
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'device_renamed' }),
    );
  });

  it('takes a chosen name back, so the device shows its generated name again', async () => {
    mockExecute.mockResolvedValueOnce(1);

    const response = await PATCH(patch({ name: null }), params(REGISTERED_ID));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ id: REGISTERED_ID, name: null });
    expect(mockExecute).toHaveBeenCalledWith(
      expect.stringContaining('update device_registrations set name = $3'),
      [REGISTERED_ID, 'user-1', null],
    );
  });

  it('falls back to the legacy tables and 404s a device the caller does not own', async () => {
    mockExecute.mockResolvedValue(0);

    const response = await PATCH(patch({ name: 'Mine now' }), params(REGISTERED_ID));

    expect(response.status).toBe(404);
    expect(mockExecute).toHaveBeenCalledWith(
      expect.stringContaining('update mobile_devices set name'),
      [REGISTERED_ID, 'user-1', 'Mine now'],
    );
    mockExecute.mockResolvedValue(1);
  });

  it('refuses an empty or oversized name', async () => {
    expect((await PATCH(patch({ name: '   ' }), params(REGISTERED_ID))).status).toBe(400);
    expect((await PATCH(patch({ name: 'x'.repeat(121) }), params(REGISTERED_ID))).status).toBe(400);
    expect(mockExecute).not.toHaveBeenCalled();
  });
});

describe('reporting a device lost', () => {
  function registryRow() {
    return {
      kind: 'desktop',
      name: 'Stolen laptop',
      install_id: 'install-abcdef',
      credential_family_id: 'family-9',
      identity_session_id: null,
    };
  }

  function unlinkRequest(body: Record<string, unknown>) {
    return new Request('http://localhost:3000/api/settings/devices/x', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }) as never;
  }

  function bindRegisteredDevice() {
    mockQuery.mockImplementation(async (sql: string) =>
      sql.includes('from device_registrations') ? [registryRow()] : [],
    );
    mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        query: vi.fn(async (sql: string) =>
          sql.includes('update device_refresh_tokens') ? [{ id: 'tok-1' }, { id: 'tok-2' }] : [],
        ),
        execute: mockExecute,
      }),
    );
  }

  function executedStatements(): string[] {
    return mockExecute.mock.calls.map((call) => String((call as unknown[])[0]));
  }

  function executedSql(fragment: string): boolean {
    return executedStatements().some((sql) => sql.includes(fragment));
  }

  function auditedEvents(): string[] {
    return mockAudit.mock.calls.map((call) => {
      const event = (call as unknown[])[0] as { eventType?: unknown };
      return String(event.eventType);
    });
  }

  it('tells the account holder the device is gone, naming it', async () => {
    bindRegisteredDevice();

    const response = await DELETE(unlinkRequest({ lost: true }), params(REGISTERED_ID));

    expect(response.status).toBe(200);
    expect(mockNotifyDisconnected).toHaveBeenCalledTimes(1);
    const [, notice] = mockNotifyDisconnected.mock.calls[0] as unknown as [
      unknown,
      Record<string, unknown>,
    ];
    expect(notice).toMatchObject({
      deviceId: REGISTERED_ID,
      kind: 'desktop',
      name: 'Stolen laptop',
    });
  });

  it('finishes the credential family for good and withdraws remote control', async () => {
    bindRegisteredDevice();

    const response = await DELETE(unlinkRequest({ lost: true }), params(REGISTERED_ID));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      message: 'Device reported lost and unlinked',
      credentialFamilyCompromised: true,
      remoteControlRevoked: true,
      revokedCredentials: 2,
    });
    expect(executedSql('compromised_at')).toBe(true);
    expect(executedSql('remote_enabled = false')).toBe(true);
    expect(auditedEvents()).toEqual(
      expect.arrayContaining(['device_trust_revoked', 'refresh_family_compromised']),
    );
  });

  it('withdraws remote control before the registration row is deleted', async () => {
    bindRegisteredDevice();

    await DELETE(unlinkRequest({ lost: true }), params(REGISTERED_ID));

    const order = executedStatements();
    const revoked = order.findIndex((sql) => sql.includes('remote_enabled = false'));
    const deleted = order.findIndex((sql) => sql.includes('delete from device_registrations'));
    expect(revoked).toBeGreaterThanOrEqual(0);
    expect(deleted).toBeGreaterThan(revoked);
  });

  it('ends every other session inline when the report asks for it', async () => {
    bindRegisteredDevice();
    mockListUserSessions
      .mockResolvedValueOnce({
        sessions: [
          { id: 'sess_current', userId: 'user-1', status: 'active' },
          { id: 'sess_elsewhere', userId: 'user-1', status: 'active' },
        ],
        totalCount: 2,
      })
      .mockResolvedValue({ sessions: [], totalCount: 0 });

    const response = await DELETE(
      unlinkRequest({ lost: true, logoutAll: true }),
      params(REGISTERED_ID),
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body['loggedOutEverywhere']).toEqual({ ended: 1, failed: 0, incomplete: false });
    expect(mockRevokeSession).toHaveBeenCalledWith('sess_elsewhere');
    expect(mockRevokeSession).not.toHaveBeenCalledWith('sess_current');
    expect(executedSql('update device_refresh_tokens')).toBe(true);
    const pushStatements = mockQuery.mock.calls.filter(([sql]) =>
      /update public\.mobile_devices\s+set push_token = null/.test(String(sql)),
    );
    expect(pushStatements).toEqual([
      [
        expect.stringContaining('identity_session_id = any($2::text[])'),
        ['user-1', ['sess_elsewhere']],
      ],
    ]);
  });

  it('ends approved codes and desktop grants too, and answers, when the sessions cannot be read', async () => {
    bindRegisteredDevice();
    mockListUserSessions.mockRejectedValue(new Error('provider unavailable'));

    const response = await DELETE(
      unlinkRequest({ lost: true, logoutAll: true }),
      params(REGISTERED_ID),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      loggedOutEverywhere: { ended: 0, failed: 0, incomplete: true },
    });
    expect(executedSql('update public.device_authorization_codes')).toBe(true);
    expect(executedSql('delete from public.desktop_sign_in_grants')).toBe(true);
  });

  it('leaves an ordinary unlink exactly as it was: revoked, not compromised', async () => {
    bindRegisteredDevice();

    const response = await DELETE(
      new Request('http://localhost:3000/api/settings/devices/x', { method: 'DELETE' }) as never,
      params(REGISTERED_ID),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      message: 'Device unlinked',
      credentialFamilyCompromised: false,
    });
    expect(executedSql('compromised_at')).toBe(false);
    expect(auditedEvents()).not.toContain('refresh_family_compromised');
  });

  it('refuses an unlink body it does not recognise rather than guessing', async () => {
    bindRegisteredDevice();

    const response = await DELETE(unlinkRequest({ lost: 'yes' }), params(REGISTERED_ID));

    expect(response.status).toBe(400);
    expect(mockTransaction).not.toHaveBeenCalled();
  });
});
