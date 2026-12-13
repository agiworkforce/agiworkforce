import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { NextRequest } from 'next/server';
type ScanModule0 = typeof import('@/lib/error-handler');
type ScanModule1 = typeof import('@/lib/server/media-storage');
type ScanModule2 = typeof import('@/lib/services/managed-usage-request-service');
type ScanModule3 = typeof import('@/lib/server/image-generation-jobs');
type ManagedAdmissionModule = typeof import('@/lib/server/managed-cloud-routing/admission');

vi.mock('server-only', () => ({}));

// Provenance is this file's subject. The generation job admits its fixed model on
// its route, which reads the workspace policy and the operator switches from the
// database this file fakes; admission has its own tests
// (image-job-executor.admission.test.ts), so here the route is admitted. The route
// gate keeps the model-policy half it always exercised, as media-image-generate does.
vi.mock('@/lib/server/managed-cloud-routing/admission', async (importOriginal) => ({
  ...(await importOriginal<ManagedAdmissionModule>()),
  admitManagedCloudRoute: async () => ({ status: 'admitted' }),
}));
vi.mock('@/lib/server/managed-cloud-routing/route-gate', async () => {
  const { buildModelPolicyGateResponse } = await import('@/lib/managed-compute-gate');
  return {
    buildManagedRouteGateResponse: (
      userId: string,
      request: Parameters<typeof buildModelPolicyGateResponse>[1],
      model: Parameters<typeof buildModelPolicyGateResponse>[2],
      headers?: HeadersInit,
    ) => buildModelPolicyGateResponse(userId, request, model, headers),
  };
});
// The request classifier is its own suite's subject; provenance needs an allowed request.
vi.mock('@/lib/moderation/image-request-classifier', async (importOriginal) => ({
  ...(await importOriginal<ImageRequestClassifierModule>()),
  screenImageRequest: async () => ({ allowed: true, classifierModel: 'fixture-classifier' }),
}));
type AdultEligibilityModule = typeof import('@/lib/server/adult-eligibility');
const ageDecision = vi.hoisted(() => ({
  row: { adult_eligibility_outcome: 'eligible', adult_eligibility_minimum_age: 18 } as {
    adult_eligibility_outcome: string | null;
    adult_eligibility_minimum_age: number | null;
  },
  unreadable: false,
  asked: [] as string[],
}));
vi.mock('@/lib/server/adult-eligibility', async (importOriginal) => {
  const actual = await importOriginal<AdultEligibilityModule>();
  return {
    ...actual,
    readAdultEligibilityState: async (userId: string) => {
      ageDecision.asked.push(userId);
      if (ageDecision.unreadable) throw new Error('adult eligibility unreadable');
      return actual.adultEligibilityStateOf(ageDecision.row);
    },
  };
});
beforeEach(() => {
  ageDecision.row = { adult_eligibility_outcome: 'eligible', adult_eligibility_minimum_age: 18 };
  ageDecision.unreadable = false;
  ageDecision.asked = [];
});

vi.mock('@/lib/rate-limit', async () => ({
  ...(await vi.importActual<RateLimitModule>('@/lib/rate-limit')),
  withRateLimit: vi.fn().mockResolvedValue(null),
}));
vi.mock('@/lib/csrf', async () => ({
  ...(await vi.importActual<CsrfModule>('@/lib/csrf')),
  requireCsrfToken: vi.fn().mockResolvedValue(null),
}));
vi.mock('@/lib/cors', async () => ({
  ...(await vi.importActual<CorsModule>('@/lib/cors')),

  handleCorsPreflightRequest: vi.fn().mockReturnValue(null),
  getCorsHeaders: vi.fn().mockReturnValue({}),
  getSecurityHeaders: vi.fn().mockReturnValue({}),
  withCorsRoute:
    (handler: (...args: unknown[]) => Promise<Response>) =>
    (...args: unknown[]) =>
      handler(...args),
}));
vi.mock('@/lib/logger', async () => ({
  ...(await vi.importActual<LoggerModule>('@/lib/logger')),

  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

const mockGetClerkAuthUser = vi.fn();
vi.mock('@/lib/api-auth', async () => ({
  ...(await vi.importActual<ApiAuthModule>('@/lib/api-auth')),

  getClerkAuthUser: (...args: unknown[]) => mockGetClerkAuthUser(...args),
}));

const mockGetSubscription = vi.fn();
vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: { getSubscription: (...args: unknown[]) => mockGetSubscription(...args) },
}));

