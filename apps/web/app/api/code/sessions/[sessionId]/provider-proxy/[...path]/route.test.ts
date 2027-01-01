import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
type ScanModule0 = typeof import('next/server');

process.env['CSRF_SECRET'] ||= 'a'.repeat(40);
process.env['NEXT_PUBLIC_APP_URL'] ||= 'https://app.agiworkforce.test';

const {
  mockRateLimit,
  mockGetE2BSession,
  mockBuildAdapter,
  mockGetSubscription,
  mockEvaluateManagedComputeAccess,
  mockResolveSessionOrganizationId,
  mockRecordSettledProviderCost,
  mockGetOrganizationMonthToDateSpendCents,
  mockCalculateCost,
  mockCalculateListCost,
  mockEstimateListCost,
  mockEstimateCost,
  mockCalculateCostMicrousd,
  mockCalculateListCostMicrousd,
  mockEstimateListCostMicrousd,
  mockEstimateCostMicrousd,
  mockReserve,
  mockMarkProviderStarted,
  mockFinalize,
  mockDbQuery,
  mockReadCachedAccess,
  mockWriteCachedAccess,
  mockInvalidateCachedAccess,
  mockAfter,
  MockUnpricedModelError,
  MockManagedUsageRequestError,
} = vi.hoisted(() => ({
  mockRateLimit: vi.fn(),
  mockGetE2BSession: vi.fn(),
  mockBuildAdapter: vi.fn(),
  mockGetSubscription: vi.fn(),
  mockEvaluateManagedComputeAccess: vi.fn(),
  mockResolveSessionOrganizationId: vi.fn(),
  mockRecordSettledProviderCost: vi.fn(),
  mockGetOrganizationMonthToDateSpendCents: vi.fn(),
  mockCalculateCost: vi.fn(),
  mockCalculateListCost: vi.fn(),
  mockEstimateListCost: vi.fn(),
  mockEstimateCost: vi.fn(),
  mockCalculateCostMicrousd: vi.fn(),
  mockCalculateListCostMicrousd: vi.fn(),
  mockEstimateListCostMicrousd: vi.fn(),
  mockEstimateCostMicrousd: vi.fn(),
  mockReserve: vi.fn(),
  mockMarkProviderStarted: vi.fn(),
  mockFinalize: vi.fn(),
  mockDbQuery: vi.fn(),
  mockReadCachedAccess: vi.fn(),
  mockWriteCachedAccess: vi.fn(),
  mockInvalidateCachedAccess: vi.fn(),
  mockAfter: vi.fn((value: unknown) => value),
  MockUnpricedModelError: class extends Error {
    readonly code = 'unpriced_model';
    constructor(
      readonly provider: string,
      readonly model: string,
    ) {
      super(`no price for ${provider}/${model}`);
      this.name = 'UnpricedModelError';
    }
  },
  MockManagedUsageRequestError: class extends Error {
    constructor(
      message: string,
      readonly status: number,
      readonly code: string,
    ) {
      super(message);
      this.name = 'ManagedUsageRequestError';
    }
  },
}));
type OriginalModule8 = typeof import('@/lib/logger');
type OriginalModule7 = typeof import('@/lib/rate-limit');
type OriginalModule6 = typeof import('@/lib/e2b/session-store');
type OriginalModule5 = typeof import('@/lib/services/provider-adapter-service');
type OriginalModule4 = typeof import('@/lib/server/neon-db');
type OriginalModule3 = typeof import('@/lib/services/managed-compute-access');
type OriginalModule2 = typeof import('@/lib/services/cogs-ledger-service');
type OriginalModule1 = typeof import('@/lib/services/managed-usage-request-service');

vi.mock('next/server', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return { ...actual, after: mockAfter };
});
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule8>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule7>()),
  withRateLimit: mockRateLimit,
}));
const mockRecordAuditEvent = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  recordAuditEvent: mockRecordAuditEvent,
}));
vi.mock('@/lib/e2b/session-store', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule6>()),
  MANAGED_CLOUD_E2B_TENANT_ID: 'managed-cloud',
  getE2BSession: mockGetE2BSession,
  managedCloudCodeSessionScope: vi.fn(),
}));
const modelAccess = vi.hoisted(() => ({
  evaluate: vi.fn(
    async (): Promise<{ allowed: true } | { allowed: false; code: string; message: string }> => ({
      allowed: true,
    }),
  ),
}));
vi.mock('@/lib/e2b/provider-proxy-model-access', () => ({
  PROVIDER_PROXY_MODEL_NOT_IN_PLAN_CODE: 'provider_proxy_model_not_in_plan',
  PROVIDER_PROXY_POLICY_UNAVAILABLE_CODE: 'policy_unavailable',
  evaluateProviderProxyModelAccess: modelAccess.evaluate,
}));
vi.mock('@/lib/services/provider-adapter-service', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule5>()),
  buildServerProviderAdapter: mockBuildAdapter,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule4>()),
  getNeonDb: () => ({ query: mockDbQuery }),
}));
vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: { getSubscription: mockGetSubscription },
}));
vi.mock('@/lib/services/managed-compute-access', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule3>()),
  evaluateManagedComputeAccess: mockEvaluateManagedComputeAccess,
}));
vi.mock('@/lib/services/cloud-code-session-service', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule1>()),
  resolveCloudCodeSessionOwnerOrganizationId: mockResolveSessionOrganizationId,
}));
vi.mock('@/lib/services/cogs-ledger-service', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule2>()),
  recordSettledProviderCost: mockRecordSettledProviderCost,
  getOrganizationMonthToDateSpendCents: mockGetOrganizationMonthToDateSpendCents,
}));
vi.mock('@/lib/services/llm-cost-calculator', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  UnpricedModelError: MockUnpricedModelError,
  LLMCostCalculator: {
    calculateListCost: mockCalculateListCost,
    calculateListCostMicrousd: mockCalculateListCostMicrousd,
    estimateListCost: mockEstimateListCost,
    estimateListCostMicrousd: mockEstimateListCostMicrousd,
    estimateCost: mockEstimateCost,
    estimateCostMicrousd: mockEstimateCostMicrousd,
    calculateCost: mockCalculateCost,
    calculateCostMicrousd: mockCalculateCostMicrousd,
  },
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule1>()),
  estimateMicrousdOf: (source: { estimatedCostMicrousd?: number; estimatedCostCents: number }) =>
    source.estimatedCostMicrousd ?? Math.round(source.estimatedCostCents) * 10_000,

  ManagedUsageRequestError: MockManagedUsageRequestError,
  managedUsageFailure: (error: unknown) =>
    error instanceof MockManagedUsageRequestError
      ? error
      : new MockManagedUsageRequestError(
          'Managed usage billing is temporarily unavailable.',
          503,
          'billing_unavailable',
        ),
  fingerprintManagedUsageRequest: () => 'a'.repeat(64),
  reserveManagedUsageRequest: mockReserve,
  markManagedUsageProviderStarted: mockMarkProviderStarted,
  finalizeManagedUsageRequest: mockFinalize,
}));
vi.mock('@/lib/e2b/provider-proxy-access-cache', () => ({
  readCachedProviderProxyAccess: mockReadCachedAccess,
  writeCachedProviderProxyAccess: mockWriteCachedAccess,
  invalidateCachedProviderProxyAccess: mockInvalidateCachedAccess,
}));

