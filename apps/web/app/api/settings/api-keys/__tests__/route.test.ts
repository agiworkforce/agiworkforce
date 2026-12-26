import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { mockGetUserScopedDb, mockQuery, mockExecute, mockAudit, mockNotice, mockPlanTier } =
  vi.hoisted(() => ({
    mockGetUserScopedDb: vi.fn(),
    mockPlanTier: vi.fn(),
    mockQuery: vi.fn(),
    mockExecute: vi.fn(async (..._args: unknown[]) => 1),
    mockAudit: vi.fn(async () => {}),
    mockNotice: vi.fn(async (..._args: unknown[]) => {}),
  }));

type AccountActivityModule = typeof import('@/lib/services/account-activity-notifications');
vi.mock('@/lib/services/account-activity-notifications', async (importOriginal) => ({
  ...(await importOriginal<AccountActivityModule>()),
  notifyIdentitySecurityEvent: (...args: unknown[]) => mockNotice(...args),
}));

vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: (...args: unknown[]) => mockGetUserScopedDb(...args),
}));
vi.mock('@/lib/services/entitlement-resolution', async () => ({
  ...(await vi.importActual<EntitlementResolutionModule>('@/lib/services/entitlement-resolution')),
  resolveEntitledPlanTier: (...args: unknown[]) => mockPlanTier(...args),
}));
const ageDecision = vi.hoisted(() => ({
  state: 'confirmed' as 'confirmed' | 'confirmation_required' | 'ineligible',
  unreadable: false,
}));
type AdultEligibilityOriginalModule = typeof import('@/lib/server/adult-eligibility');
vi.mock('@/lib/server/adult-eligibility', async (importOriginal) => ({
  ...(await importOriginal<AdultEligibilityOriginalModule>()),
  readAdultEligibilityState: vi.fn(async () => {
    if (ageDecision.unreadable) throw new Error('adult eligibility unreadable');
    return ageDecision.state;
  }),
}));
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

process.env['CSRF_SECRET'] = 'api-key-reveal-step-up-secret-long-enough';

type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');

import {
  BILLING_PLAN_PRICING,
  billingPlanCapabilityWireTiers,
  canUseBillingPlanCapability,
  type BillingPlanTier,
} from '@agiworkforce/types';
import { STEP_UP_TOKEN_HEADER } from '@/lib/server/step-up-auth';
import { createStepUpGrant } from '@/lib/server/step-up/grant-token';
import { GET, POST } from '../route';
import { DELETE } from '../[keyId]/route';

const KEY_ID = '11111111-2222-4333-8444-555555555555';
const PLAN_WITH_API = billingPlanCapabilityWireTiers('managed_api')[0] as BillingPlanTier;
const PLAN_WITHOUT_API = (Object.keys(BILLING_PLAN_PRICING) as BillingPlanTier[]).find(
  (plan) => !canUseBillingPlanCapability(plan, 'managed_api'),
) as BillingPlanTier;

function req(url = 'http://localhost:3000/api/settings/api-keys', init?: RequestInit) {
  return new Request(url, init) as never;
}

function params(keyId: string) {
  return { params: Promise.resolve({ keyId }) };
}

function createRequest(body: Record<string, unknown>) {
  const { token } = createStepUpGrant({
    userId: 'user-1',
    action: 'api_credential.reveal',
    resourceId: null,
    method: 'first_factor',
  });
  return req('http://localhost:3000/api/settings/api-keys', {
    method: 'POST',
    headers: { [STEP_UP_TOKEN_HEADER]: token },
    body: JSON.stringify(body),
  });
}

