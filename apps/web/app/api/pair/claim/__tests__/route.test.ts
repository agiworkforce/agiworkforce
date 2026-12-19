import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
type ScanModule0 = typeof import('@/lib/feature-flags/flag-store');

vi.mock('server-only', () => ({}));
// Remote Control ships as Coming soon; these cases cover the policy, plan and switch behind it.
vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<AgiTypesModule>()),
  remoteControlReleased: () => true,
}));

const mocks = vi.hoisted(() => ({
  recordWorkspaceAuditEvent: vi.fn(),
  featureGate: vi.fn(),
  requireCsrfToken: vi.fn(async () => null),
  withRateLimit: vi.fn(async () => null),
  getUserScopedDb: vi.fn(),
  requestingDeviceId: vi.fn(async (): Promise<string | null> => null),
}));

vi.mock('@/lib/managed-compute-gate', () => ({
  buildWorkspaceFeatureGateResponse: mocks.featureGate,
}));

vi.mock('@/lib/csrf', () => ({ requireCsrfToken: mocks.requireCsrfToken }));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: mocks.withRateLimit }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/rls-db', () => ({ getUserScopedDb: mocks.getUserScopedDb }));
vi.mock('@/lib/device-steps/requesting-device', async (importOriginal) => ({
  ...(await importOriginal<RequestingDeviceModule>()),
  readRequestingDeviceId: mocks.requestingDeviceId,
}));
vi.mock('@/lib/workspace-audit', () => ({
  recordWorkspaceAuditEvent: mocks.recordWorkspaceAuditEvent,
}));

type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementResolutionModule>()),
  resolveEntitledPlanTier: vi.fn(async () => 'premium'),
}));

vi.mock('@/lib/feature-flags/flag-store', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  getActiveFlagDefinitions: async () => [],
  getSubjectOverrides: async () => [],
}));

import { POST } from '../route';
type RequestingDeviceModule = typeof import('@/lib/device-steps/requesting-device');

type AgiTypesModule = typeof import('@agiworkforce/types');

const CODE = 'ABCD1234WXYZ';
const USER_ID = 'user-1';
const PHONE_DEVICE_ID = '0190a000-0000-7000-8000-0000000000bb';

function claimRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/pair/claim', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function relayClaim() {
  return {
    code: CODE,
    role: 'mobile',
    pairToken: 'f'.repeat(64),
    expiresAt: 1_800_000_000_000,
    wsUrl: 'wss://signal.example.test/ws',
  };
}