import { DELETE, GET, POST, maxDuration } from './route';
import { mintProviderProxyToken } from '@/lib/e2b/provider-proxy-token';
import { priceServerToolUsage } from '@/lib/services/managed-usage-accounting-service';

const SESSION_ID = 'sess-1';
const USER_ID = 'user-1';
const MODEL = 'test-anthropic-model';
const MODELS_PATH = ['v1', 'models'];
const RESERVATION = {
  db: { query: mockDbQuery },
  userId: USER_ID,
  idempotencyKey: `code-proxy:${SESSION_ID}:reserved`,
  requestHash: 'a'.repeat(64),
  leaseToken: 'lease-1',
  estimatedCostMicrousd: 200000,
  provider: 'anthropic',
  model: MODEL,
  routeId: `anthropic/${MODEL}`,
  quotaFeature: 'code_harness',
};
const ALLOWED_DECISION = {
  allowed: true,
  code: 'allowed',
  reason: 'Subscription is entitled to managed compute.',
  organizationId: null,
};

function request(
  init: {
    method?: string;
    body?: string;
    headers?: Record<string, string>;
    path?: string[];
  } = {},
): { req: NextRequest; context: { params: Promise<{ sessionId: string; path: string[] }> } } {
  const path = init.path ?? ['v1', 'messages'];
  const method = init.method ?? 'POST';
  const sendsBody = method !== 'GET' && method !== 'HEAD';
  const body = sendsBody ? (init.body ?? JSON.stringify({ model: MODEL })) : undefined;
  const req = new NextRequest(
    `http://localhost:3000/api/code/sessions/${SESSION_ID}/provider-proxy/${path.join('/')}`,
    { method, body, headers: init.headers },
  );
  return { req, context: { params: Promise.resolve({ sessionId: SESSION_ID, path }) } };
}

function token(overrides: { sessionId?: string; userId?: string; providerId?: string } = {}) {
  return mintProviderProxyToken(
    {
      sessionId: overrides.sessionId ?? SESSION_ID,
      userId: overrides.userId ?? USER_ID,
      providerId: overrides.providerId ?? 'anthropic',
    },
    60_000,
  );
}

/** The promise the route handed to `after()` for the most recent call. */
function lastAfterPromise(): Promise<unknown> {
  const call = mockAfter.mock.calls.at(-1);
  if (!call) throw new Error('after() was never called');
  return call[0] as Promise<unknown>;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRateLimit.mockResolvedValue(null);
  mockGetE2BSession.mockResolvedValue({ sandboxId: 'sbx-1', contexts: {} });
  mockBuildAdapter.mockImplementation((providerId: string) => {
    if (providerId === 'anthropic') {
      return { config: { apiKey: 'sk-managed-anthropic' } };
    }
    throw new Error(`no managed key for ${providerId}`);
  });
  mockGetSubscription.mockResolvedValue({ plan_tier: 'premium', status: 'active' });
  mockResolveSessionOrganizationId.mockResolvedValue(null);
  mockEvaluateManagedComputeAccess.mockResolvedValue({ ...ALLOWED_DECISION });
  mockReadCachedAccess.mockResolvedValue(null);
  mockWriteCachedAccess.mockResolvedValue(undefined);
  mockInvalidateCachedAccess.mockResolvedValue(undefined);
  mockRecordSettledProviderCost.mockResolvedValue(undefined);
  mockGetOrganizationMonthToDateSpendCents.mockResolvedValue(0);
  mockCalculateCost.mockReturnValue(7);
  mockCalculateListCost.mockReturnValue(9);
  mockEstimateListCost.mockReturnValue(20);
  mockCalculateCostMicrousd.mockReturnValue(70_000);
  mockCalculateListCostMicrousd.mockReturnValue(90_000);
  mockEstimateListCostMicrousd.mockReturnValue(200_000);
  mockEstimateCost.mockReturnValue(20);
  mockEstimateCostMicrousd.mockReturnValue(200_000);
  mockDbQuery.mockResolvedValue([{ spent_cents: 0 }]);
  mockReserve.mockResolvedValue({ ...RESERVATION });
  mockMarkProviderStarted.mockResolvedValue(undefined);
  mockFinalize.mockResolvedValue({
    requestStatus: 'completed',
    operationResult: 'finalized',
    settlementStatus: 'succeeded',
    actualCostMicrousd: 90000,
  });
  mockAfter.mockImplementation((value: unknown) => value);
});

