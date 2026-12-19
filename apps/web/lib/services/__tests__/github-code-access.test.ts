import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

type ActiveWorkspaceModule = typeof import('@/lib/services/active-workspace-service');
type PolicyServiceModule = typeof import('@/lib/services/organization-policy-service');
type CollectionStateModule = typeof import('@/lib/services/enterprise-collection-state');
type SpendLimitModule = typeof import('@/lib/services/spend-limit-service');
type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');

// X is the installer's active workspace; it never saved an admin policy and its
// spend limit is reached. Y is the installer's other (funding) workspace.
const ORG_X = '11111111-1111-4111-8111-111111111111';
const ORG_Y = '22222222-2222-4222-8222-222222222222';

const mocks = vi.hoisted(() => ({
  activeOrganization: vi.fn(),
  evaluateSpendLimit: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/security-audit', () => ({ recordAuditEvent: async () => undefined }));
vi.mock('@/lib/services/active-workspace-service', async (importOriginal) => ({
  ...(await importOriginal<ActiveWorkspaceModule>()),
  resolveActiveOrganizationId: (...args: unknown[]) => mocks.activeOrganization(...args),
}));
vi.mock('@/lib/services/organization-policy-service', async (importOriginal) => ({
  ...(await importOriginal<PolicyServiceModule>()),
  readLayeredOrganizationPolicy: async () => null,
}));
vi.mock('@/lib/services/enterprise-collection-state', async (importOriginal) => {
  const actual = await importOriginal<CollectionStateModule>();
  return {
    ...actual,
    readOrganizationCollectionState: async () => actual.CURRENT_COLLECTION_STATE,
  };
});
vi.mock('@/lib/services/enterprise-funding-organization', () => ({
  resolveEnterpriseFundingOrganizationId: async () => ORG_Y,
}));
vi.mock('@/lib/services/governing-organizations', () => ({
  resolveGoverningOrganizationIds: async () => [ORG_Y, ORG_X],
}));
vi.mock('@/lib/services/spend-limit-service', async (importOriginal) => ({
  ...(await importOriginal<SpendLimitModule>()),
  evaluateSpendLimit: (...args: unknown[]) => mocks.evaluateSpendLimit(...args),
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementResolutionModule>()),
  resolveEntitlementBundle: async () => ({ plan: 'premium', subscription: null }),
}));

import { authorizeGitHubCodeWork } from '../github-code-access';

const db = { query: vi.fn(async () => []) } as unknown as DatabaseAdapter;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.activeOrganization.mockResolvedValue(ORG_X);
  mocks.evaluateSpendLimit.mockImplementation(async (organizationId: string | null) =>
    organizationId === ORG_X
      ? { allowed: false, code: 'spend_limit_reached', reason: 'X has reached its monthly cap.' }
      : { allowed: true, code: 'allowed', reason: '' },
  );
});

describe('authorizeGitHubCodeWork workspace scope', () => {
  it('governs by the active workspace even when it never saved Code controls', async () => {
    const access = await authorizeGitHubCodeWork(db, 'installer', {
      act: 'review_pull_request',
    });

    expect(access).toMatchObject({
      allowed: false,
      refusal: 'managed_compute',
      code: 'spend_limit_reached',
      organizationId: ORG_X,
    });
    expect(mocks.evaluateSpendLimit).toHaveBeenCalledWith(ORG_X);
  });

  it('admits the work under the active workspace once its limit allows it', async () => {
    mocks.evaluateSpendLimit.mockResolvedValue({ allowed: true, code: 'allowed', reason: '' });

    const access = await authorizeGitHubCodeWork(db, 'installer', {
      act: 'open_cloud_session',
      surface: 'api',
    });

    expect(access).toEqual({ allowed: true, planTier: 'premium', organizationId: ORG_X });
  });

  it('asks about the personal workspace only when no workspace is active', async () => {
    mocks.activeOrganization.mockResolvedValue(null);
    mocks.evaluateSpendLimit.mockResolvedValue({ allowed: true, code: 'allowed', reason: '' });

    const access = await authorizeGitHubCodeWork(db, 'installer', {
      act: 'review_pull_request',
    });

    expect(access).toMatchObject({ allowed: true, organizationId: null });
  });

  it('refuses by throwing when the active workspace cannot be resolved', async () => {
    mocks.activeOrganization.mockRejectedValue(new Error('membership store unavailable'));

    await expect(
      authorizeGitHubCodeWork(db, 'installer', { act: 'review_pull_request' }),
    ).rejects.toThrow();
  });
});
