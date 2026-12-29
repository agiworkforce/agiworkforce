import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  ENTERPRISE_SSO_COMING_SOON_CODE,
  ENTERPRISE_SSO_COMING_SOON_MESSAGE,
  enterpriseSsoReleased,
} from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  getClerkAuthUser: vi.fn(),
  query: vi.fn(),
  execute: vi.fn(),
  provisionConnection: vi.fn(),
  updateConnection: vi.fn(),
  setConnectionActive: vi.fn(),
}));

type RateLimitOriginalModule = typeof import('@/lib/rate-limit');
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitOriginalModule>()),
  withRateLimit: vi.fn(async () => null),
}));
type CsrfOriginalModule = typeof import('@/lib/csrf');
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfOriginalModule>()),
  requireCsrfToken: vi.fn(async () => null),
}));
type LoggerOriginalModule = typeof import('@/lib/logger');
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerOriginalModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
type SecurityAuditOriginalModule = typeof import('@/lib/security-audit');
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditOriginalModule>()),
  logSecurityEvent: vi.fn(async () => undefined),
  recordAuditEvent: vi.fn(async () => undefined),
  BLOCK_APPEAL_PATH: '/support',
  logRateLimitExceeded: vi.fn(),
}));
type ApiAuthOriginalModule = typeof import('@/lib/api-auth');
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ApiAuthOriginalModule>()),
  getClerkAuthUser: (...args: unknown[]) => mocks.getClerkAuthUser(...args),
}));
type OrgEntitlementsOriginalModule = typeof import('@/lib/services/org-entitlements');
vi.mock('@/lib/services/org-entitlements', async (importOriginal) => ({
  ...(await importOriginal<OrgEntitlementsOriginalModule>()),
  resolveOrganizationEntitlementPlan: vi.fn(async () => 'enterprise'),
}));
type SsoAccessOriginalModule = typeof import('@/lib/server/sso/sso-access');
vi.mock('@/lib/server/sso/sso-access', async (importOriginal) => ({
  ...(await importOriginal<SsoAccessOriginalModule>()),
  requireSSOAdminAccess: vi.fn(async () => ({
    access: { plan: 'enterprise', canManageSSO: true },
    denial: null,
  })),
}));
type NeonDbOriginalModule = typeof import('@/lib/server/neon-db');
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbOriginalModule>()),
  getNeonDb: vi.fn(() => ({
    query: (...args: unknown[]) => mocks.query(...args),
    execute: (...args: unknown[]) => mocks.execute(...args),
  })),
}));
type ClerkEnterpriseConnectionsOriginalModule =
  typeof import('@/lib/server/sso/clerk-enterprise-connections');
vi.mock('@/lib/server/sso/clerk-enterprise-connections', async (importOriginal) => ({
  ...(await importOriginal<ClerkEnterpriseConnectionsOriginalModule>()),
  provisionConnection: (...args: unknown[]) => mocks.provisionConnection(...args),
  updateConnection: (...args: unknown[]) => mocks.updateConnection(...args),
  setConnectionActive: (...args: unknown[]) => mocks.setConnectionActive(...args),
}));

import { PATCH } from '../[id]/route';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const CONNECTION_ID = '22222222-2222-4222-8222-222222222222';

function patch(body: unknown): Promise<Response> {
  return PATCH(
    new NextRequest(`https://app.test/api/admin/sso/${CONNECTION_ID}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: CONNECTION_ID }) },
  );
}

function connection(active: boolean) {
  return {
    id: CONNECTION_ID,
    organization_id: ORG_ID,
    provider_type: 'saml',
    domain: 'example.com',
    display_name: null,
    metadata_url: 'https://idp.example.com/metadata',
    metadata_xml: null,
    oidc_discovery_url: null,
    oidc_client_id: null,
    attribute_mapping: {},
    is_active: active,
    domain_verified_at: '2026-12-01T00:00:00.000Z',
    domain_verification_token: null,
    clerk_connection_id: active ? 'ent_1' : null,
  };
}

function seed(active: boolean) {
  mocks.query.mockImplementation(async (sql: string) => {
    if (sql.startsWith('select role from organization_members')) return [{ role: 'owner' }];
    if (/^\s*update sso_connections/.test(sql)) return [connection(false)];
    return sql.includes('from sso_connections') ? [connection(active)] : [];
  });
}

const updates = () =>
  mocks.query.mock.calls.filter(([sql]) => /^\s*update sso_connections/.test(String(sql)));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getClerkAuthUser.mockResolvedValue({ userId: 'org-owner' });
});

describe('a single sign-on connection while single sign-on is Coming soon', () => {
  it('ships in the Coming soon state', () => {
    expect(enterpriseSsoReleased()).toBe(false);
  });

  it.each([
    ['switched on', false, { is_active: true }],
    ['changed while an earlier release left it on', true, { display_name: 'Okta' }],
  ])('is not %s, and the provider is never called', async (_label, active, body) => {
    seed(active);

    const response = await patch(body);

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: ENTERPRISE_SSO_COMING_SOON_MESSAGE,
      code: ENTERPRISE_SSO_COMING_SOON_CODE,
    });
    expect(updates()).toHaveLength(0);
    expect(mocks.provisionConnection).not.toHaveBeenCalled();
    expect(mocks.updateConnection).not.toHaveBeenCalled();
  });

  it('can be prepared while it stays off', async () => {
    seed(false);

    expect((await patch({ display_name: 'Okta' })).status).toBe(200);
    expect(updates()).toHaveLength(1);
    expect(mocks.provisionConnection).not.toHaveBeenCalled();
  });

  it('can still be switched off', async () => {
    seed(true);
    mocks.setConnectionActive.mockResolvedValue({ clerkConnectionId: 'ent_1', active: false });

    expect((await patch({ is_active: false })).status).toBe(200);
    expect(mocks.setConnectionActive).toHaveBeenCalledWith('ent_1', false);
  });
});