describe('provider-proxy route', () => {
  it('rejects a request with no session credential', async () => {
    const { req, context } = request({ headers: {} });
    const response = await POST(req, context);
    expect(response.status).toBe(401);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('provider_proxy_token_missing');
  });

  it('rejects a token whose sessionId does not match the URL', async () => {
    const { req, context } = request({ headers: { 'x-api-key': token({ sessionId: 'other' }) } });
    const response = await POST(req, context);
    expect(response.status).toBe(401);
  });

  it('rejects a token once the session has ended', async () => {
    mockGetE2BSession.mockResolvedValue(null);
    const { req, context } = request({ headers: { 'x-api-key': token() } });
    const response = await POST(req, context);
    expect(response.status).toBe(401);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('provider_proxy_session_ended');
  });

  it('injects the managed key server-side and forwards to the allowlisted upstream, streaming the response back', async () => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response('{"ok":true}', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { req, context } = request({
      headers: { 'x-api-key': token(), 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'claude' }),
    });
    const response = await POST(req, context);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('{"ok":true}');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    const headers = init.headers as Headers;
    expect(headers.get('x-api-key')).toBe('sk-managed-anthropic');
    expect(headers.get('authorization')).toBeNull();

    vi.unstubAllGlobals();
  });

  it('never forwards the caller-presented session token upstream', async () => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) => new Response('ok', { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const sessionToken = token();
    const { req, context } = request({ headers: { 'x-api-key': sessionToken } });
    await POST(req, context);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Headers;
    expect(headers.get('x-api-key')).not.toBe(sessionToken);

    vi.unstubAllGlobals();
  });

  it('refuses a provider the proxy does not cover', async () => {
    const { req, context } = request({
      headers: { 'x-api-key': token({ providerId: 'google' }) },
    });
    const response = await POST(req, context);
    expect(response.status).toBe(502);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('provider_proxy_unavailable');
  });

  it('forwards an openai-proxied call as a Bearer-authenticated request, with no doubled /v1', async () => {
    mockBuildAdapter.mockImplementation((providerId: string) => {
      if (providerId === 'openai') return { config: { apiKey: 'sk-managed-openai' } };
      throw new Error(`no managed key for ${providerId}`);
    });
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response('{"ok":true}', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { req, context } = request({
      path: ['responses'],
      headers: {
        authorization: `Bearer ${token({ providerId: 'openai' })}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ model: 'test-openai-model' }),
    });
    const response = await POST(req, context);

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.openai.com/v1/responses');
    const headers = init.headers as Headers;
    expect(headers.get('authorization')).toBe('Bearer sk-managed-openai');
    expect(headers.get('x-api-key')).toBeNull();

    vi.unstubAllGlobals();
  });

  it('502s when the provider has no managed key configured', async () => {
    mockBuildAdapter.mockImplementation(() => {
      throw new Error('not configured');
    });
    const { req, context } = request({ headers: { 'x-api-key': token() } });
    const response = await POST(req, context);
    expect(response.status).toBe(502);
  });

  it('rate limits per session', async () => {
    mockRateLimit.mockResolvedValue(
      new Response(JSON.stringify({ error: 'rate limited' }), { status: 429 }),
    );
    const { req, context } = request({ headers: { 'x-api-key': token() } });
    const response = await GET(req, context);
    expect(response.status).toBe(429);
  });

  it('does not forward a request body on a GET', async () => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) => new Response('[]', { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { req, context } = request({
      method: 'GET',
      path: MODELS_PATH,
      headers: { 'x-api-key': token() },
    });
    await GET(req, context);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.body).toBeUndefined();

    vi.unstubAllGlobals();
  });

  it('forwards DELETE too', async () => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) => new Response(null, { status: 204 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { req, context } = request({
      method: 'DELETE',
      path: MODELS_PATH,
      headers: { 'x-api-key': token() },
    });
    const response = await DELETE(req, context);
    expect(response.status).toBe(204);

    vi.unstubAllGlobals();
  });

  it('refuses an upstream path outside the allowlist and records the egress refusal', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const { req, context } = request({
      headers: { 'x-api-key': token() },
      path: ['v1', 'organizations', 'keys'],
    });
    const response = await POST(req, context);

    expect(response.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockRecordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'provider_egress_refused',
        userId: USER_ID,
        outcome: 'denied',
        detail: expect.objectContaining({ reason: 'path_not_allowed' }),
      }),
    );

    vi.unstubAllGlobals();
  });

  describe('managed-compute gate', () => {
    it('refuses a proxied call the gate denies, in the provider error shape, without forwarding upstream', async () => {
      mockEvaluateManagedComputeAccess.mockResolvedValue({
        allowed: false,
        code: 'billing_read_only',
        reason:
          'Your workspace is read-only because an invoice is unpaid. Ask your billing owner to pay it.',
        organizationId: 'org-1',
      });
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);

      const { req, context } = request({ headers: { 'x-api-key': token() } });
      const response = await POST(req, context);

      expect(response.status).toBe(403);
      const body = (await response.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe('billing_read_only');
      expect(body.error.message).toContain('read-only');
      expect(fetchMock).not.toHaveBeenCalled();
      expect(mockInvalidateCachedAccess).toHaveBeenCalledWith(SESSION_ID);
      expect(mockWriteCachedAccess).not.toHaveBeenCalled();

      vi.unstubAllGlobals();
    });

    it('answers 503 when the gate cannot read billing, so the SDK retries instead of treating it as a refusal', async () => {
      mockEvaluateManagedComputeAccess.mockResolvedValue({
        allowed: false,
        code: 'billing_unavailable',
        reason: 'Managed usage billing is temporarily unavailable.',
        organizationId: null,
      });
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);

      const { req, context } = request({ headers: { 'x-api-key': token() } });
      const response = await POST(req, context);

      expect(response.status).toBe(503);
      const body = (await response.json()) as { error: { code: string } };
      expect(body.error.code).toBe('billing_unavailable');
      expect(fetchMock).not.toHaveBeenCalled();

      vi.unstubAllGlobals();
    });

    it('refuses a proxied call when the workspace has turned Code off (WEB-CODE-SESSION-AUXILIARY-POLICY-01)', async () => {
      mockReadCachedAccess.mockResolvedValue(null);
      mockEvaluateManagedComputeAccess.mockImplementation(
        async (_db, _userId, _subscription, _surface, _scope, feature?: string) =>
          feature === 'code'
            ? {
                allowed: false,
                code: 'feature_disabled',
                reason: 'Your workspace administrator has turned off Code.',
                organizationId: 'org-1',
              }
            : { ...ALLOWED_DECISION },
      );
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);

      const { req, context } = request({ headers: { 'x-api-key': token() } });
      const response = await POST(req, context);

      expect(response.status).toBe(403);
      const body = (await response.json()) as { error: { code: string } };
      expect(body.error.code).toBe('feature_disabled');
      expect(fetchMock).not.toHaveBeenCalled();
      expect(mockWriteCachedAccess).not.toHaveBeenCalled();

      vi.unstubAllGlobals();
    });

    it('skips the subscription and gate database reads when a cached allow decision exists', async () => {
      mockReadCachedAccess.mockResolvedValue({ ...ALLOWED_DECISION });
      const fetchMock = vi.fn(async () => new Response('{"ok":true}', { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);

      const { req, context } = request({
        method: 'GET',
        path: MODELS_PATH,
        headers: { 'x-api-key': token() },
      });
      const response = await GET(req, context);

      expect(response.status).toBe(200);
      expect(mockEvaluateManagedComputeAccess).not.toHaveBeenCalled();
      expect(mockGetSubscription).not.toHaveBeenCalled();
      expect(mockResolveSessionOrganizationId).not.toHaveBeenCalled();
      expect(mockWriteCachedAccess).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1);

      vi.unstubAllGlobals();
    });

    it('caches a fresh allow decision after the first proxied call', async () => {
      const fetchMock = vi.fn(async () => new Response('{"ok":true}', { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);

      const { req, context } = request({ headers: { 'x-api-key': token() } });
      await POST(req, context);

      expect(mockEvaluateManagedComputeAccess).toHaveBeenCalledTimes(1);
      expect(mockWriteCachedAccess).toHaveBeenCalledWith(SESSION_ID, ALLOWED_DECISION);

      vi.unstubAllGlobals();
    });
  });

  describe('managed usage ledger', () => {
    it('reserves the list-price estimate before egress and finalizes a non-stream Anthropic call at list price with the route cost', async () => {
      mockCalculateCostMicrousd.mockReturnValue(120_000);
      mockCalculateListCostMicrousd.mockReturnValue(180_000);
      const fetchMock = vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              model: MODEL,
              usage: {
                input_tokens: 100,
                output_tokens: 40,
                cache_read_input_tokens: 5,
                cache_creation_input_tokens: 2,
                cache_creation: { ephemeral_1h_input_tokens: 1 },
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
      );
      vi.stubGlobal('fetch', fetchMock);

      const { req, context } = request({
        headers: { 'x-api-key': token(), 'content-type': 'application/json' },
        body: JSON.stringify({ model: MODEL, max_tokens: 512, messages: [{ role: 'user' }] }),
      });
      const response = await POST(req, context);
      expect(response.status).toBe(200);
      await response.text();
      await lastAfterPromise();

      expect(mockReserve).toHaveBeenCalledTimes(1);
      const reserved = mockReserve.mock.calls[0]?.[0] as Record<string, unknown>;
      expect(reserved['userId']).toBe(USER_ID);
      expect(reserved['provider']).toBe('anthropic');
      expect(reserved['model']).toBe(MODEL);
      expect(reserved['estimatedCostMicrousd']).toBe(200_000);
      expect(reserved['quotaFeature']).toBe('code_harness');
      expect(reserved['attribution']).toEqual({ workload: 'code', sessionId: SESSION_ID });
      expect(String(reserved['idempotencyKey'])).toMatch(new RegExp(`^code-proxy:${SESSION_ID}:`));
      expect(mockEstimateListCostMicrousd).toHaveBeenCalledWith(MODEL, expect.any(Number), 512);
      expect(mockMarkProviderStarted).toHaveBeenCalledTimes(1);
      expect(mockReserve.mock.invocationCallOrder[0]!).toBeLessThan(
        fetchMock.mock.invocationCallOrder[0]!,
      );

      expect(mockFinalize).toHaveBeenCalledTimes(1);
      const finalized = mockFinalize.mock.calls[0]?.[0] as {
        outcome: string;
        actualCostMicrousd: number;
        providerCostMicrousd: number;
        leaseToken: string;
        usage: Record<string, unknown>;
      };
      expect(finalized.outcome).toBe('completed');
      expect(finalized.actualCostMicrousd).toBe(180_000);
      expect(finalized.providerCostMicrousd).toBe(120_000);
      expect(finalized.leaseToken).toBe(RESERVATION.leaseToken);
      expect(mockCalculateListCostMicrousd).toHaveBeenCalledWith(
        'anthropic',
        MODEL,
        expect.objectContaining({ promptTokens: 100, completionTokens: 40 }),
      );
      expect(mockCalculateCostMicrousd).toHaveBeenCalledWith(
        'anthropic',
        MODEL,
        expect.objectContaining({
          promptTokens: 100,
          completionTokens: 40,
          cacheReadInputTokens: 5,
          cacheCreationInputTokens: 2,
          cacheCreation1hInputTokens: 1,
        }),
        undefined,
        `anthropic/${MODEL}`,
      );
      expect(finalized.usage['providerCallObservations']).toEqual([
        { provider: 'anthropic', model: MODEL, routeId: `anthropic/${MODEL}` },
      ]);
      expect(mockRecordSettledProviderCost).not.toHaveBeenCalled();

      vi.unstubAllGlobals();
    });

    it('refuses a call the ledger cannot fund, in the provider error shape, without reaching upstream', async () => {
      mockReserve.mockRejectedValue(
        new MockManagedUsageRequestError(
          'Usage budget exhausted for this billing period.',
          402,
          'insufficient_credits',
        ),
      );
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);

      const { req, context } = request({ headers: { 'x-api-key': token() } });
      const response = await POST(req, context);

      expect(response.status).toBe(402);
      const body = (await response.json()) as {
        type: string;
        error: { type: string; code: string };
      };
      expect(body.type).toBe('error');
      expect(body.error.type).toBe('permission_error');
      expect(body.error.code).toBe('insufficient_credits');
      expect(fetchMock).not.toHaveBeenCalled();
      expect(mockMarkProviderStarted).not.toHaveBeenCalled();
      expect(mockFinalize).not.toHaveBeenCalled();

      vi.unstubAllGlobals();
    });

    it('maps a rolling-window block to 429 in the provider error shape', async () => {
      mockReserve.mockRejectedValue(
        new MockManagedUsageRequestError(
          'Your rolling 5-hour usage limit is reached.',
          429,
          'rolling_five_hour_limit_reached',
        ),
      );
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);

      const { req, context } = request({ headers: { 'x-api-key': token() } });
      const response = await POST(req, context);

      expect(response.status).toBe(429);
      const body = (await response.json()) as { error: { type: string; code: string } };
      expect(body.error.type).toBe('rate_limit_error');
      expect(body.error.code).toBe('rolling_five_hour_limit_reached');
      expect(fetchMock).not.toHaveBeenCalled();

      vi.unstubAllGlobals();
    });

    it('captures the final usage chunk of a streamed OpenAI chat call, opting the stream into usage', async () => {
      mockBuildAdapter.mockImplementation((providerId: string) => {
        if (providerId === 'openai') return { config: { apiKey: 'sk-managed-openai' } };
        throw new Error(`no managed key for ${providerId}`);
      });
      mockCalculateCostMicrousd.mockReturnValue(40_000);
      mockCalculateListCostMicrousd.mockReturnValue(60_000);
      const sseBody =
        `data: ${JSON.stringify({ id: 'c1', model: 'test-openai-model', choices: [{ delta: { content: 'hi' } }] })}\n\n` +
        `data: ${JSON.stringify({
          id: 'c1',
          model: 'test-openai-model',
          choices: [],
          usage: {
            prompt_tokens: 210,
            completion_tokens: 60,
            prompt_tokens_details: { cached_tokens: 30 },
          },
        })}\n\n` +
        'data: [DONE]\n\n';
      const fetchMock = vi.fn(
        async (_url: string, _init?: RequestInit) =>
          new Response(sseBody, { status: 200, headers: { 'content-type': 'text/event-stream' } }),
      );
      vi.stubGlobal('fetch', fetchMock);

      const { req, context } = request({
        path: ['v1', 'chat', 'completions'],
        headers: {
          authorization: `Bearer ${token({ providerId: 'openai' })}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model: 'test-openai-model',
          stream: true,
          messages: [{ role: 'user', content: 'hi' }],
        }),
      });
      const response = await POST(req, context);
      expect(response.status).toBe(200);
      expect(await response.text()).toBe(sseBody);
      await lastAfterPromise();

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(JSON.parse(init.body as string)).toMatchObject({
        stream_options: { include_usage: true },
      });

      expect(mockFinalize).toHaveBeenCalledTimes(1);
      const finalized = mockFinalize.mock.calls[0]?.[0] as {
        outcome: string;
        actualCostMicrousd: number;
        providerCostMicrousd: number;
        usage: Record<string, unknown>;
      };
      expect(finalized.outcome).toBe('completed');
      expect(finalized.actualCostMicrousd).toBe(60_000);
      expect(finalized.providerCostMicrousd).toBe(40_000);
      expect(finalized.usage).toMatchObject({
        inputTokens: 210,
        outputTokens: 60,
        cacheReadTokens: 30,
      });

      vi.unstubAllGlobals();
    });

    it('charges a finished non-stream answer even when the caller hangs up before reading it', async () => {
      mockCalculateCostMicrousd.mockReturnValue(120_000);
      mockCalculateListCostMicrousd.mockReturnValue(180_000);
      vi.stubGlobal(
        'fetch',
        vi.fn(
          async () =>
            new Response(
              JSON.stringify({ model: MODEL, usage: { input_tokens: 100, output_tokens: 40 } }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            ),
        ),
      );

      const { req, context } = request({
        headers: { 'x-api-key': token(), 'content-type': 'application/json' },
        body: JSON.stringify({ model: MODEL, max_tokens: 512, messages: [{ role: 'user' }] }),
      });
      const response = await POST(req, context);
      expect(response.status).toBe(200);
      await response.body?.cancel();
      await lastAfterPromise();

      expect(mockFinalize).toHaveBeenCalledTimes(1);
      expect(mockFinalize.mock.calls[0]?.[0]).toMatchObject({
        outcome: 'completed',
        actualCostMicrousd: 180_000,
      });

      vi.unstubAllGlobals();
    });

    it('refunds in full when the upstream call returns no usage', async () => {
      const fetchMock = vi.fn(
        async () => new Response('{"error":{"message":"upstream is down"}}', { status: 500 }),
      );
      vi.stubGlobal('fetch', fetchMock);

      const { req, context } = request({ headers: { 'x-api-key': token() } });
      const response = await POST(req, context);
      await response.text();
      await lastAfterPromise();

      expect(mockFinalize).toHaveBeenCalledTimes(1);
      expect(mockFinalize.mock.calls[0]?.[0]).toMatchObject({
        outcome: 'failed',
        actualCostMicrousd: 0,
      });

      vi.unstubAllGlobals();
    });

    it('releases the reservation when the upstream request never completes', async () => {
      const fetchMock = vi.fn(async () => {
        throw new Error('socket hang up');
      });
      vi.stubGlobal('fetch', fetchMock);

      const { req, context } = request({ headers: { 'x-api-key': token() } });
      const response = await POST(req, context);
      expect(response.status).toBe(502);
      await lastAfterPromise();

      expect(mockFinalize).toHaveBeenCalledTimes(1);
      expect(mockFinalize.mock.calls[0]?.[0]).toMatchObject({ outcome: 'failed' });

      vi.unstubAllGlobals();
    });

    it('does not fail the proxied response when finalization fails', async () => {
      mockFinalize.mockRejectedValue(new Error('ledger unavailable'));
      const fetchMock = vi.fn(
        async () =>
          new Response(
            JSON.stringify({ model: MODEL, usage: { input_tokens: 5, output_tokens: 5 } }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
      );
      vi.stubGlobal('fetch', fetchMock);

      const { req, context } = request({ headers: { 'x-api-key': token() } });
      const response = await POST(req, context);
      expect(response.status).toBe(200);
      expect(await response.text()).toContain(MODEL);

      await expect(lastAfterPromise()).resolves.toBeUndefined();
      expect(mockFinalize).toHaveBeenCalledTimes(1);

      vi.unstubAllGlobals();
    });

    it('never reserves for count_tokens or models', async () => {
      const fetchMock = vi.fn(async () => new Response('{"input_tokens":11}', { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);

      const counted = request({
        path: ['v1', 'messages', 'count_tokens'],
        headers: { 'x-api-key': token(), 'content-type': 'application/json' },
      });
      expect((await POST(counted.req, counted.context)).status).toBe(200);

      const models = request({
        method: 'GET',
        path: MODELS_PATH,
        headers: { 'x-api-key': token() },
      });
      expect((await GET(models.req, models.context)).status).toBe(200);

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(mockReserve).not.toHaveBeenCalled();
      expect(mockFinalize).not.toHaveBeenCalled();
      expect(mockAfter).not.toHaveBeenCalled();

      vi.unstubAllGlobals();
    });

    it('refuses an unpriced model with 400 and never forwards it', async () => {
      mockEstimateListCostMicrousd.mockImplementation(() => {
        throw new MockUnpricedModelError('anthropic', 'made-up-model');
      });
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);

      const { req, context } = request({
        headers: { 'x-api-key': token(), 'content-type': 'application/json' },
        body: JSON.stringify({ model: 'made-up-model', messages: [] }),
      });
      const response = await POST(req, context);

      expect(response.status).toBe(400);
      const body = (await response.json()) as { error: { code: string } };
      expect(body.error.code).toBe('provider_proxy_model_unpriced');
      expect(fetchMock).not.toHaveBeenCalled();
      expect(mockReserve).not.toHaveBeenCalled();

      vi.unstubAllGlobals();
    });
  });

  describe('an upstream that accepts the connection and then says nothing', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    /** Accepts the request, answers never, and rejects only when aborted. */
    const silentUpstream = () =>
      vi.fn(
        (_input: unknown, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              reject(init.signal?.reason ?? new Error('aborted'));
            });
          }),
      );

    it('gives up on its own deadline and releases the reservation exactly once', async () => {
      vi.useFakeTimers();
      mockCalculateListCostMicrousd.mockReturnValue(180_000);
      const fetchMock = silentUpstream();
      vi.stubGlobal('fetch', fetchMock);

      const { req, context } = request({
        headers: { 'x-api-key': token(), 'content-type': 'application/json' },
        body: JSON.stringify({
          model: MODEL,
          max_tokens: 512,
          stream: true,
          messages: [{ role: 'user' }],
        }),
      });
      const pending = POST(req, context);

      await vi.advanceTimersByTimeAsync(31_000);
      const response = await pending;

      expect(response.status).toBe(502);
      await expect(response.json()).resolves.toMatchObject({
        error: { code: 'provider_proxy_unavailable' },
      });
      expect(fetchMock.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
      expect(mockFinalize).toHaveBeenCalledTimes(1);
      const settled = mockFinalize.mock.calls[0]?.[0] as Record<string, unknown>;
      expect(settled).toMatchObject({ outcome: 'failed', actualCostMicrousd: 0 });
      expect(settled['absorbedProviderCostMicrousd']).toBeUndefined();
    });

    // A provider sends a non-streaming answer's headers only once the whole
    // answer is ready, so silence there is generation, not a dead connection.
    const wholeAnswerRequest = () =>
      request({
        headers: { 'x-api-key': token(), 'content-type': 'application/json' },
        body: JSON.stringify({
          model: MODEL,
          max_tokens: 512,
          stream: false,
          messages: [{ role: 'user' }],
        }),
      });

    it('waits for a non-streaming answer past the connect deadline and bills its usage', async () => {
      vi.useFakeTimers();
      mockCalculateCostMicrousd.mockReturnValue(120_000);
      mockCalculateListCostMicrousd.mockReturnValue(180_000);
      vi.stubGlobal(
        'fetch',
        vi.fn(
          (_input: unknown, init?: RequestInit) =>
            new Promise<Response>((resolve, reject) => {
              init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
              setTimeout(() => {
                resolve(
                  new Response(
                    JSON.stringify({
                      model: MODEL,
                      usage: { input_tokens: 900, output_tokens: 400 },
                    }),
                    { status: 200, headers: { 'content-type': 'application/json' } },
                  ),
                );
              }, 45_000);
            }),
        ),
      );

      const { req, context } = wholeAnswerRequest();
      const pending = POST(req, context);
      await vi.advanceTimersByTimeAsync(46_000);
      const response = await pending;

      expect(response.status).toBe(200);
      await response.json();
      await vi.waitFor(() => expect(mockFinalize).toHaveBeenCalledTimes(1));
      expect(mockFinalize.mock.calls[0]?.[0]).toMatchObject({
        outcome: 'completed',
        actualCostMicrousd: 180_000,
      });
    });

    it('charges nothing for a non-streaming answer that never came, and books its possible cost', async () => {
      vi.useFakeTimers();
      vi.stubGlobal('fetch', silentUpstream());

      const { req, context } = wholeAnswerRequest();
      const pending = POST(req, context);
      await vi.advanceTimersByTimeAsync((maxDuration - 15) * 1000 + 1);
      const response = await pending;

      expect(response.status).toBe(502);
      expect(mockFinalize).toHaveBeenCalledTimes(1);
      expect(mockFinalize.mock.calls[0]?.[0]).toMatchObject({
        outcome: 'failed',
        actualCostMicrousd: 0,
        absorbedReason: 'provider_call_cut_off',
      });
      const settled = mockFinalize.mock.calls[0]?.[0] as Record<string, number>;
      expect(settled['absorbedProviderCostMicrousd']).toBe(settled['estimatedCostMicrousd']);
      expect(settled['absorbedProviderCostMicrousd']).toBeGreaterThan(0);
    });

    it('does not cut off a response that arrives before the deadline', async () => {
      vi.useFakeTimers();
      mockCalculateCostMicrousd.mockReturnValue(120_000);
      mockCalculateListCostMicrousd.mockReturnValue(180_000);
      let capturedSignal: AbortSignal | undefined;
      vi.stubGlobal(
        'fetch',
        vi.fn(async (_input: unknown, init?: RequestInit) => {
          capturedSignal = init?.signal ?? undefined;
          return new Response(JSON.stringify({ model: MODEL, usage: {} }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }),
      );

      const { req, context } = request({
        headers: { 'x-api-key': token(), 'content-type': 'application/json' },
        body: JSON.stringify({ model: MODEL, max_tokens: 512, messages: [{ role: 'user' }] }),
      });
      const response = await POST(req, context);
      expect(response.status).toBe(200);

      // The connect timer is cleared once headers arrive, so a generation that
      // streams for longer than the connect deadline is never aborted.
      await vi.advanceTimersByTimeAsync(120_000);
      expect(capturedSignal?.aborted).toBe(false);
    });
  });

  describe('coding-harness daily ceiling', () => {
    it('refuses a call whose estimate takes the plan over its 24-hour ceiling', async () => {
      mockDbQuery.mockResolvedValue([{ spent_cents: 495 }]);
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);

      const { req, context } = request({ headers: { 'x-api-key': token() } });
      const response = await POST(req, context);

      expect(response.status).toBe(402);
      const body = (await response.json()) as { error: { code: string } };
      expect(body.error.code).toBe('code_harness_daily_ceiling_reached');
      expect(fetchMock).not.toHaveBeenCalled();
      expect(mockReserve).not.toHaveBeenCalled();

      const [sql, params] = mockDbQuery.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain('managed_usage_requests');
      expect(sql).toContain("interval '24 hours'");
      expect(params).toEqual([USER_ID, 'code_harness', 'code-proxy:%']);

      vi.unstubAllGlobals();
    });

    it('admits a call that still fits under the ceiling', async () => {
      mockDbQuery.mockResolvedValue([{ spent_cents: 100 }]);
      const fetchMock = vi.fn(async () => new Response('{"ok":true}', { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);

      const { req, context } = request({ headers: { 'x-api-key': token() } });
      const response = await POST(req, context);

      expect(response.status).toBe(200);
      expect(mockReserve).toHaveBeenCalledTimes(1);

      vi.unstubAllGlobals();
    });

    it('refuses a plan that is granted no coding-harness ceiling at all', async () => {
      mockGetSubscription.mockResolvedValue({ plan_tier: 'free', status: 'active' });
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);

      const { req, context } = request({ headers: { 'x-api-key': token() } });
      const response = await POST(req, context);

      expect(response.status).toBe(402);
      // The holders read for test-account plan overrides is the only other statement.
      const statements = mockDbQuery.mock.calls
        .map((call) => String(call[0]))
        .filter((sql) => !sql.includes('from public.test_accounts'));
      expect(statements).toHaveLength(1);
      expect(statements[0]).toContain('from public.organization_members membership');
      expect(fetchMock).not.toHaveBeenCalled();

      vi.unstubAllGlobals();
    });
  });
});