function relayReturns(status: number, body: unknown) {
  const fetchMock = vi.fn(
    async (_url: string | URL, _init?: RequestInit) =>
      new Response(JSON.stringify(body), { status }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('POST /api/pair/claim', () => {
  it.each([
    'ws://signal.example.test/ws',
    'ws://localhost:4000/ws',
    'wss://token@signal.example.test/ws',
    'wss://signal.example.test/ws#token',
  ])('refuses unsafe returned relay %s without recording a successful claim', async (wsUrl) => {
    vi.stubEnv('NODE_ENV', 'production');
    relayReturns(200, { ...relayClaim(), wsUrl });
    expect((await POST(claimRequest({ code: CODE }))).status).toBe(502);
    expect(mocks.recordWorkspaceAuditEvent).not.toHaveBeenCalled();
  });

  it('refuses a nonlocal HTTP relay before sending its internal credential', async () => {
    vi.stubEnv('SIGNALING_HTTP_URL', 'http://signal.example.test');
    const fetchMock = relayReturns(200, relayClaim());
    expect((await POST(claimRequest({ code: CODE }))).status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.featureGate.mockResolvedValue(null);
    mocks.requireCsrfToken.mockResolvedValue(null);
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.requestingDeviceId.mockResolvedValue(PHONE_DEVICE_ID);
    mocks.getUserScopedDb.mockResolvedValue({
      db: { query: vi.fn(), execute: vi.fn() },
      userId: USER_ID,
      organizationId: null,
    });
    vi.stubEnv('SIGNALING_HTTP_URL', 'https://signal.example.test');
    vi.stubEnv('SIGNALING_INTERNAL_SECRET', 'signal-secret');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  // The relay has no verifier for a user token, so this route is the only place
  // the claiming account is established. If it ever stopped sending it, the
  // relay would refuse rather than pair the wrong account.
  it('tells the relay which authenticated account and registered phone are claiming, under the internal secret', async () => {
    const fetchMock = relayReturns(200, relayClaim());

    const response = await POST(claimRequest({ code: CODE }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(relayClaim());

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`https://signal.example.test/pairings/${CODE}/claim`);
    expect(init.redirect).toBe('error');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer signal-secret');
    expect(JSON.parse(String(init.body))).toEqual({
      role: 'mobile',
      accountId: USER_ID,
      deviceId: PHONE_DEVICE_ID,
    });
  });

  it('a claim from an unregistered phone is refused before it reaches the relay', async () => {
    const fetchMock = relayReturns(200, relayClaim());
    mocks.requestingDeviceId.mockResolvedValue(null);

    const response = await POST(claimRequest({ code: CODE }));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: 'device_not_registered',
      message: expect.stringContaining('try pairing again'),
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.recordWorkspaceAuditEvent).not.toHaveBeenCalled();
  });

  it.each([
    ['mobile', 'This phone'],
    ['web', 'This browser'],
  ] as const)('names the %s claimer in the unregistered-device refusal', async (surface, lead) => {
    relayReturns(200, relayClaim());
    mocks.requestingDeviceId.mockResolvedValue(null);
    const scoped = await mocks.getUserScopedDb();
    mocks.getUserScopedDb.mockResolvedValue({ ...scoped, surface });

    const response = await POST(claimRequest({ code: CODE }));

    expect(response.status).toBe(403);
    expect((await response.json()).message).toContain(lead);
  });

  it('refuses an unauthenticated caller before it reaches the relay', async () => {
    const fetchMock = relayReturns(200, relayClaim());
    mocks.getUserScopedDb.mockRejectedValue(new Error('no session'));

    const response = await POST(claimRequest({ code: CODE }));

    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('passes the relay refusal for another account through as a refusal, with an audit trail', async () => {
    relayReturns(403, { error: 'pairing_belongs_to_another_account' });

    const response = await POST(claimRequest({ code: CODE }));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'pairing_belongs_to_another_account' });
    expect(mocks.recordWorkspaceAuditEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({
        userId: USER_ID,
        outcome: 'failure',
        detail: expect.objectContaining({ status: 'claim_rejected', resourceId: CODE }),
      }),
    );
  });

  it('keeps the relay answer for a missing or already paired session', async () => {
    relayReturns(404, { error: 'pairing_not_found' });
    expect((await POST(claimRequest({ code: CODE }))).status).toBe(404);

    relayReturns(409, { error: 'pairing_role_in_use' });
    expect((await POST(claimRequest({ code: CODE }))).status).toBe(409);
  });

  it('records the claim without putting the pair token in the trail', async () => {
    relayReturns(200, relayClaim());

    await POST(claimRequest({ code: CODE }));

    const event = mocks.recordWorkspaceAuditEvent.mock.calls[0]?.[2];
    expect(event).toMatchObject({
      userId: USER_ID,
      eventType: 'remote_pairing_claimed',
      detail: { resourceType: 'remote_pairing', resourceId: CODE, source: 'mobile' },
    });
    expect(JSON.stringify(event)).not.toContain('f'.repeat(64));
  });

  it('refuses a code the relay could not have issued before calling it', async () => {
    const fetchMock = relayReturns(200, relayClaim());

    for (const code of ['ABCD1234', 'ABCD1234WXYZ9', '', 'not a code']) {
      const response = await POST(claimRequest({ code }));
      expect(response.status).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('accepts the code as the user typed it, spaced and in lower case', async () => {
    const fetchMock = relayReturns(200, relayClaim());

    const response = await POST(claimRequest({ code: 'abcd 1234 wxyz' }));

    expect(response.status).toBe(200);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`https://signal.example.test/pairings/${CODE}/claim`);
  });

  it('does not call the relay when pairing is unconfigured', async () => {
    const fetchMock = relayReturns(200, relayClaim());
    vi.stubEnv('SIGNALING_INTERNAL_SECRET', '');

    const response = await POST(claimRequest({ code: CODE }));

    expect(response.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses a relay payload it does not recognise rather than passing it on', async () => {
    relayReturns(200, { code: CODE, role: 'mobile' });

    const response = await POST(claimRequest({ code: CODE }));

    expect(response.status).toBe(502);
  });
});
