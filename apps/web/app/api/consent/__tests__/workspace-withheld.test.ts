import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { PRODUCT_ANALYTICS_CONSENT_PURPOSE } from '@agiworkforce/types';

type RateLimitModule = typeof import('@/lib/rate-limit');
type ApiAuthModule = typeof import('@/lib/api-auth');
type ConsentRecordsModule = typeof import('@/lib/server/consent-records');
type PolicyGateModule = typeof import('@/lib/services/organization-policy-gate');
type NeonDbModule = typeof import('@/lib/server/neon-db');

const permits = vi.hoisted(() => vi.fn(async () => true));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ApiAuthModule>()),
  getClerkAuthUser: vi.fn(async () => ({ userId: 'user-1' })),
}));
vi.mock('@/lib/server/consent-records', async (importOriginal) => ({
  ...(await importOriginal<ConsentRecordsModule>()),
  readUserConsents: vi.fn(async () => []),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: vi.fn(() => ({})),
}));
vi.mock('@/lib/services/organization-policy-gate', async (importOriginal) => ({
  ...(await importOriginal<PolicyGateModule>()),
  workspacesPermitProductAnalytics: permits,
}));

const { GET } = await import('../route');

const withheld = async () => {
  const response = await GET(new NextRequest('https://agiworkforce.com/api/consent'));
  expect(response.status).toBe(200);
  return ((await response.json()) as { withheldByWorkspace?: string[] }).withheldByWorkspace;
};

describe('GET /api/consent under a workspace that turned product analytics off', () => {
  beforeEach(() => {
    permits.mockReset().mockResolvedValue(true);
  });

  it('names analytics as withheld, so the browser stops what it had allowed', async () => {
    permits.mockResolvedValue(false);
    expect(await withheld()).toEqual([PRODUCT_ANALYTICS_CONSENT_PURPOSE]);
  });

  it('withholds nothing when every workspace permits it', async () => {
    expect(await withheld()).toEqual([]);
  });

  it('withholds analytics while the policy cannot be read, so a block never looks lifted', async () => {
    permits.mockRejectedValue(new Error('down'));
    expect(await withheld()).toEqual([PRODUCT_ANALYTICS_CONSENT_PURPOSE]);
  });
});
