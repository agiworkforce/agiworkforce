import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  familyLock: vi.fn(),
  execute: vi.fn(),
  transaction: vi.fn(),
  issueDeveloperToken: vi.fn(),
  notifyCompromised: vi.fn(),
  recordAuditEvent: vi.fn(async (..._args: unknown[]) => undefined),
  presentedOwner: vi.fn(),
  checkPassword: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: () => ({
    query: (...args: unknown[]) => mocks.presentedOwner(...args),
    transaction: (...args: unknown[]) => mocks.transaction(...args),
  }),
}));
vi.mock('@/lib/server/device-password-change', () => ({
  requireDeviceSignInsNewerThanPassword: (...args: unknown[]) => mocks.checkPassword(...args),
  endDeviceSignInsOlderThanPassword: vi.fn(),
}));
vi.mock('@/lib/server/developer-token', () => ({
  issueDeveloperToken: (...args: unknown[]) => mocks.issueDeveloperToken(...args),
}));
vi.mock('@/lib/services/account-activity-notifications', () => ({
  notifyDeviceCredentialCompromised: (...args: unknown[]) => mocks.notifyCompromised(...args),
}));
vi.mock('@/lib/security-audit', () => ({
  recordAuditEvent: (...args: unknown[]) => mocks.recordAuditEvent(...args),
  logRateLimitExceeded: vi.fn(async () => undefined),
  BLOCK_APPEAL_PATH: '/support',
}));
vi.mock('@/lib/server/claimed-user-scope-db', () => ({
  createClaimedUserScopedDb: (_db: unknown, scope: unknown) => ({ scope }),
}));

import { ACCOUNT_MINIMUM_AGE } from '@agiworkforce/types';

import { createError } from '@/lib/errors';
import { hashDeviceRefreshToken } from '@/lib/server/device-refresh-token';
import { CURRENT_TERMS_VERSION } from '@/lib/server/terms';
import { POST } from './route';

const CURRENT_TOKEN = 'current-refresh-token-with-more-than-forty-random-characters';

function request(refreshToken: string = CURRENT_TOKEN) {
  return new NextRequest('https://agiworkforce.com/api/auth/device/refresh', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'https://tauri.localhost',
    },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
}