vi.mock('@/lib/neon-db', () => ({ getServiceClient: vi.fn(() => ({})) }));

vi.mock('@/lib/error-handler', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return { withErrorHandler: actual.withErrorHandler, handleError: actual.handleError };
});

const storageMocks = vi.hoisted(() => ({
  configured: vi.fn(() => true),
  store: vi.fn(async () => ({ pathname: 'users/u/img.png', byteSize: 12 })),
  del: vi.fn(async () => undefined),
  url: vi.fn((id: string) => `/api/files/${id}`),
  read: vi.fn(),
  stream: vi.fn(),
}));
vi.mock('@/lib/server/media-storage', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  isMediaStorageConfigured: storageMocks.configured,
  isImageStorageConfigured: storageMocks.configured,
  storeMedia: storageMocks.store,
  deleteStoredMedia: storageMocks.del,
  authenticatedMediaUrl: storageMocks.url,
  readStoredMedia: storageMocks.read,
  streamStoredMedia: storageMocks.stream,
}));

const assetMocks = vi.hoisted(() => ({
  insert: vi.fn(async (_params: { metadata?: { aiAct?: unknown } }) => 'asset-1'),
  insertMany: vi.fn(async (_params: Array<{ model?: string; metadata?: { aiAct?: unknown } }>) => [
    'asset-1',
  ]),
  byId: vi.fn(),
}));
vi.mock('@/lib/server/media-assets', async () => ({
  ...(await vi.importActual<MediaAssetsModule>('@/lib/server/media-assets')),

  insertMediaAsset: assetMocks.insert,
  insertMediaAssetsAtomically: assetMocks.insertMany,
  getActiveWorkspaceMediaAssetById: assetMocks.byId,
}));

const imageJobs = vi.hoisted(() => {
  type Job = Record<string, unknown> & { id: string };
  const store = new Map<string, Job>();
  const update = (jobId: string, patch: Record<string, unknown>): Job => {
    const next = { ...store.get(jobId)!, ...patch, updatedAt: new Date().toISOString() };
    store.set(jobId, next);
    return next;
  };
  return {
    store,
    maxAttempts: 3,
    create: async (input: Record<string, unknown>): Promise<Job> => {
      const now = new Date().toISOString();
      const job: Job = {
        id: String(input['id']),
        userId: input['userId'],
        organizationId: input['organizationId'] ?? null,
        conversationId: input['conversationId'] ?? null,
        idempotencyKey: input['idempotencyKey'],
        requestHash: input['requestHash'],
        billingLeaseToken: input['billingLeaseToken'],
        provider: input['provider'],
        model: input['model'],
        operation: input['operation'],
        prompt: input['prompt'],
        plan: input['plan'],
        sourceImageSha256: input['sourceImageSha256'] ?? null,
        maskImageSha256: input['maskImageSha256'] ?? null,
        imageCount: input['imageCount'],
        sourceSurface: input['sourceSurface'],
        estimatedCostMicrousd: input['estimatedCostMicrousd'],
        actualCostMicrousd: null,
        status: 'queued',
        attempts: 0,
        maxAttempts: imageJobs.maxAttempts,
        attemptStartedAt: null,
        retryable: false,
        publicError: null,
        cancelRequestedAt: null,
        billingOutcome: null,
        billingSettlementStatus: null,
        nextAttemptAt: now,
        claimToken: null,
        claimExpiresAt: null,
        createdAt: now,
        updatedAt: now,
        terminalAt: null,
      };
      store.set(job.id, job);
      return job;
    },
    claim: async (input: { jobId: string; claimToken: string }) => {
      const job = store.get(input.jobId);
      if (!job) return null;
      return update(input.jobId, {
        status: 'processing',
        attempts: Number(job['attempts']) + 1,
        claimToken: input.claimToken,
      });
    },
    complete: async (input: { jobId: string; actualCostMicrousd: number }) =>
      update(input.jobId, {
        status: 'completed',
        actualCostMicrousd: input.actualCostMicrousd,
        billingOutcome: 'completed',
        terminalAt: new Date().toISOString(),
      }),
    fail: async (input: { jobId: string; publicError: string }) =>
      update(input.jobId, {
        status: 'failed',
        retryable: false,
        publicError: input.publicError,
        terminalAt: new Date().toISOString(),
      }),
    defer: async (input: { jobId: string; publicError: string }) =>
      update(input.jobId, { status: 'failed', retryable: true, publicError: input.publicError }),
  };
});
vi.mock('@/lib/server/image-generation-jobs', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  countRequestedImagesSince: async () => 0,
  createImageGenerationJob: imageJobs.create,
  claimImageGenerationJobAttempt: imageJobs.claim,
  completeImageGenerationJob: imageJobs.complete,
  failImageGenerationJob: imageJobs.fail,
  deferImageGenerationJobFailure: imageJobs.defer,
  getImageGenerationJobByIdempotencyKey: async () => null,
  listImageGenerationJobAssetIds: async () => [],
}));

