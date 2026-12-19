import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockBuildCatalogueEntries = vi.fn();
const mockScopedDb = vi.fn();

type ModelCatalogueModule = typeof import('@/lib/server/model-catalogue');

vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn().mockResolvedValue(null) }));
vi.mock('@/lib/rate-limit-headers', () => ({
  withAdmittedRateLimitHeaders: (handler: unknown) => handler,
}));
vi.mock('@/lib/cors', () => ({
  handleCorsPreflightRequest: () => null,
  getCorsHeaders: () => ({}),
  getSecurityHeaders: () => ({}),
}));
vi.mock('@/lib/error-handler', () => ({
  withErrorHandler: (handler: unknown) => handler,
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: (...args: unknown[]) => mockScopedDb(...args),
}));
vi.mock('@/lib/services/entitlement-resolution', () => ({
  resolveEntitledPlanTier: () => Promise.resolve('premium'),
}));
vi.mock('@/lib/server/provider-training-opt-out', () => ({
  modelKeepsInputsOutOfTraining: () => true,
  readProviderTrainingOptOut: () => Promise.resolve(false),
}));
vi.mock('@/lib/feature-flags/capability-gate', () => ({
  readKillSwitchGate: () =>
    Promise.resolve({
      modelAllowed: () => true,
      providerAllowed: () => true,
      routeAllowed: () => true,
    }),
}));
vi.mock('@/lib/feature-flags/flag-evaluation-service', () => ({
  buildFlagSubject: () => ({}),
}));
vi.mock('@/lib/server/model-catalogue', async (importOriginal) => ({
  ...(await importOriginal<ModelCatalogueModule>()),
  buildCatalogueEntries: (...args: unknown[]) => mockBuildCatalogueEntries(...args),
}));

const { GET: listOpenAiModels } = await import('@/app/api/llm/v1/models/route');
const { GET: getCatalogue } = await import('@/app/api/models/catalogue/route');

const scoped = {
  db: { marker: 'scoped-db' },
  userId: 'user_1',
  organizationId: 'org_1',
  surface: 'web',
};

describe('the model catalogue routes read the account the chat request reads', () => {
  beforeEach(() => {
    mockBuildCatalogueEntries.mockReset().mockResolvedValue([]);
    mockScopedDb.mockReset().mockResolvedValue(scoped);
  });

  it('passes the viewer and workspace to the catalogue, so workspace policy and pinned region apply', async () => {
    await getCatalogue(new NextRequest('https://agiworkforce.com/api/models/catalogue'));
    expect(mockBuildCatalogueEntries).toHaveBeenCalledTimes(1);
    const [planTier, , account] = mockBuildCatalogueEntries.mock.calls[0] as [
      string,
      unknown,
      unknown,
    ];
    expect(planTier).toBe('premium');
    expect(account).toEqual({ db: scoped.db, userId: 'user_1', organizationId: 'org_1' });
  });

  it('resolves the workspace in the catalogue route rather than reading it without one', async () => {
    await getCatalogue(new NextRequest('https://agiworkforce.com/api/models/catalogue'));
    const options = mockScopedDb.mock.calls[0]?.[1] as
      { resolveOrganization?: boolean } | undefined;
    expect(options?.resolveOrganization).not.toBe(false);
  });

  it('passes the viewer and workspace to the catalogue from the OpenAI-compatible models route', async () => {
    await listOpenAiModels(new NextRequest('https://agiworkforce.com/api/llm/v1/models'));
    expect(mockBuildCatalogueEntries).toHaveBeenCalledTimes(1);
    const [planTier, , account] = mockBuildCatalogueEntries.mock.calls[0] as [
      string,
      unknown,
      unknown,
    ];
    expect(planTier).toBe('premium');
    expect(account).toEqual({ db: scoped.db, userId: 'user_1', organizationId: 'org_1' });
  });

  it('passes no account for an anonymous viewer', async () => {
    mockScopedDb.mockRejectedValue(new Error('anonymous'));
    await getCatalogue(new NextRequest('https://agiworkforce.com/api/models/catalogue'));
    expect(mockBuildCatalogueEntries.mock.calls[0]?.[2]).toBeNull();
  });
});
