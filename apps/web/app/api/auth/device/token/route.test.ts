import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  execute: vi.fn(),
  transaction: vi.fn(),
  issueDeveloperToken: vi.fn(),
  hasAcceptedCurrentTerms: vi.fn(),
  adultEligibility: vi.fn(),
  resolveActiveOrganizationId: vi.fn(),
  checkPassword: vi.fn(),
  recordAuditEvent: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: vi.fn(() => ({
    query: (...args: unknown[]) => mocks.query(...args),
    execute: (...args: unknown[]) => mocks.execute(...args),
    transaction: (...args: unknown[]) => mocks.transaction(...args),
  })),
}));
vi.mock('@/lib/server/device-password-change', () => ({
  requireDeviceSignInsNewerThanPassword: (...args: unknown[]) => mocks.checkPassword(...args),
  endDeviceSignInsOlderThanPassword: vi.fn(),
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal()),
  recordAuditEvent: (...args: unknown[]) => mocks.recordAuditEvent(...args),
}));
vi.mock('@/lib/server/developer-token', () => ({
  issueDeveloperToken: (...args: unknown[]) => mocks.issueDeveloperToken(...args),
}));
vi.mock('@/lib/server/terms', () => ({
  CURRENT_TERMS_VERSION: '2026-09-01',
  hasAcceptedCurrentTerms: (...args: unknown[]) => mocks.hasAcceptedCurrentTerms(...args),
  mustAcceptTerms: async (userId: string) => !(await mocks.hasAcceptedCurrentTerms(userId)),
}));
vi.mock('@/lib/server/adult-eligibility', async (importOriginal) => ({
  ...(await importOriginal()),
  readAdultEligibilityState: (...args: unknown[]) => mocks.adultEligibility(...args),
}));
vi.mock('@/lib/services/active-workspace-service', () => ({
  resolveActiveOrganizationId: (...args: unknown[]) => mocks.resolveActiveOrganizationId(...args),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

import { createError } from '@/lib/errors';
import { DEVICE_POLL_INTERVAL_SECONDS } from '../grant-policy';
import { POST } from './route';

describe('POST /api/auth/device/token', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.execute.mockResolvedValue(1);
    mocks.issueDeveloperToken.mockReturnValue({
      accessToken: 'device-access-token',
      expiresIn: 604800,
    });
    mocks.hasAcceptedCurrentTerms.mockResolvedValue(true);
    mocks.adultEligibility.mockResolvedValue('confirmed');
    mocks.resolveActiveOrganizationId.mockResolvedValue(null);
    mocks.transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        query: (...args: unknown[]) => mocks.query(...args),
        execute: (...args: unknown[]) => mocks.execute(...args),
      }),
    );
    mocks.query.mockResolvedValue([
      {
        device_id: '0a9ae561-8447-4ce4-afca-1c205d69bbad',
        user_code: 'ABCD-2345',
        expires_at: new Date(Date.now() + 60_000).toISOString(),
        status: 'pending',
        user_id: null,
        user_email: null,
      },
    ]);
  });

  it('atomically consumes approval and issues a rotating refresh credential', async () => {
    mocks.query
      .mockReset()
      .mockResolvedValueOnce([
        {
          device_id: '0a9ae561-8447-4ce4-afca-1c205d69bbad',
          user_code: 'ABCD-2345',
          expires_at: new Date(Date.now() + 60_000).toISOString(),
          status: 'approved',
          user_id: 'user-1',
          user_email: 'user@example.com',
        },
      ])
      .mockResolvedValueOnce([{ account_status: 'active' }])
      .mockResolvedValueOnce([{ status: 'consumed' }]);

    const response = await POST(
      new NextRequest('https://agiworkforce.com/api/auth/device/token', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'https://tauri.localhost',
        },
        body: JSON.stringify({ device_code: '0a9ae561-8447-4ce4-afca-1c205d69bbad' }),
      }),
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body['access_token']).toBe('device-access-token');
    expect(body['refresh_token']).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(mocks.transaction).toHaveBeenCalledOnce();
    expect(mocks.issueDeveloperToken).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        email: 'user@example.com',
        sessionFamilyId: expect.any(String),
      }),
    );
    const insertParams = mocks.execute.mock.calls[0]?.[1] as unknown[];
    expect(insertParams).not.toContain(body['refresh_token']);
    expect(insertParams[3]).toMatch(/^[0-9a-f]{64}$/);
    expect(mocks.recordAuditEvent).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        userId: 'user-1',
        eventType: 'login',
        detail: { resourceType: 'device', subjectRef: expect.any(String), source: 'device_code' },
      }),
    );
    expect(JSON.stringify(mocks.recordAuditEvent.mock.calls[0]?.[0].detail)).not.toContain(
      '0a9ae561-8447-4ce4-afca-1c205d69bbad',
    );
  });

  it('records no sign-in when another poll consumed the approval first', async () => {
    mocks.query
      .mockReset()
      .mockResolvedValueOnce([
        {
          device_id: '0a9ae561-8447-4ce4-afca-1c205d69bbad',
          user_code: 'ABCD-2345',
          expires_at: new Date(Date.now() + 60_000).toISOString(),
          status: 'approved',
          user_id: 'user-1',
          user_email: 'user@example.com',
        },
      ])
      .mockResolvedValueOnce([{ account_status: 'active' }])
      .mockResolvedValueOnce([]);

    const response = await POST(
      new NextRequest('https://agiworkforce.com/api/auth/device/token', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ device_code: '0a9ae561-8447-4ce4-afca-1c205d69bbad' }),
      }),
    );

    expect(response.status).toBe(400);
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled();
  });

  it('issues nothing while the approval cannot be checked against the last password change', async () => {
    mocks.query
      .mockReset()
      .mockResolvedValueOnce([
        {
          device_id: '0a9ae561-8447-4ce4-afca-1c205d69bbad',
          user_code: 'ABCD-2345',
          expires_at: new Date(Date.now() + 60_000).toISOString(),
          status: 'approved',
          user_id: 'user-1',
          user_email: 'user@example.com',
        },
      ])
      .mockResolvedValueOnce([{ account_status: 'active' }]);
    mocks.checkPassword.mockRejectedValueOnce(createError.serviceUnavailable('Try again'));

    const response = await POST(
      new NextRequest('https://agiworkforce.com/api/auth/device/token', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ device_code: '0a9ae561-8447-4ce4-afca-1c205d69bbad' }),
      }),
    );

    expect(response.status).toBe(503);
    expect(mocks.checkPassword).toHaveBeenCalledExactlyOnceWith('user-1');
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('binds the credential to the workspace the account was in when it paired', async () => {
    // Without the binding, removing this member from any one workspace revokes
    // the device credentials they hold for every other one.
    mocks.resolveActiveOrganizationId.mockResolvedValue('11111111-1111-4111-8111-111111111111');
    mocks.query
      .mockReset()
      .mockResolvedValueOnce([
        {
          device_id: '0a9ae561-8447-4ce4-afca-1c205d69bbad',
          user_code: 'ABCD-2345',
          expires_at: new Date(Date.now() + 60_000).toISOString(),
          status: 'approved',
          user_id: 'user-1',
          user_email: 'user@example.com',
        },
      ])
      .mockResolvedValueOnce([{ account_status: 'active' }])
      .mockResolvedValueOnce([{ status: 'consumed' }]);

    const response = await POST(
      new NextRequest('https://agiworkforce.com/api/auth/device/token', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://tauri.localhost' },
        body: JSON.stringify({ device_code: '0a9ae561-8447-4ce4-afca-1c205d69bbad' }),
      }),
    );

    expect(response.status).toBe(200);
    const [insertSql, insertParams] = mocks.execute.mock.calls[0] as [string, unknown[]];
    expect(String(insertSql)).toContain('organization_id');
    expect(insertParams).toContain('11111111-1111-4111-8111-111111111111');
  });

  it('returns pending status with CORS headers for the Tauri shell', async () => {
    const response = await POST(
      new NextRequest('https://agiworkforce.com/api/auth/device/token', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'https://tauri.localhost',
        },
        body: JSON.stringify({ device_code: '0a9ae561-8447-4ce4-afca-1c205d69bbad' }),
      }),
    );

    expect(response.status).toBe(403);
    expect(response.headers.get('access-control-allow-origin')).toBe('https://tauri.localhost');
    await expect(response.json()).resolves.toEqual({ error: 'authorization_pending' });
  });

  function poll(deviceCode = '0a9ae561-8447-4ce4-afca-1c205d69bbad') {
    return new NextRequest('https://agiworkforce.com/api/auth/device/token', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://tauri.localhost' },
      body: JSON.stringify({ device_code: deviceCode }),
    });
  }

  function codeRow(status: string) {
    return {
      device_id: '0a9ae561-8447-4ce4-afca-1c205d69bbad',
      device_name: 'AGI CLI',
      user_code: 'ABCD-2345',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      status,
      user_id: 'user-1',
      user_email: null,
    };
  }

  it('never mints a token for a code left in a state it cannot come back from', async () => {
    for (const status of ['denied', 'revoked', 'expired', 'consumed']) {
      mocks.query.mockReset().mockResolvedValue([codeRow(status)]);
      mocks.issueDeveloperToken.mockClear();

      const response = await POST(poll());

      expect(response.status, `${status} was not refused`).toBe(400);
      expect(mocks.issueDeveloperToken, `${status} minted a token`).not.toHaveBeenCalled();
    }
  });

  it('refuses an expired code by its deadline even before anything marks it', async () => {
    mocks.query
      .mockReset()
      .mockResolvedValue([
        { ...codeRow('approved'), expires_at: new Date(Date.now() - 1_000).toISOString() },
      ]);

    const response = await POST(poll());

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: 'expired_token' });
    expect(mocks.issueDeveloperToken).not.toHaveBeenCalled();
    expect(mocks.execute.mock.calls[0]?.[0]).toContain("status = 'expired'");
  });

  it('tells a client polling too fast to slow down, and names the interval', async () => {
    const { withRateLimit } = await import('@/lib/rate-limit');
    vi.mocked(withRateLimit).mockResolvedValueOnce(
      NextResponse.json(
        { error: 'Too many requests' },
        {
          status: 429,
          headers: { 'Retry-After': '9' },
        },
      ),
    );

    const response = await POST(poll());

    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('9');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    await expect(response.json()).resolves.toEqual({ error: 'slow_down', interval: 9 });
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('never suggests polling faster than the interval it advertised', async () => {
    const { withRateLimit } = await import('@/lib/rate-limit');
    vi.mocked(withRateLimit).mockResolvedValueOnce(
      NextResponse.json({ error: 'Too many requests' }, { status: 429 }),
    );

    const response = await POST(poll());
    const body = (await response.json()) as { interval: number };

    expect(body.interval).toBe(DEVICE_POLL_INTERVAL_SECONDS);
  });

  it('points a stale-assent poll at re-acceptance instead of burning the code', async () => {
    mocks.query.mockResolvedValueOnce([
      {
        device_id: '0a9ae561-8447-4ce4-afca-1c205d69bbad',
        user_code: 'ABCD-2345',
        expires_at: new Date(Date.now() + 60_000).toISOString(),
        status: 'approved',
        user_id: 'user-1',
        user_email: 'user@example.com',
      },
    ]);
    mocks.hasAcceptedCurrentTerms.mockResolvedValue(false);

    const response = await POST(
      new NextRequest('https://agiworkforce.com/api/auth/device/token', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://tauri.localhost' },
        body: JSON.stringify({ device_code: '0a9ae561-8447-4ce4-afca-1c205d69bbad' }),
      }),
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({
      error: 'terms_acceptance_required',
      terms_version: '2026-09-01',
      acceptance_url:
        'https://agiworkforce.com/login/complete?redirectTo=%2Fauth%2Fdevice%3Fuser_code%3DABCD-2345',
    });
    expect(mocks.issueDeveloperToken).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('refuses to exchange a QR-link row parked on the shared table', async () => {
    mocks.query.mockResolvedValueOnce([
      {
        device_id: '0a9ae561-8447-4ce4-afca-1c205d69bbad',
        user_code: 'A1B2C3D4E5F60718',
        expires_at: new Date(Date.now() + 60_000).toISOString(),
        status: 'approved',
        user_id: 'victim-1',
        user_email: 'victim@example.com',
      },
    ]);

    const response = await POST(
      new NextRequest('https://agiworkforce.com/api/auth/device/token', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://tauri.localhost' },
        body: JSON.stringify({ device_code: '0a9ae561-8447-4ce4-afca-1c205d69bbad' }),
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: 'invalid_grant' });
    expect(mocks.issueDeveloperToken).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it('issues nothing to an account suspended between approval and the poll', async () => {
    mocks.query
      .mockReset()
      .mockResolvedValueOnce([
        {
          device_id: '0a9ae561-8447-4ce4-afca-1c205d69bbad',
          user_code: 'ABCD-2345',
          expires_at: new Date(Date.now() + 60_000).toISOString(),
          status: 'approved',
          user_id: 'user-1',
          user_email: 'user@example.com',
        },
      ])
      .mockResolvedValueOnce([{ account_status: 'suspended' }]);

    const response = await POST(
      new NextRequest('https://agiworkforce.com/api/auth/device/token', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://tauri.localhost' },
        body: JSON.stringify({ device_code: '0a9ae561-8447-4ce4-afca-1c205d69bbad' }),
      }),
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: 'account_unavailable',
      reason: 'suspended',
      recovery_url: 'https://agiworkforce.com/appeal',
    });
    expect(mocks.issueDeveloperToken).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  describe('adult eligibility', () => {
    const ACCEPTANCE_URL =
      'https://agiworkforce.com/login/complete?redirectTo=%2Fauth%2Fdevice%3Fuser_code%3DABCD-2345';

    function approvedAccount() {
      mocks.query
        .mockReset()
        .mockResolvedValueOnce([codeRow('approved')])
        .mockResolvedValueOnce([{ account_status: 'active' }])
        .mockResolvedValueOnce([{ status: 'consumed' }]);
    }

    function expectCodeLeftUnconsumed() {
      expect(mocks.issueDeveloperToken).not.toHaveBeenCalled();
      expect(mocks.transaction).not.toHaveBeenCalled();
      expect(mocks.execute).not.toHaveBeenCalled();
      expect(mocks.query).toHaveBeenCalledTimes(2);
    }

    it('asks an account that was never asked its age to answer on web, in the terms-review shape clients follow', async () => {
      approvedAccount();
      mocks.adultEligibility.mockResolvedValue('unconfirmed');

      const response = await POST(poll());

      expect(response.status).toBe(403);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      const body = (await response.json()) as Record<string, unknown>;
      expect(body['error']).toBe('terms_acceptance_required');
      expect(body['review']).toBe('age');
      expect(body['acceptance_url']).toBe(ACCEPTANCE_URL);
      expect(String(body['error_description'])).toContain(ACCEPTANCE_URL);
      expect(mocks.adultEligibility).toHaveBeenCalledWith('user-1');
      expectCodeLeftUnconsumed();
    });

    it('treats an admission recorded under the earlier 13 and over minimum as not confirmed', async () => {
      const { adultEligibilityStateOf } = await vi.importActual<AdultEligibilityModule>(
        '@/lib/server/adult-eligibility',
      );
      approvedAccount();
      mocks.adultEligibility.mockResolvedValue(
        adultEligibilityStateOf({
          adult_eligibility_outcome: 'eligible',
          adult_eligibility_minimum_age: 13,
        }),
      );

      const response = await POST(poll());

      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toMatchObject({
        error: 'terms_acceptance_required',
        review: 'age',
      });
      expectCodeLeftUnconsumed();
    });

    it('tells an account that declared an age under the minimum it is unavailable', async () => {
      approvedAccount();
      mocks.adultEligibility.mockResolvedValue('ineligible');

      const response = await POST(poll());

      expect(response.status).toBe(403);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      const body = (await response.json()) as Record<string, unknown>;
      expect(body['error']).toBe('account_unavailable');
      expect(body['recovery_url']).toBe(ACCEPTANCE_URL);
      expect(typeof body['error_description']).toBe('string');
      expectCodeLeftUnconsumed();
    });

    it('asks the client to try again, and issues nothing, when the decision cannot be read', async () => {
      approvedAccount();
      mocks.adultEligibility.mockRejectedValue(new Error('database offline'));

      const response = await POST(poll());

      expect(response.status).toBe(503);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      await expect(response.json()).resolves.toMatchObject({ error: 'temporarily_unavailable' });
      expectCodeLeftUnconsumed();
    });

    it('is not asked for a code the poll refuses for another reason first', async () => {
      mocks.query.mockReset().mockResolvedValue([codeRow('denied')]);

      const response = await POST(poll());

      expect(response.status).toBe(400);
      expect(mocks.adultEligibility).not.toHaveBeenCalled();
    });
  });
});

type AdultEligibilityModule = typeof import('@/lib/server/adult-eligibility');