const managedUsageMocks = vi.hoisted(() => ({
  reserve: vi.fn(),
  providerStarted: vi.fn(async () => undefined),
  finalize: vi.fn(async () => ({ requestStatus: 'completed', settlementStatus: 'succeeded' })),
  delivered: vi.fn(async () => undefined),
}));
const rlsMocks = vi.hoisted(() => ({ getUserScopedDb: vi.fn() }));
vi.mock('@/lib/server/rls-db', async () => ({
  ...(await vi.importActual<RlsDbModule>('@/lib/server/rls-db')),

  getUserScopedDb: (...args: unknown[]) => rlsMocks.getUserScopedDb(...args),
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  reserveManagedUsageRequest: managedUsageMocks.reserve,
  markManagedUsageProviderStarted: managedUsageMocks.providerStarted,
  finalizeManagedUsageRequest: managedUsageMocks.finalize,
  markManagedUsageClientDelivered: managedUsageMocks.delivered,
}));

// Provider bytes leave through the egress guard rather than global fetch, so
// the URL candidate is resolved here the same way the route resolves it.
vi.mock('@/lib/url-fetch/guarded-fetch', async () => ({
  ...(await vi.importActual<GuardedFetchModule>('@/lib/url-fetch/guarded-fetch')),

  createDeadline: () => ({
    signal: new AbortController().signal,
    reason: () => null,
    release: () => undefined,
  }),
  guardedFetch: async (target: URL) => ({
    ok: true as const,
    kind: 'response' as const,
    response: (await mockFetch(target.toString())) as Response,
    url: target,
    hops: 0,
  }),
}));

const mockFetch = vi.fn();
global.fetch = mockFetch;

const PROVIDER_HOSTS = ['api.openai.com', 'generativelanguage.googleapis.com'];

function isProviderCall(call: unknown[]): boolean {
  const target = String(call[0]);
  return PROVIDER_HOSTS.some((host) => target.includes(host));
}

function providerCalls(): unknown[][] {
  return mockFetch.mock.calls.filter(isProviderCall);
}

function databaseResponse() {
  return { ok: true, json: async () => ({ command: 'SELECT', rowCount: 0, rows: [], fields: [] }) };
}

import { extractEmbeddedProvenance } from '@agiworkforce/compliance';
import { POST } from '@/app/api/media/image/generate/route';
import { GET as GET_FILE } from '@/app/api/files/[id]/route';
import {
  AI_GENERATED_HEADER,
  AI_GENERATED_PROVENANCE_HEADER,
  hasAiGeneratedProvenance,
} from '@/lib/compliance/ai-act';

type ImageRequestClassifierModule = typeof import('@/lib/moderation/image-request-classifier');
type RateLimitModule = typeof import('@/lib/rate-limit');
type CsrfModule = typeof import('@/lib/csrf');
type CorsModule = typeof import('@/lib/cors');
type LoggerModule = typeof import('@/lib/logger');
type ApiAuthModule = typeof import('@/lib/api-auth');
type MediaAssetsModule = typeof import('@/lib/server/media-assets');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type GuardedFetchModule = typeof import('@/lib/url-fetch/guarded-fetch');

const BASE_URL = 'http://localhost/api/media/image/generate';
const TEST_USER = { userId: 'user-test-id', email: 'test@example.com' };
const ORGANIZATION_ID = '11111111-1111-4111-8111-111111111111';
const PREMIUM_SUBSCRIPTION = { status: 'active', plan_tier: 'premium' };

const PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function authedRequest(
  body: unknown,
  idempotencyKey = 'agi.media.web.image.operation-123',
): NextRequest {
  return new NextRequest(BASE_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer valid-test-token',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify(body),
  });
}

describe('Article 50(2), generated image provenance', () => {
  let queuedProviderResponses: unknown[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    imageJobs.store.clear();
    imageJobs.maxAttempts = 3;
    mockGetClerkAuthUser.mockResolvedValue(TEST_USER);
    mockGetSubscription.mockResolvedValue(PREMIUM_SUBSCRIPTION);
    rlsMocks.getUserScopedDb.mockResolvedValue({
      db: {},
      userId: TEST_USER.userId,
      organizationId: ORGANIZATION_ID,
    });
    managedUsageMocks.reserve.mockImplementation(async (input: Record<string, unknown>) => ({
      ...input,
      leaseToken: 'lease-image',
    }));
    storageMocks.configured.mockReturnValue(true);
    storageMocks.store.mockResolvedValue({ pathname: 'users/u/img.png', byteSize: 12 });
    assetMocks.insert.mockResolvedValue('asset-1');
    assetMocks.insertMany.mockResolvedValue(['asset-1']);

    process.env['OPENAI_API_KEY'] = 'sk-test-openai-key';
    delete process.env['GOOGLE_API_KEY'];

    queuedProviderResponses = [];
    mockFetch.mockImplementation(async (input: RequestInfo | URL) => {
      if (!isProviderCall([input])) return databaseResponse();
      return (
        queuedProviderResponses.shift() ?? {
          ok: true,
          json: async () => ({ data: [{ b64_json: PNG_B64 }] }),
        }
      );
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('fails closed before reservation or provider egress when production storage is unavailable', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    storageMocks.configured.mockReturnValue(false);

    const response = await POST(authedRequest({ prompt: 'a cat' }));
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.error).toMatchObject({
      type: 'server_error',
      code: 'media_storage_unavailable',
    });
    expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
    expect(managedUsageMocks.providerStarted).not.toHaveBeenCalled();
    expect(managedUsageMocks.finalize).not.toHaveBeenCalled();
    // The scope is resolved once for the entitlement read, so the guarantee
    // here is that nothing is catalogued or reserved, not that no connection
    // was opened.
    expect(assetMocks.insertMany).not.toHaveBeenCalled();
    expect(providerCalls()).toEqual([]);
  });

  it('returns a machine-readable claim for every generated image', async () => {
    const response = await POST(authedRequest({ prompt: 'a cat' }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.provenance).toHaveLength(body.images.length);
    expect(hasAiGeneratedProvenance(body.provenance[0])).toBe(true);
    expect(body.provenance[0].kind).toBe('image');
    expect(body.provenance[0].provider).toBe('openai');
    expect(body.provenance[0].model).toBe(body.catalog_model);
  });

  it('writes the claim into the stored image file', async () => {
    const response = await POST(authedRequest({ prompt: 'a cat' }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(storageMocks.store).toHaveBeenCalledTimes(1);
    const stored = (storageMocks.store.mock.calls[0] as unknown as [{ data: Buffer }])[0].data;
    expect(extractEmbeddedProvenance(new Uint8Array(Buffer.from(PNG_B64, 'base64')))).toBeNull();
    expect(extractEmbeddedProvenance(stored)).toEqual(body.provenance[0]);
  });

  it('writes the claim into inline image bytes when no library storage is configured', async () => {
    storageMocks.configured.mockReturnValue(false);

    const response = await POST(authedRequest({ prompt: 'a cat' }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(storageMocks.store).not.toHaveBeenCalled();
    const inline = new Uint8Array(Buffer.from(body.images[0].b64_json, 'base64'));
    expect(extractEmbeddedProvenance(inline)).toEqual(body.provenance[0]);
  });

  it('delivers no image whose bytes cannot carry the claim', async () => {
    queuedProviderResponses.push({
      ok: true,
      json: async () => ({ data: [{ b64_json: Buffer.from('not an image').toString('base64') }] }),
    });

    const response = await POST(authedRequest({ prompt: 'a cat' }));
    const body = await response.json();

    expect(response.status).toBe(502);
    expect(body.images).toEqual([]);
    expect(storageMocks.store).not.toHaveBeenCalled();
    expect(assetMocks.insertMany).not.toHaveBeenCalled();
  });

  it('binds the claim to the image bytes, not to their transport encoding', async () => {
    const response = await POST(authedRequest({ prompt: 'a cat' }));
    const body = await response.json();

    const expected = createHash('sha256').update(Buffer.from(PNG_B64, 'base64')).digest('hex');
    expect(body.provenance[0].content_hash_sha256).toBe(expected);
  });

  it('marks the response itself so a consumer that never parses the body detects it', async () => {
    const response = await POST(authedRequest({ prompt: 'a cat' }));

    expect(response.headers.get(AI_GENERATED_HEADER)).toBe('true');
  });

  it('writes the claim onto the asset row', async () => {
    const response = await POST(authedRequest({ prompt: 'a cat' }));
    const body = await response.json();

    expect(assetMocks.insertMany).toHaveBeenCalledTimes(1);
    const written = assetMocks.insertMany.mock.calls[0]?.[0]?.[0];
    expect(hasAiGeneratedProvenance(written?.metadata?.aiAct)).toBe(true);
    expect(written?.model).toBe(body.catalog_model);
    expect((written?.metadata?.aiAct as { model?: string } | undefined)?.model).toBe(
      body.catalog_model,
    );
  });

  it('loads an owned edit source through its private storage pathname', async () => {
    const sourceAssetId = '22222222-2222-4222-8222-222222222222';
    const sourcePathname =
      'private-media/image/0123456789abcdef0123456789abcdef/22222222-2222-4222-8222-222222222222.png';
    const sourceBytes = Buffer.from(PNG_B64, 'base64');
    assetMocks.byId.mockResolvedValue({
      id: sourceAssetId,
      userId: TEST_USER.userId,
      kind: 'image',
      mimeType: 'image/png',
      byteSize: sourceBytes.byteLength,
      storageUrl: sourcePathname,
      storagePathname: sourcePathname,
      metadata: {},
      deletedAt: null,
    });
    storageMocks.read.mockResolvedValue({ data: sourceBytes, contentType: 'image/png' });

    const response = await POST(
      authedRequest({
        prompt: 'make the background warmer',
        provider: 'openai',
        operation: 'edit',
        source_image: { asset_id: sourceAssetId },
      }),
    );

    expect(response.status).toBe(200);
    expect(assetMocks.byId).toHaveBeenCalledWith(
      TEST_USER.userId,
      sourceAssetId,
      expect.anything(),
      { organizationId: ORGANIZATION_ID },
    );
    expect(storageMocks.read).toHaveBeenCalledWith(sourcePathname);
    expect(providerCalls()).toHaveLength(1);
    expect(String(providerCalls()[0]?.[0])).toContain('api.openai.com');
  });

  it('rejects a non-image asset before reading private bytes or calling the provider', async () => {
    const sourceAssetId = '33333333-3333-4333-8333-333333333333';
    assetMocks.byId.mockResolvedValue({
      id: sourceAssetId,
      userId: TEST_USER.userId,
      kind: 'file',
      mimeType: 'application/pdf',
      byteSize: 12,
      storageUrl: 'private-media/file/owner/source.pdf',
      storagePathname: 'private-media/file/owner/source.pdf',
      metadata: {},
      deletedAt: null,
    });

    const response = await POST(
      authedRequest({
        prompt: 'edit this source',
        provider: 'openai',
        operation: 'edit',
        source_image: { asset_id: sourceAssetId },
      }),
    );

    expect(response.status).toBe(422);
    expect(storageMocks.read).not.toHaveBeenCalled();
    expect(providerCalls()).toEqual([]);
  });

  it('holds the reservation for a retry when an earlier attempt cannot persist the batch', async () => {
    queuedProviderResponses.push({
      ok: true,
      json: async () => ({ data: [{ b64_json: PNG_B64 }, { b64_json: PNG_B64 }] }),
    });
    storageMocks.store
      .mockResolvedValueOnce({ pathname: 'users/u/first.png', byteSize: 12 })
      .mockRejectedValueOnce(new Error('second object write failed'));

    const response = await POST(authedRequest({ prompt: 'two cats', n: 2 }));
    const body = await response.json();

    expect(response.status).toBe(502);
    expect(body).toMatchObject({ success: false, images: [], persisted: false, retryable: true });
    expect(storageMocks.del).toHaveBeenCalledWith('users/u/first.png');
    expect(managedUsageMocks.finalize).not.toHaveBeenCalled();
  });

  it('removes every staged sibling and refunds when the last attempt cannot persist the batch', async () => {
    imageJobs.maxAttempts = 1;
    queuedProviderResponses.push({
      ok: true,
      json: async () => ({ data: [{ b64_json: PNG_B64 }, { b64_json: PNG_B64 }] }),
    });
    storageMocks.store
      .mockResolvedValueOnce({ pathname: 'users/u/first.png', byteSize: 12 })
      .mockRejectedValueOnce(new Error('second object write failed'));

    const response = await POST(authedRequest({ prompt: 'two cats', n: 2 }));
    const body = await response.json();

    expect(response.status).toBe(502);
    expect(body).toMatchObject({ success: false, images: [], persisted: false });
    expect(assetMocks.insertMany).not.toHaveBeenCalled();
    expect(storageMocks.del).toHaveBeenCalledWith('users/u/first.png');
    expect(managedUsageMocks.finalize).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'failed', actualCostMicrousd: 0 }),
    );
  });

  it('rolls back all staged objects and refunds when the catalog transaction fails on the last attempt', async () => {
    imageJobs.maxAttempts = 1;
    queuedProviderResponses.push({
      ok: true,
      json: async () => ({ data: [{ b64_json: PNG_B64 }, { b64_json: PNG_B64 }] }),
    });
    storageMocks.store
      .mockResolvedValueOnce({ pathname: 'users/u/first.png', byteSize: 12 })
      .mockResolvedValueOnce({ pathname: 'users/u/second.png', byteSize: 12 });
    assetMocks.insertMany.mockRejectedValueOnce(new Error('catalog transaction rolled back'));

    const response = await POST(authedRequest({ prompt: 'two cats', n: 2 }));

    expect(response.status).toBe(502);
    expect(storageMocks.del).toHaveBeenCalledWith('users/u/first.png');
    expect(storageMocks.del).toHaveBeenCalledWith('users/u/second.png');
    expect(managedUsageMocks.finalize).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'failed', actualCostMicrousd: 0 }),
    );
  });

  it.each(['web', 'mobile', 'desktop'] as const)(
    'persists the %s source surface parsed from the managed-media identity',
    async (sourceSurface) => {
      await POST(
        authedRequest(
          { prompt: `a cat sent from ${sourceSurface}` },
          `agi.media.${sourceSurface}.image.operation-123`,
        ),
      );

      expect(assetMocks.insertMany).toHaveBeenCalledWith(
        [expect.objectContaining({ sourceSurface })],
        expect.anything(),
      );
    },
  );

  it('binds the claim to the bytes when the provider returns a URL instead of base64', async () => {
    mockFetch.mockImplementation(async (input: unknown) => {
      const url = typeof input === 'string' ? input : String((input as { url?: string }).url ?? '');
      if (url.includes('api.openai.com')) {
        return { ok: true, json: async () => ({ data: [{ url: 'https://cdn.test/img.png' }] }) };
      }
      if (!url.includes('cdn.test')) return databaseResponse();
      return {
        ok: true,
        headers: new Headers({ 'content-type': 'image/png' }),
        arrayBuffer: async () => Uint8Array.from(Buffer.from(PNG_B64, 'base64')).buffer,
      };
    });

    const response = await POST(authedRequest({ prompt: 'a cat' }));
    const body = await response.json();

    const expected = createHash('sha256').update(Buffer.from(PNG_B64, 'base64')).digest('hex');
    expect(body.provenance[0].content_hash_sha256).toBe(expected);
    const written = assetMocks.insertMany.mock.calls[0]?.[0]?.[0];
    expect(
      (written?.metadata?.aiAct as { content_hash_sha256?: string })?.content_hash_sha256,
    ).toBe(expected);
  });

  it('marks images even when object storage is unconfigured and bytes stay inline', async () => {
    storageMocks.configured.mockReturnValue(false);

    const response = await POST(authedRequest({ prompt: 'a cat' }));
    const body = await response.json();

    expect(body.persisted).toBe(false);
    expect(hasAiGeneratedProvenance(body.provenance[0])).toBe(true);
  });
});