describe('provider proxy, a model outside the plan or the workspace policy', () => {
  it('refuses it in the provider error shape before reserving or forwarding anything', async () => {
    modelAccess.evaluate.mockResolvedValueOnce({
      allowed: false,
      code: 'provider_proxy_model_not_in_plan',
      message: 'This model is not included in your plan.',
    });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    mockReserve.mockClear();

    const { req, context } = request({ headers: { 'x-api-key': token() } });
    const response = await POST(req, context);

    expect(response.status).toBe(403);
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('provider_proxy_model_not_in_plan');
    expect(body.error.message).toContain('not included in your plan');
    expect(mockReserve).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(modelAccess.evaluate).toHaveBeenCalledWith(
      expect.objectContaining({ providerId: 'anthropic', planTier: expect.any(String) }),
    );

    vi.unstubAllGlobals();
  });

  it('answers an unreadable account rule as a retryable outage, not a refusal', async () => {
    modelAccess.evaluate.mockResolvedValueOnce({
      allowed: false,
      code: 'policy_unavailable',
      message: 'Model availability could not be confirmed. Try again in a moment.',
    });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const { req, context } = request({ headers: { 'x-api-key': token() } });
    const response = await POST(req, context);

    expect(response.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
  });

  it('asks the model policy of the organization that owns the session', async () => {
    mockEvaluateManagedComputeAccess.mockResolvedValueOnce({
      ...ALLOWED_DECISION,
      organizationId: 'org-owner',
    });
    modelAccess.evaluate.mockResolvedValueOnce({
      allowed: false,
      code: 'model_not_allowed',
      message: 'Your workspace does not allow this model.',
    });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const { req, context } = request({ headers: { 'x-api-key': token() } });
    const response = await POST(req, context);

    expect(response.status).toBe(403);
    // The user names the account whose own rules (training, retention) apply;
    // the organization whose policy binds is still the session owner's.
    expect(modelAccess.evaluate).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'org-owner',
        userId: expect.any(String),
        db: { query: mockDbQuery },
      }),
    );
    expect(fetchMock).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
  });
});