function createdRow(expiresAt: string | null) {
  return {
    id: KEY_ID,
    user_id: 'user-1',
    name: 'New key',
    key_hash: 'hash',
    key_prefix: 'abc123',
    scopes: ['models:read'],
    last_used_at: null,
    expires_at: expiresAt,
    revoked_at: null,
    created_at: '2026-06-01T00:00:00.000Z',
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  ageDecision.state = 'confirmed';
  ageDecision.unreadable = false;
  mockPlanTier.mockResolvedValue(PLAN_WITH_API);
  let active = false;
  const outerQuery = (sql: string, params: unknown[]) => {
    if (active || /insert into api_keys/i.test(sql)) {
      throw new Error('Key insertion must use the owned transaction');
    }
    return mockQuery(sql, params);
  };
  mockGetUserScopedDb.mockResolvedValue({
    db: {
      query: outerQuery,
      execute: (...args: unknown[]) => {
        if (active) throw new Error('Outer execute during transaction');
        return mockExecute(...args);
      },
      transaction: async (callback: (tx: unknown) => Promise<unknown>) => {
        if (active) throw new Error('Nested transaction');
        active = true;
        let open = true;
        const tx = {
          query: (sql: string, params: unknown[]) => {
            if (!open) throw new Error('Transaction handle escaped');
            if (!/insert into api_keys/i.test(sql)) throw new Error('Unexpected transaction query');
            return mockQuery(sql, params);
          },
          execute: () => {
            throw new Error('Unexpected transaction execute');
          },
          transaction: () => {
            throw new Error('Nested transaction');
          },
          withUser: () => {
            throw new Error('Transaction scope escape');
          },
          withOrg: () => {
            throw new Error('Transaction scope escape');
          },
        };
        try {
          return await callback(tx);
        } finally {
          open = false;
          active = false;
        }
      },
    },
    userId: 'user-1',
    organizationId: null,
  });
});

describe('listing API keys', () => {
  it('scopes the query to the caller under the rls-scoped connection', async () => {
    mockQuery.mockResolvedValue([
      {
        id: KEY_ID,
        name: 'CI key',
        key_prefix: 'abc123',
        scopes: ['models:read'],
        created_at: '2026-06-01T00:00:00.000Z',
        last_used_at: null,
      },
    ]);

    const response = await GET(req());

    expect(response.status).toBe(200);
    expect(mockGetUserScopedDb).toHaveBeenCalledWith(expect.anything());
    expect(mockQuery.mock.calls[0]?.[1]).toEqual(['user-1']);
    const body = (await response.json()) as { api_keys: Array<Record<string, unknown>> };
    expect(body.api_keys[0]).toMatchObject({ id: KEY_ID, name: 'CI key' });
  });
});

describe('creating an API key', () => {
  it('inserts scoped to the caller through the rls-scoped connection', async () => {
    mockQuery.mockResolvedValueOnce([{ count: '0' }]).mockResolvedValueOnce([
      {
        id: KEY_ID,
        user_id: 'user-1',
        name: 'New key',
        key_hash: 'hash',
        key_prefix: 'abc123',
        scopes: ['models:read'],
        last_used_at: null,
        expires_at: null,
        revoked_at: null,
        created_at: '2026-06-01T00:00:00.000Z',
      },
    ]);

    const response = await POST(createRequest({ name: 'New key', scopes: ['models:read'] }));

    expect(response.status).toBe(201);
    expect(mockQuery.mock.calls[0]?.[1]).toEqual(['user-1']);
    expect(mockQuery.mock.calls[1]?.[1]).toEqual(expect.arrayContaining(['user-1', 'New key']));
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', eventType: 'api_key_created' }),
    );
    expect(mockNotice).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      userId: 'user-1',
      event: 'api_key_created',
      subjectRef: KEY_ID,
      context: 'The key is named “New key”.',
    });
  });

  it('still returns the new key when its notice cannot be sent', async () => {
    mockNotice.mockRejectedValueOnce(new Error('mail unavailable'));
    mockQuery.mockResolvedValueOnce([{ count: '0' }]).mockResolvedValueOnce([createdRow(null)]);

    const response = await POST(createRequest({ name: 'New key', scopes: ['models:read'] }));

    expect(response.status).toBe(201);
    expect(((await response.json()) as { full_key: string }).full_key).toMatch(/^sk_/);
  });

  it('writes no expiry when the caller asks for none', async () => {
    mockQuery.mockResolvedValueOnce([{ count: '0' }]).mockResolvedValueOnce([createdRow(null)]);

    const response = await POST(createRequest({ name: 'New key', scopes: ['models:read'] }));

    expect(response.status).toBe(201);
    expect(mockQuery.mock.calls[1]?.[1]).toHaveLength(7);
    expect((mockQuery.mock.calls[1]?.[1] as unknown[])[5]).toBeNull();
    expect((mockQuery.mock.calls[1]?.[1] as unknown[])[6]).toBeNull();
  }, 20000);

  it('carries the expiry the caller asked for into the insert and the response', async () => {
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    mockQuery
      .mockResolvedValueOnce([{ count: '0' }])
      .mockResolvedValueOnce([createdRow(expiresAt)]);

    const response = await POST(
      createRequest({ name: 'New key', scopes: ['models:read'], expiresAt }),
    );

    expect(response.status).toBe(201);
    expect((mockQuery.mock.calls[1]?.[1] as unknown[])[5]).toBe(expiresAt);
    const body = (await response.json()) as { api_key: { expires_at: string | null } };
    expect(body.api_key.expires_at).toBe(expiresAt);
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({ detail: expect.objectContaining({ expiresAt }) }),
    );
  }, 20000);

  it('refuses an expiry in the past without creating anything', async () => {
    mockQuery.mockResolvedValueOnce([{ count: '0' }]);

    const response = await POST(
      createRequest({
        name: 'New key',
        scopes: ['models:read'],
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      }),
    );

    expect(response.status).toBe(400);
    expect(mockQuery).not.toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO api_keys'),
      expect.anything(),
    );
    expect(mockAudit).not.toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'api_key_created' }),
    );
  });
});