describe('Article 50(2), the mark survives to the download', () => {
  const ASSET_ID = '11111111-1111-4111-8111-111111111111';

  beforeEach(() => {
    vi.clearAllMocks();
    imageJobs.store.clear();
    imageJobs.maxAttempts = 3;
    mockGetClerkAuthUser.mockResolvedValue(TEST_USER);
    rlsMocks.getUserScopedDb.mockResolvedValue({
      db: {},
      userId: TEST_USER.userId,
      organizationId: null,
    });
    mockFetch.mockImplementation(async () => databaseResponse());
    storageMocks.configured.mockReturnValue(true);
    storageMocks.stream.mockImplementation(async () => {
      const data = Buffer.from(PNG_B64, 'base64');
      return {
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new Uint8Array(data));
            controller.close();
          },
        }),
        contentType: 'image/png',
        contentLength: data.byteLength,
        contentRange: undefined,
      };
    });
  });

  function storedRow(metadata: Record<string, unknown>) {
    return {
      id: ASSET_ID,
      userId: TEST_USER.userId,
      kind: 'image',
      mimeType: 'image/png',
      byteSize: 12,
      storageUrl: 'users/u/img.png',
      storagePathname: 'users/u/img.png',
      metadata,
      deletedAt: null,
    };
  }

  function fileRequest() {
    return [
      new NextRequest(`http://localhost/api/files/${ASSET_ID}`),
      { params: Promise.resolve({ id: ASSET_ID }) },
    ] as const;
  }

  it('re-emits the claim the generation route persisted', async () => {
    mockGetSubscription.mockResolvedValue(PREMIUM_SUBSCRIPTION);
    rlsMocks.getUserScopedDb.mockResolvedValue({
      db: {},
      userId: TEST_USER.userId,
      organizationId: ORGANIZATION_ID,
    });
    managedUsageMocks.reserve.mockImplementation(async (input: Record<string, unknown>) => ({
      ...input,
      leaseToken: 'lease-image',
    }));
    storageMocks.store.mockResolvedValue({ pathname: 'users/u/img.png', byteSize: 12 });
    assetMocks.insert.mockResolvedValue(ASSET_ID);
    assetMocks.insertMany.mockResolvedValue([ASSET_ID]);
    process.env['OPENAI_API_KEY'] = 'sk-test-openai-key';
    mockFetch.mockImplementation(async (input: RequestInfo | URL) =>
      isProviderCall([input])
        ? { ok: true, json: async () => ({ data: [{ b64_json: PNG_B64 }] }) }
        : databaseResponse(),
    );

    await POST(authedRequest({ prompt: 'a cat' }));
    expect(assetMocks.insertMany.mock.calls[0]?.[0]?.[0]).toMatchObject({
      organizationId: ORGANIZATION_ID,
    });
    const persisted = assetMocks.insertMany.mock.calls[0]?.[0]?.[0]?.metadata as Record<
      string,
      unknown
    >;
    assetMocks.byId.mockResolvedValue(storedRow(persisted));

    const response = await GET_FILE(...fileRequest());

    expect(response.status).toBe(200);
    expect(response.headers.get(AI_GENERATED_HEADER)).toBe('true');
    const header = response.headers.get(AI_GENERATED_PROVENANCE_HEADER);
    expect(header).toBeTruthy();
    expect(hasAiGeneratedProvenance(JSON.parse(header as string))).toBe(true);
  });

  it('serves no marker for an asset that carries no claim', async () => {
    assetMocks.byId.mockResolvedValue(storedRow({ filename: 'notes.png' }));

    const response = await GET_FILE(...fileRequest());

    expect(response.status).toBe(200);
    expect(response.headers.get(AI_GENERATED_HEADER)).toBeNull();
    expect(response.headers.get(AI_GENERATED_PROVENANCE_HEADER)).toBeNull();
  });

  it('serves no marker when the stored claim is malformed', async () => {
    assetMocks.byId.mockResolvedValue(storedRow({ aiAct: { version: 1, model: 'x' } }));

    const response = await GET_FILE(...fileRequest());

    expect(response.headers.get(AI_GENERATED_HEADER)).toBeNull();
  });
});
