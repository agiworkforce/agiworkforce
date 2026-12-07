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
  deleteConnection: vi.fn(),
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
  deleteConnection: (...args: unknown[]) => mocks.deleteConnection(...args),
}));

import { DELETE, GET, POST } from '../route';
import { GET as GET_ONE, PATCH } from '../[id]/route';
import { POST as VERIFY_POST, PUT as VERIFY_PUT } from '../verify-domain/route';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const CONNECTION_ID = '22222222-2222-4222-8222-222222222222';

function call(path: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(`https://app.test/api/admin/sso${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getClerkAuthUser.mockResolvedValue({ userId: 'org-owner' });
});

describe('/api/admin/sso while single sign-on is Coming soon', () => {
  it('ships in the Coming soon state', () => {
    expect(enterpriseSsoReleased()).toBe(false);
  });

  const refused: Array<[string, () => Promise<Response>]> = [
    ['list', () => GET(call(`?orgId=${ORG_ID}`, 'GET'))],
    [
      'create',
      () =>
        POST(
          call('', 'POST', {
            organization_id: ORG_ID,
            provider_type: 'oidc',
            domain: 'example.com',
            oidc_discovery_url: 'https://idp.example.com/.well-known/openid-configuration',
            oidc_client_id: 'client',
          }),
        ),
    ],
    ['delete', () => DELETE(call(`?id=${CONNECTION_ID}&orgId=${ORG_ID}`, 'DELETE'))],
    [
      'read one',
      () =>
        GET_ONE(call(`/${CONNECTION_ID}?orgId=${ORG_ID}`, 'GET'), {
          params: Promise.resolve({ id: CONNECTION_ID }),
        }),
    ],
    [
      'update one',
      () =>
        PATCH(call(`/${CONNECTION_ID}`, 'PATCH', { organization_id: ORG_ID, is_active: true }), {
          params: Promise.resolve({ id: CONNECTION_ID }),
        }),
    ],
    [
      'verify a domain',
      () => VERIFY_POST(call('/verify-domain', 'POST', { connection_id: CONNECTION_ID })),
    ],
    [
      'confirm a domain',
      () => VERIFY_PUT(call('/verify-domain', 'PUT', { connection_id: CONNECTION_ID })),
    ],
  ];

  it.each(refused)('refuses to %s and touches nothing', async (_label, send) => {
    const response = await send();

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: ENTERPRISE_SSO_COMING_SOON_MESSAGE,
      code: ENTERPRISE_SSO_COMING_SOON_CODE,
    });
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.execute).not.toHaveBeenCalled();
    expect(mocks.deleteConnection).not.toHaveBeenCalled();
  });
});