describe('creating an API key on a plan without API access', () => {
  it('refuses with an upgrade and creates nothing', async () => {
    mockPlanTier.mockResolvedValue(PLAN_WITHOUT_API);

    const response = await POST(createRequest({ name: 'New key', scopes: ['models:read'] }));

    expect(response.status).toBe(403);
    const body = (await response.json()) as Record<string, unknown>;
    expect(JSON.stringify(body)).toContain('managed_api_plan_required');
    expect(mockQuery).not.toHaveBeenCalledWith(
      expect.stringMatching(/insert into api_keys/i),
      expect.anything(),
    );
    expect(mockAudit).not.toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'api_key_created' }),
    );
  });
});

describe('creating an API key without a current 18 and over decision', () => {
  const refusedCases = [
    ['an account still to be asked', 'confirmation_required', 'age_confirmation_required'],
    ['an account that is not eligible', 'ineligible', 'age_ineligible'],
  ] as const;

  it.each(refusedCases)('refuses %s and mints nothing', async (_label, state, code) => {
    ageDecision.state = state;

    const response = await POST(createRequest({ name: 'New key', scopes: ['models:read'] }));

    expect(response.status).toBe(403);
    const body = (await response.json()) as { error: { code: string }; minimum_age: number };
    expect(body.error.code).toBe(code);
    expect(body.minimum_age).toBe(18);
    expect(mockQuery).not.toHaveBeenCalled();
    expect(mockAudit).not.toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'api_key_created' }),
    );
  });

  it('refuses with a retry answer, not a key, when the decision cannot be read', async () => {
    ageDecision.unreadable = true;

    const response = await POST(createRequest({ name: 'New key', scopes: ['models:read'] }));

    expect(response.status).toBe(503);
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

describe('revoking an API key', () => {
  it('refuses to revoke a key the caller does not own', async () => {
    mockQuery.mockResolvedValue([{ id: KEY_ID, user_id: 'user-2', revoked_at: null }]);

    const response = await DELETE(
      new Request('http://localhost:3000/api/settings/api-keys/x', {
        method: 'DELETE',
      }) as never,
      params(KEY_ID),
    );

    expect(response.status).toBe(403);
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('revokes an owned key through the rls-scoped connection', async () => {
    mockQuery.mockResolvedValue([
      { id: KEY_ID, user_id: 'user-1', name: 'Old key', revoked_at: null },
    ]);

    const response = await DELETE(
      new Request('http://localhost:3000/api/settings/api-keys/x', {
        method: 'DELETE',
      }) as never,
      params(KEY_ID),
    );

    expect(response.status).toBe(200);
    expect(mockExecute).toHaveBeenCalledWith(expect.stringContaining('UPDATE api_keys'), [
      KEY_ID,
      'user-1',
    ]);
    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', eventType: 'api_key_revoked' }),
    );
    expect(mockNotice).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      userId: 'user-1',
      event: 'api_key_revoked',
      subjectRef: KEY_ID,
      context: 'The key was named “Old key”.',
    });
  });
});