describe('POST /api/auth/device/refresh', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.execute.mockResolvedValue(1);
    mocks.presentedOwner.mockResolvedValue([{ user_id: 'user-1' }]);
    mocks.checkPassword.mockResolvedValue(undefined);
    mocks.notifyCompromised.mockResolvedValue(undefined);
    mocks.recordAuditEvent.mockResolvedValue(undefined);
    mocks.issueDeveloperToken.mockReturnValue({
      accessToken: 'next-access-token',
      expiresIn: 604800,
    });
    mocks.familyLock.mockResolvedValue([
      { family_id: '22222222-2222-4222-8222-222222222222', revoked_at: null },
    ]);
    mocks.transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        query: (...args: unknown[]) =>
          /^\s*insert into public\.device_refresh_token_families \(family_id, user_id\)\s/.test(
            String(args[0]),
          )
            ? mocks.familyLock(...args)
            : mocks.query(...args),
        execute: (...args: unknown[]) => mocks.execute(...args),
      }),
    );
  });

  function healthyRow() {
    return {
      id: '11111111-1111-4111-8111-111111111111',
      family_id: '22222222-2222-4222-8222-222222222222',
      user_id: 'user-1',
      user_email: null,
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      used_at: null,
      revoked_at: null,
      owner_missing: false,
      owner_deletion_scheduled_for: null,
      owner_terms_version: CURRENT_TERMS_VERSION,
      owner_terms_accepted_at: new Date().toISOString(),
      owner_adult_eligibility_outcome: 'eligible',
      owner_adult_eligibility_minimum_age: ACCOUNT_MINIMUM_AGE,
    };
  }

  it('locks the family before it locks the presented token', async () => {
    mocks.query
      .mockResolvedValueOnce([healthyRow()])
      .mockResolvedValueOnce([{ id: '33333333-3333-4333-8333-333333333333' }]);

    await POST(request());

    expect(mocks.familyLock).toHaveBeenCalledTimes(1);
    expect(mocks.familyLock.mock.calls[0]?.[1]).toEqual([hashDeviceRefreshToken(CURRENT_TOKEN)]);
    expect(mocks.familyLock.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.query.mock.invocationCallOrder[0]!,
    );
  });

  it('checks the credential against the last password change before it is spent', async () => {
    mocks.query
      .mockResolvedValueOnce([healthyRow()])
      .mockResolvedValueOnce([{ id: '33333333-3333-4333-8333-333333333333' }]);

    await POST(request());

    expect(mocks.presentedOwner.mock.calls[0]?.[1]).toEqual([
      hashDeviceRefreshToken(CURRENT_TOKEN),
    ]);
    expect(mocks.checkPassword).toHaveBeenCalledExactlyOnceWith('user-1');
    expect(mocks.checkPassword.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.transaction.mock.invocationCallOrder[0]!,
    );
  });

  it('leaves the credential unspent when that check cannot be made', async () => {
    mocks.checkPassword.mockRejectedValueOnce(createError.serviceUnavailable('Try again'));

    const response = await POST(request());

    expect(response.status).toBe(503);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('asks the provider nothing about a credential that can no longer be renewed', async () => {
    mocks.presentedOwner.mockResolvedValue([]);
    mocks.familyLock.mockResolvedValueOnce([]);

    const response = await POST(request());

    expect(response.status).toBe(400);
    expect(mocks.checkPassword).not.toHaveBeenCalled();
  });

  it('tells a suspended account why and where to appeal, and issues nothing', async () => {
    mocks.query.mockResolvedValueOnce([{ ...healthyRow(), owner_account_status: 'suspended' }]);

    const response = await POST(request());

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: 'account_unavailable',
      reason: 'suspended',
      recovery_url: expect.stringMatching(/\/appeal$/),
    });
    expect(mocks.issueDeveloperToken).not.toHaveBeenCalled();
  });

  it('refuses to rotate a family that an unlink or sign-out has ended, and issues nothing', async () => {
    mocks.familyLock.mockResolvedValueOnce([
      { family_id: '22222222-2222-4222-8222-222222222222', revoked_at: new Date().toISOString() },
    ]);
    mocks.query.mockResolvedValueOnce([healthyRow()]);

    const response = await POST(request());

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: 'invalid_grant' });
    expect(mocks.issueDeveloperToken).not.toHaveBeenCalled();
    expect(mocks.query).toHaveBeenCalledTimes(1);
    const tidy = mocks.execute.mock.calls[0];
    expect(String(tidy?.[0])).toMatch(/SET revoked_at = COALESCE\(revoked_at, \$2\)/);
    expect(tidy?.[1]).toEqual([
      '22222222-2222-4222-8222-222222222222',
      expect.any(String),
      'user-1',
    ]);
  });

  it('still records a replay into an ended family as a compromise', async () => {
    mocks.familyLock.mockResolvedValueOnce([
      { family_id: '22222222-2222-4222-8222-222222222222', revoked_at: new Date().toISOString() },
    ]);
    mocks.query
      .mockResolvedValueOnce([{ ...healthyRow(), used_at: new Date().toISOString() }])
      .mockResolvedValueOnce([]);

    await POST(request());

    expect(mocks.execute.mock.calls.some(([sql]) => /set compromised_at/.test(String(sql)))).toBe(
      true,
    );
  });

  it('treats a token with no row as invalid without reading further', async () => {
    mocks.familyLock.mockResolvedValueOnce([]);

    const response = await POST(request());

    expect(response.status).toBe(400);
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('rotates a valid token and stores only the next token hash', async () => {
    mocks.query
      .mockResolvedValueOnce([
        {
          id: '11111111-1111-4111-8111-111111111111',
          family_id: '22222222-2222-4222-8222-222222222222',
          user_id: 'user-1',
          user_email: 'user@example.com',
          expires_at: new Date(Date.now() + 60_000).toISOString(),
          used_at: null,
          revoked_at: null,
          owner_missing: false,
          owner_deletion_scheduled_for: null,
          owner_terms_version: CURRENT_TERMS_VERSION,
          owner_terms_accepted_at: new Date().toISOString(),
          owner_adult_eligibility_outcome: 'eligible',
          owner_adult_eligibility_minimum_age: ACCOUNT_MINIMUM_AGE,
        },
      ])
      .mockResolvedValueOnce([{ id: '33333333-3333-4333-8333-333333333333' }]);

    const response = await POST(request());
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(response.headers.get('access-control-allow-origin')).toBe('https://tauri.localhost');
    expect(body['access_token']).toBe('next-access-token');
    expect(body['refresh_token']).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(body['refresh_token']).not.toBe(CURRENT_TOKEN);
    expect(mocks.query.mock.calls[0]?.[1]).toEqual([hashDeviceRefreshToken(CURRENT_TOKEN)]);
    expect(mocks.issueDeveloperToken).toHaveBeenCalledWith({
      userId: 'user-1',
      email: 'user@example.com',
      sessionFamilyId: '22222222-2222-4222-8222-222222222222',
    });
    const insertParams = mocks.query.mock.calls[1]?.[1] as unknown[];
    expect(insertParams).not.toContain(body['refresh_token']);
    expect(insertParams[3]).toBe(hashDeviceRefreshToken(String(body['refresh_token'])));
  });

  function replayedRow() {
    return {
      id: '11111111-1111-4111-8111-111111111111',
      family_id: '22222222-2222-4222-8222-222222222222',
      user_id: 'user-1',
      user_email: null,
      device_name: 'Work laptop',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      used_at: new Date().toISOString(),
      revoked_at: null,
      owner_missing: false,
      owner_deletion_scheduled_for: null,
      owner_terms_version: CURRENT_TERMS_VERSION,
      owner_terms_accepted_at: new Date().toISOString(),
      owner_adult_eligibility_outcome: 'eligible',
      owner_adult_eligibility_minimum_age: ACCOUNT_MINIMUM_AGE,
    };
  }

  it('revokes the whole family when a spent token is replayed', async () => {
    mocks.query.mockResolvedValueOnce([replayedRow()]).mockResolvedValueOnce([{ id: 'revoked-1' }]);

    const response = await POST(request());

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: 'invalid_grant' });
    const revoke = mocks.query.mock.calls[1];
    expect(revoke?.[0]).toMatch(/set revoked_at/);
    expect(revoke?.[1]?.[0]).toBe('22222222-2222-4222-8222-222222222222');
    expect(revoke?.[1]?.[1]).toBe('user-1');
    expect(mocks.issueDeveloperToken).not.toHaveBeenCalled();
  });

  it('records why the family ended, so a theft is not read back as a sign-out', async () => {
    mocks.query.mockResolvedValueOnce([replayedRow()]).mockResolvedValueOnce([{ id: 'revoked-1' }]);

    await POST(request());

    const compromise = mocks.execute.mock.calls.find(([sql]) =>
      /set compromised_at/.test(String(sql)),
    );
    expect(
      compromise,
      'a replayed credential leaves no record of why the family ended',
    ).toBeDefined();
    expect(compromise?.[1]).toEqual([
      '22222222-2222-4222-8222-222222222222',
      'user-1',
      expect.any(String),
      'replayed',
    ]);
  });

  it('leaves the replay in the audit trail, named as a replay', async () => {
    mocks.query.mockResolvedValueOnce([replayedRow()]).mockResolvedValueOnce([{ id: 'revoked-1' }]);

    await POST(request());

    expect(mocks.recordAuditEvent).toHaveBeenCalledTimes(1);
    const [event] = mocks.recordAuditEvent.mock.calls[0] as unknown as [Record<string, unknown>];
    expect(event['eventType']).toBe('refresh_family_compromised');
    expect(event['userId']).toBe('user-1');
    expect(event['severity']).toBe('critical');
    expect(event['detail']).toMatchObject({ reason: 'replayed', status: 'recorded' });
    expect(JSON.stringify(event)).not.toContain('22222222-2222-4222-8222-222222222222');
  });

  it('records the rotation of a healthy credential as no security event at all', async () => {
    mocks.query
      .mockResolvedValueOnce([{ ...replayedRow(), used_at: null }])
      .mockResolvedValueOnce([{ id: '33333333-3333-4333-8333-333333333333' }]);

    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled();
  });

  it('tells the account holder, without naming the credential', async () => {
    mocks.query.mockResolvedValueOnce([replayedRow()]).mockResolvedValueOnce([{ id: 'revoked-1' }]);

    await POST(request());

    expect(mocks.notifyCompromised).toHaveBeenCalledTimes(1);
    const [, notice] = mocks.notifyCompromised.mock.calls[0] as [unknown, Record<string, unknown>];
    expect(notice['userId']).toBe('user-1');
    expect(notice['deviceName']).toBe('Work laptop');
    expect(notice['sessionRef']).not.toContain('22222222');
    expect(notice['sessionRef']).not.toContain(CURRENT_TOKEN);
  });

  it('answers the client even when the notice cannot be recorded', async () => {
    mocks.query.mockResolvedValueOnce([replayedRow()]).mockResolvedValueOnce([{ id: 'revoked-1' }]);
    mocks.notifyCompromised.mockRejectedValueOnce(new Error('notifications unavailable'));

    const response = await POST(request());

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: 'invalid_grant' });
  });

  it('withholds a token from an account with no terms acceptance on record', async () => {
    mocks.query.mockResolvedValueOnce([
      {
        id: '11111111-1111-4111-8111-111111111111',
        family_id: '22222222-2222-4222-8222-222222222222',
        user_id: 'user-1',
        user_email: null,
        expires_at: new Date(Date.now() + 60_000).toISOString(),
        used_at: null,
        revoked_at: null,
        owner_missing: false,
        owner_deletion_scheduled_for: null,
        owner_terms_version: null,
        owner_terms_accepted_at: null,
        owner_adult_eligibility_outcome: 'eligible',
        owner_adult_eligibility_minimum_age: ACCOUNT_MINIMUM_AGE,
      },
    ]);

    const response = await POST(request());

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: 'terms_acceptance_required',
      terms_version: CURRENT_TERMS_VERSION,
    });
    expect(mocks.execute).not.toHaveBeenCalled();
    expect(mocks.issueDeveloperToken).not.toHaveBeenCalled();
  });

  describe('adult eligibility', () => {
    const REVIEW_URL = 'https://agiworkforce.com/login/complete?redirectTo=%2F';
    const LEGACY_MINIMUM_AGE = 13;

    function rowWithDecision(outcome: string | null, minimumAge: number | null) {
      return {
        ...healthyRow(),
        user_email: 'user@example.com',
        owner_adult_eligibility_outcome: outcome,
        owner_adult_eligibility_minimum_age: minimumAge,
      };
    }

    function expectFamilyIntactAndNothingIssued() {
      expect(mocks.issueDeveloperToken).not.toHaveBeenCalled();
      expect(mocks.query).toHaveBeenCalledTimes(1);
      expect(mocks.execute).not.toHaveBeenCalled();
    }

    it('reads the account decision in the same locked query that reads the token', async () => {
      mocks.query
        .mockResolvedValueOnce([healthyRow()])
        .mockResolvedValueOnce([{ id: '33333333-3333-4333-8333-333333333333' }]);

      await POST(request());

      const sql = String(mocks.query.mock.calls[0]?.[0]);
      expect(sql).toContain('p.adult_eligibility_outcome AS owner_adult_eligibility_outcome');
      expect(sql).toContain(
        'p.adult_eligibility_minimum_age AS owner_adult_eligibility_minimum_age',
      );
    });

    it.each([
      ['an account nobody has asked', null, null],
      [
        'an admission recorded under the earlier 13 and over minimum',
        'eligible',
        LEGACY_MINIMUM_AGE,
      ],
      ['an admission with no minimum recorded', 'eligible', null],
      ['an outcome the server does not know', 'verified', ACCOUNT_MINIMUM_AGE],
    ])(
      'asks %s to answer its age on web and rotates nothing',
      async (_label, outcome, minimumAge) => {
        mocks.query.mockResolvedValueOnce([rowWithDecision(outcome, minimumAge)]);

        const response = await POST(request());

        expect(response.status).toBe(403);
        expect(response.headers.get('Cache-Control')).toBe('no-store');
        await expect(response.json()).resolves.toMatchObject({
          error: 'terms_acceptance_required',
          review: 'age',
          acceptance_url: REVIEW_URL,
          error_description: expect.stringContaining(REVIEW_URL),
        });
        expectFamilyIntactAndNothingIssued();
      },
    );

    it('tells an account that declared an age under the minimum it is unavailable, whatever minimum it was refused under', async () => {
      mocks.query.mockResolvedValueOnce([rowWithDecision('ineligible', LEGACY_MINIMUM_AGE)]);

      const response = await POST(request());

      expect(response.status).toBe(403);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      const body = (await response.json()) as Record<string, unknown>;
      expect(body['error']).toBe('account_unavailable');
      expect(body['recovery_url']).toBe(REVIEW_URL);
      expect(typeof body['error_description']).toBe('string');
      expectFamilyIntactAndNothingIssued();
    });

    it('rotates the very same credential once the account has answered its age', async () => {
      mocks.query.mockResolvedValueOnce([rowWithDecision(null, null)]);
      const withheld = await POST(request());
      expect(withheld.status).toBe(403);

      mocks.query.mockReset();
      mocks.query
        .mockResolvedValueOnce([rowWithDecision('eligible', ACCOUNT_MINIMUM_AGE)])
        .mockResolvedValueOnce([{ id: '33333333-3333-4333-8333-333333333333' }]);

      const resumed = await POST(request());

      expect(resumed.status).toBe(200);
      expect(mocks.issueDeveloperToken).toHaveBeenCalledWith({
        userId: 'user-1',
        email: 'user@example.com',
        sessionFamilyId: '22222222-2222-4222-8222-222222222222',
      });
    });

    it('names the terms first when the account owes both', async () => {
      mocks.query.mockResolvedValueOnce([
        {
          ...rowWithDecision(null, null),
          owner_terms_version: null,
          owner_terms_accepted_at: null,
        },
      ]);

      const response = await POST(request());

      expect(response.status).toBe(403);
      const body = (await response.json()) as Record<string, unknown>;
      expect(body['error']).toBe('terms_acceptance_required');
      expect(body['terms_version']).toBe(CURRENT_TERMS_VERSION);
      expect(body['review']).toBeUndefined();
      expectFamilyIntactAndNothingIssued();
    });
  });

  it('rejects malformed credentials before opening a transaction', async () => {
    const response = await POST(request('short'));
    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});

type ImportedModule0 = typeof import('@/lib/rate-limit');