describe('provider proxy settlement of a served call', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const encoder = new TextEncoder();
  function sse(event: string, data: unknown): Uint8Array {
    return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  function finalized(): {
    outcome: string;
    actualCostMicrousd: number;
    providerCostMicrousd?: number;
    usage: Record<string, unknown>;
  } {
    expect(mockFinalize).toHaveBeenCalledTimes(1);
    return mockFinalize.mock.calls[0]?.[0];
  }

  it('settles a 2xx answer that carries no usage at the reservation hold, not at zero', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ id: 'resp_1', status: 'queued' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
      ),
    );

    const { req, context } = request({ headers: { 'x-api-key': token() } });
    const response = await POST(req, context);
    await response.text();
    await lastAfterPromise();

    expect(finalized()).toMatchObject({
      outcome: 'completed',
      actualCostMicrousd: RESERVATION.estimatedCostMicrousd,
      usage: { usageSource: 'reservation_hold' },
    });
  });

  it('settles at the hold when the served usage has no price, and settles only once', async () => {
    mockCalculateCostMicrousd.mockImplementation(() => {
      throw new MockUnpricedModelError('anthropic', `${MODEL} (fast)`);
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              model: MODEL,
              usage: { input_tokens: 10, output_tokens: 10, speed: 'fast' },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
      ),
    );

    const { req, context } = request({ headers: { 'x-api-key': token() } });
    const response = await POST(req, context);
    await response.text();
    await lastAfterPromise();

    expect(finalized()).toMatchObject({
      outcome: 'completed',
      actualCostMicrousd: RESERVATION.estimatedCostMicrousd,
      usage: { usageSource: 'reservation_hold', speed: 'fast' },
    });
  });

  it('reads a stream on to its closing frame after the caller hangs up, and bills that count', async () => {
    let upstream!: ReadableStreamDefaultController<Uint8Array>;
    const upstreamBody = new ReadableStream<Uint8Array>({
      start(controller) {
        upstream = controller;
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(upstreamBody, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' },
          }),
      ),
    );
    upstream.enqueue(
      sse('message_start', {
        type: 'message_start',
        message: { model: MODEL, usage: { input_tokens: 900, output_tokens: 1 } },
      }),
    );

    const { req, context } = request({
      headers: { 'x-api-key': token(), 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODEL, stream: true, max_tokens: 8_000, messages: [] }),
    });
    const response = await POST(req, context);
    const callerReader = response.body!.getReader();
    await callerReader.read();
    await callerReader.cancel();

    upstream.enqueue(
      sse('content_block_delta', {
        type: 'content_block_delta',
        delta: { type: 'text_delta', text: 'generated after the caller left' },
      }),
    );
    upstream.enqueue(
      sse('message_delta', {
        type: 'message_delta',
        delta: { stop_reason: 'end_turn' },
        usage: { output_tokens: 4_000 },
      }),
    );
    upstream.enqueue(sse('message_stop', { type: 'message_stop' }));
    upstream.close();
    await lastAfterPromise();

    expect(finalized()).toMatchObject({
      outcome: 'completed',
      actualCostMicrousd: 90_000,
      usage: { inputTokens: 900, outputTokens: 4_000, usageSource: 'provider_reported' },
    });
    expect(mockCalculateListCostMicrousd).toHaveBeenCalledWith(
      'anthropic',
      MODEL,
      expect.objectContaining({ promptTokens: 900, completionTokens: 4_000 }),
    );
  });

  it('bills a stream still open at the function deadline at no less than its hold', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    let upstream!: ReadableStreamDefaultController<Uint8Array>;
    const upstreamBody = new ReadableStream<Uint8Array>({
      start(controller) {
        upstream = controller;
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(upstreamBody, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' },
          }),
      ),
    );
    upstream.enqueue(
      sse('message_start', {
        type: 'message_start',
        message: { model: MODEL, usage: { input_tokens: 900, output_tokens: 1 } },
      }),
    );

    const { req, context } = request({
      headers: { 'x-api-key': token(), 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODEL, stream: true, max_tokens: 8_000, messages: [] }),
    });
    const response = await POST(req, context);
    const callerReader = response.body!.getReader();
    await callerReader.read();
    await callerReader.cancel();
    expect(mockFinalize).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(300_000);
    await lastAfterPromise();

    expect(finalized()).toMatchObject({
      outcome: 'completed',
      actualCostMicrousd: RESERVATION.estimatedCostMicrousd,
      usage: { usageSource: 'reservation_hold' },
    });
  });

  it('holds for and bills the hosted searches a call runs', async () => {
    const holdSearches = priceServerToolUsage({ provider: 'anthropic', webSearchRequests: 2 });
    const billedSearch = priceServerToolUsage({ provider: 'anthropic', webSearchRequests: 1 });
    expect(billedSearch.chargeMicrousd).toBeGreaterThan(0);
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              model: MODEL,
              usage: {
                input_tokens: 6_039,
                output_tokens: 931,
                server_tool_use: { web_search_requests: 1 },
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
      ),
    );

    const { req, context } = request({
      headers: { 'x-api-key': token(), 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 1_024,
        messages: [],
        tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 2 }],
      }),
    });
    const response = await POST(req, context);
    await response.text();
    await lastAfterPromise();

    expect(mockReserve.mock.calls[0]?.[0]).toMatchObject({
      estimatedCostMicrousd: 200_000 + holdSearches.chargeMicrousd,
    });
    expect(finalized()).toMatchObject({
      outcome: 'completed',
      actualCostMicrousd: 90_000 + billedSearch.chargeMicrousd,
      providerCostMicrousd: 70_000 + billedSearch.providerMicrousd,
      usage: { webSearchRequests: 1, usageSource: 'provider_reported' },
    });
  });

  it('refuses fast mode in the provider error shape before reserving or forwarding', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const { req, context } = request({
      headers: { 'x-api-key': token(), 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODEL, max_tokens: 64, speed: 'fast', messages: [] }),
    });
    const response = await POST(req, context);

    expect(response.status).toBe(400);
    const body = (await response.json()) as { type: string; error: { code: string } };
    expect(body.type).toBe('error');
    expect(body.error.code).toBe('fast_mode_unavailable');
    expect(mockReserve).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

type ImportedModule1 = typeof import('@/lib/services/cloud-code-session-service');
type ImportedModule0 = typeof import('@/lib/services/llm-cost-calculator');
