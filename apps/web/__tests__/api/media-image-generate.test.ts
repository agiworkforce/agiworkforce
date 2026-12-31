import { createHash } from 'node:crypto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { extractEmbeddedProvenance } from '@agiworkforce/compliance';
type ScanModule0 = typeof import('@/lib/server/media-storage');
type ScanModule1 = typeof import('@agiworkforce/types');
type ScanModule2 = typeof import('@/lib/errors');
type ScanModule3 = typeof import('@/lib/error-handler');
type ScanModule4 = typeof import('@/lib/server/media-assets');
type ScanModule5 = typeof import('@/lib/services/managed-usage-request-service');
type ScanModule6 = typeof import('@/lib/services/cogs-ledger-service');
type ScanModule7 = typeof import('next/server');
type ScanModule8 = typeof import('@/lib/server/image-generation-jobs');
type ScanModule9 = typeof import('@/lib/jobs/job-service');

const imageRouteFixtures = vi.hoisted(() => ({
  liveGeminiModelId: '',
  liveGeminiApiModelId: '',
  liveGeminiCostMicrousd: 0,
  openAiModelId: '',
  openAiApiModelId: '',
  imagenModelId: 'fixture-image-model-standard',
  imagenApiModelId: 'fixture-image-wire-standard',
  fastImagenModelId: 'fixture-image-model-economy',
  fastImagenApiModelId: 'fixture-image-wire-economy',
  unavailableModelId: 'fixture-image-model-unavailable',
  deprecatedModelId: 'fixture-image-model-deprecated',
}));
const VALID_JPEG_BASE64 =
  '/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AKpAB//Z';

type ManagedAdmissionModule = typeof import('@/lib/server/managed-cloud-routing/admission');

vi.mock('server-only', () => ({}));

// The route gate adds managed admission to the workspace model policy, and its own test covers
// that half; this file keeps the policy half it always exercised.
// The generation job admits its fixed model on the route it dispatches through, which reads the
// workspace policy and the operator switches from the database this file fakes. Admission has its
// own tests (image-job-executor.admission.test.ts), so here the route is admitted.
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

const imageRequestScreen = vi.hoisted(() => ({ screen: vi.fn() }));
const savedImageModel = vi.hoisted(() => ({ id: null as string | null }));
vi.mock('@/lib/services/user-routing-preferences', async (importOriginal) => ({
  ...(await importOriginal<UserRoutingPreferencesModule>()),
  resolveUserMediaModelPreferences: async () => ({ imageModel: savedImageModel.id }),
}));
vi.mock('@/lib/moderation/image-request-classifier', async (importOriginal) => ({
  ...(await importOriginal<ImageRequestClassifierModule>()),
  screenImageRequest: (...args: unknown[]) => imageRequestScreen.screen(...args),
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

const trainingMocks = vi.hoisted(() => ({
  optedOut: false,
  mayTrain: new Set<string>(),
}));

vi.mock('@/lib/server/side-call-training-policy', async (importOriginal) => ({
  ...(await importOriginal<SideCallTrainingPolicyModule>()),
  sideCallTrainingOptOut: vi.fn(async () => trainingMocks.optedOut),
}));

vi.mock('@agiworkforce/model-registry', async (importOriginal) => {
  const actual = await importOriginal<ModelRegistryModule>();
  return {
    ...actual,
    providerKeepsInputsOutOfTraining: (provider: string) =>
      !trainingMocks.mayTrain.has(provider) && actual.providerKeepsInputsOutOfTraining(provider),
  };
});

const mediaPersistenceMocks = vi.hoisted(() => ({
  storageConfigured: vi.fn(() => false),
  storeMedia: vi.fn(),
  deleteStoredMedia: vi.fn(async () => undefined),
}));

vi.mock('@/lib/server/media-storage', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  isImageStorageConfigured: mediaPersistenceMocks.storageConfigured,
  storeMedia: mediaPersistenceMocks.storeMedia,
  deleteStoredMedia: mediaPersistenceMocks.deleteStoredMedia,
}));

vi.mock('@agiworkforce/types', async () => {
  const actual = await vi.importActual<ScanModule1>('@agiworkforce/types');
  const liveGeminiImageModel = actual
    .getModels({ modelTypes: ['image'], requireCapabilities: { imageGen: true } })
    .find(
      (model) =>
        model.provider === 'google' && model.imageApi === 'gemini' && actual.isModelLive(model),
    );
  if (!liveGeminiImageModel) throw new Error('Canonical Gemini image model fixture is missing');
  const liveOpenAiImageModel = actual
    .getModels({ modelTypes: ['image'], requireCapabilities: { imageGen: true } })
    .find((model) => model.provider === 'openai' && actual.isExecutableImageModel(model));
  if (!liveOpenAiImageModel) throw new Error('Canonical OpenAI image model fixture is missing');
  imageRouteFixtures.liveGeminiModelId = liveGeminiImageModel.id;
  imageRouteFixtures.liveGeminiApiModelId =
    liveGeminiImageModel.apiModelId ?? liveGeminiImageModel.id;
  // The published per-image price, charged exactly: the ledger settles in
  // microUSD since 0182, so this no longer rounds up to a whole cent.
  imageRouteFixtures.liveGeminiCostMicrousd = Math.ceil(
    (liveGeminiImageModel.imagePerImageCost ?? 0) * 1_000_000,
  );
  imageRouteFixtures.openAiModelId = liveOpenAiImageModel.id;
  imageRouteFixtures.openAiApiModelId = liveOpenAiImageModel.apiModelId ?? liveOpenAiImageModel.id;
  const syntheticGoogleImageModels = [
    liveGeminiImageModel,
    {
      id: imageRouteFixtures.imagenModelId,
      apiModelId: imageRouteFixtures.imagenApiModelId,
      imageApi: 'imagen',
      name: 'Synthetic standard image fixture',
      provider: 'google',
      modelType: 'image',
      imagePerImageCost: 0.04,
      capabilities: { imageGen: true },
    },
    {
      id: imageRouteFixtures.fastImagenModelId,
      apiModelId: imageRouteFixtures.fastImagenApiModelId,
      imageApi: 'imagen',
      name: 'Synthetic economy image fixture',
      provider: 'google',
      modelType: 'image',
      imagePerImageCost: 0.02,
      capabilities: { imageGen: true },
    },
    {
      id: imageRouteFixtures.unavailableModelId,
      apiModelId: 'fixture-image-wire-unavailable',
      imageApi: 'gemini',
      name: 'Synthetic unavailable image fixture',
      provider: 'google',
      modelType: 'image',
      imagePerImageCost: 0.03,
      capabilities: { imageGen: true },
      availability: 'unavailable',
    },
    {
      id: imageRouteFixtures.deprecatedModelId,
      apiModelId: 'fixture-image-wire-deprecated',
      imageApi: 'imagen',
      name: 'Synthetic deprecated image fixture',
      provider: 'google',
      modelType: 'image',
      imagePerImageCost: 0.03,
      capabilities: { imageGen: true },
      deprecated: true,
      status: 'deprecated',
    },
  ];
  return {
    ...actual,
    getRoutingSlotModel: vi.fn((slot: any) => {
      if (slot === 'image_generation') return imageRouteFixtures.openAiModelId;
      return actual.getRoutingSlotModel(slot);
    }),
    getModelsForProvider: vi.fn((provider: any, options?: any) => {
      if (provider === 'google') {
        return syntheticGoogleImageModels;
      }
      return actual.getModelsForProvider(provider, options);
    }),
    getModelMetadataById: vi.fn((id: string) => {
      const synthetic = syntheticGoogleImageModels.find(
        (model) => model.id === id || model.apiModelId === id,
      );
      if (synthetic) return synthetic;
      return actual.getModelMetadataById(id);
    }),
  };
});

vi.mock('@/lib/rate-limit', async () => ({
  ...(await vi.importActual<RateLimitModule>('@/lib/rate-limit')),

  withRateLimit: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/lib/logger', async () => ({
  ...(await vi.importActual<LoggerModule>('@/lib/logger')),

  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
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
}));

const mockGetClerkAuthUser = vi.fn();

vi.mock('@/lib/api-auth', async () => ({
  ...(await vi.importActual<ApiAuthModule>('@/lib/api-auth')),

  getClerkAuthUser: (...args: unknown[]) => mockGetClerkAuthUser(...args),
}));

vi.mock('@/lib/neon-db', () => ({
  getServiceClient: vi.fn(() => ({})),
}));

vi.mock('@/lib/server/neon-db', async () => ({
  ...(await vi.importActual<NeonDbModule>('@/lib/server/neon-db')),

  getNeonDb: vi.fn(() => ({
    query: vi.fn(async () => []),
    execute: vi.fn(async () => undefined),
    transaction: vi.fn(),
    withUser: vi.fn(),
    dispose: vi.fn(),
  })),
}));

const mockGetSubscription = vi.fn();

vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: {
    getSubscription: (...args: unknown[]) => mockGetSubscription(...args),
  },
}));

vi.mock('@/lib/errors', async () => {
  const actual = await vi.importActual<ScanModule2>('@/lib/errors');
  return {
    createError: actual.createError,
    AppError: actual.AppError,
    isAppError: actual.isAppError,
  };
});

vi.mock('@/lib/error-handler', async () => {
  const actual = await vi.importActual<ScanModule3>('@/lib/error-handler');
  return { withErrorHandler: actual.withErrorHandler, handleError: actual.handleError };
});

const mockCheckAvailable = vi.fn();
const mockGetBalance = vi.fn();
const mockDeductCredits = vi.fn();
const mockSettleCreditsDurably = vi.fn();
const mockGenerateIdempotencyKey = vi.fn();

vi.mock('@/lib/services/credit-service', async () => ({
  ...(await vi.importActual<CreditServiceModule>('@/lib/services/credit-service')),

  MICROUSD_PER_LEDGER_CENT: 10_000,
  microusdFromLedgerCents: (cents: number) => Math.round(cents) * 10_000,
  ledgerCentsFromMicrousd: (microusd: number) => Math.floor((microusd + 5_000) / 10_000),

  CreditService: {
    checkAvailable: (...args: unknown[]) => mockCheckAvailable(...args),
    checkAvailableMicrousd: (...args: unknown[]) => mockCheckAvailable(...args),
    getBalance: (...args: unknown[]) => mockGetBalance(...args),
    deductCredits: (...args: unknown[]) => mockDeductCredits(...args),
    settleCreditsDurably: (...args: unknown[]) => mockSettleCreditsDurably(...args),
    generateIdempotencyKey: (...args: unknown[]) => mockGenerateIdempotencyKey(...args),
  },
}));

const managedUsageMocks = vi.hoisted(() => ({
  reserve: vi.fn(),
  providerStarted: vi.fn(async () => undefined),
  finalize: vi.fn(async () => ({
    requestStatus: 'completed',
    operationResult: 'finalized',
    settlementStatus: 'succeeded',
    actualCostMicrousd: 50000,
  })),
  delivered: vi.fn(async () => undefined),
}));
type PrepaidCreditServiceModule = typeof import('@/lib/services/prepaid-credit-service');
const creditMocks = vi.hoisted(() => ({ access: vi.fn(), openPeriod: vi.fn() }));
vi.mock('@/lib/services/prepaid-credit-service', async (importOriginal) => ({
  ...(await importOriginal<PrepaidCreditServiceModule>()),
  readCreditAccess: creditMocks.access,
  openPrepaidCreditPeriod: creditMocks.openPeriod,
}));
const rlsMocks = vi.hoisted(() => ({ getUserScopedDb: vi.fn() }));
const mediaAssetReadinessMocks = vi.hoisted(() => ({
  insertAtomically: vi.fn(),
}));

vi.mock('@/lib/server/rls-db', async () => ({
  ...(await vi.importActual<RlsDbModule>('@/lib/server/rls-db')),

  getUserScopedDb: (...args: unknown[]) => rlsMocks.getUserScopedDb(...args),
}));
const OVERSIZED_IMAGE_REF = vi.hoisted(() =>
  Buffer.from('oversized-image-ref-fixture').toString('base64'),
);
type ImageGenerationProviderModule =
  typeof import('@/app/api/media/image/lib/image-generation-provider');
vi.mock('@/app/api/media/image/lib/image-generation-provider', async (importOriginal) => {
  const actual = await importOriginal<ImageGenerationProviderModule>();
  const { CLASSIFIER_MAX_IMAGE_BYTES: limit } =
    await import('@/lib/moderation/image-request-classifier');
  return {
    ...actual,
    resolveImageRefBytes: async (...args: Parameters<typeof actual.resolveImageRefBytes>) => {
      const [ref] = args;
      return 'b64_json' in ref && ref.b64_json === OVERSIZED_IMAGE_REF
        ? new Uint8Array(limit + 1)
        : actual.resolveImageRefBytes(...args);
    },
  };
});

vi.mock('@/lib/server/media-assets', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  insertMediaAssetsAtomically: mediaAssetReadinessMocks.insertAtomically,
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule5>()),
  reserveManagedUsageRequest: managedUsageMocks.reserve,
  markManagedUsageProviderStarted: managedUsageMocks.providerStarted,
  finalizeManagedUsageRequest: managedUsageMocks.finalize,
  markManagedUsageClientDelivered: managedUsageMocks.delivered,
}));

const cogsMocks = vi.hoisted(() => ({ recordSettledProviderCost: vi.fn(async () => undefined) }));
vi.mock('@/lib/services/cogs-ledger-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule6>()),
  recordSettledProviderCost: cogsMocks.recordSettledProviderCost,
}));

const afterCallbacks = vi.hoisted(() => [] as Array<() => unknown>);
vi.mock('next/server', async () => {
  const actual = await vi.importActual<ScanModule7>('next/server');
  return {
    ...actual,
    after: (callback: () => unknown) => {
      afterCallbacks.push(callback);
    },
  };
});

const imageJobMocks = vi.hoisted(() => ({
  count: vi.fn(),
  create: vi.fn(),
  claim: vi.fn(),
  complete: vi.fn(),
  fail: vi.fn(),
  defer: vi.fn(),
}));
vi.mock('@/lib/server/image-generation-jobs', async (importOriginal) => ({
  ...(await importOriginal<ScanModule8>()),
  countRequestedImagesSince: (...args: unknown[]) => imageJobMocks.count(...args),
  createImageGenerationJob: (...args: unknown[]) => imageJobMocks.create(...args),
  claimImageGenerationJobAttempt: (...args: unknown[]) => imageJobMocks.claim(...args),
  completeImageGenerationJob: (...args: unknown[]) => imageJobMocks.complete(...args),
  failImageGenerationJob: (...args: unknown[]) => imageJobMocks.fail(...args),
  deferImageGenerationJobFailure: (...args: unknown[]) => imageJobMocks.defer(...args),
}));

const jobQueueMocks = vi.hoisted(() => ({ enqueue: vi.fn() }));
vi.mock('@/lib/jobs/job-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule9>()),
  enqueueJob: (...args: unknown[]) => jobQueueMocks.enqueue(...args),
}));

// Provider bytes now leave through the egress guard rather than global fetch.
// The stub keeps one queue of provider responses so a URL-only candidate is
// still resolved, screened and refused here.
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

import { POST, OPTIONS } from '@/app/api/media/image/generate/route';
import { generateManagedImage } from '@/app/api/media/image/lib/managed-image-generation';
import { bindAuthenticatedSurface } from '@/app/api/llm/v1/chat/completions/lib/request-surface';
import {
  estimateImageCostMicrousd,
  imageProviderCostMicrousd,
} from '@/app/api/media/image/lib/image-generation-provider';
import { chargeMicrousdForProviderCost } from '@agiworkforce/types';
import { ledgerCentsFromMicrousd } from '@/lib/services/credit-service';
import { ManagedUsageRequestError } from '@/lib/services/managed-usage-request-service';
import { PLATFORM_POLICY_REFUSAL } from '@/lib/moderation';

type UserRoutingPreferencesModule = typeof import('@/lib/services/user-routing-preferences');
type ImageRequestClassifierModule = typeof import('@/lib/moderation/image-request-classifier');
type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');
type CsrfModule = typeof import('@/lib/csrf');
type CorsModule = typeof import('@/lib/cors');
type ApiAuthModule = typeof import('@/lib/api-auth');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type CreditServiceModule = typeof import('@/lib/services/credit-service');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type GuardedFetchModule = typeof import('@/lib/url-fetch/guarded-fetch');

type SideCallTrainingPolicyModule = typeof import('@/lib/server/side-call-training-policy');
type ModelRegistryModule = typeof import('@agiworkforce/model-registry');

beforeEach(() => {
  imageRequestScreen.screen.mockReset().mockResolvedValue({ allowed: true, classifierModel: 'c' });
  savedImageModel.id = null;
});

const BASE_URL = 'http://localhost/api/media/image/generate';

function makeRequest(body: unknown, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(BASE_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

function makeAuthedRequest(body: unknown, extraHeaders: Record<string, string> = {}): NextRequest {
  return makeRequest(body, {
    Authorization: 'Bearer valid-test-token',
    'Idempotency-Key': 'agi.media.web.image.operation-123',
    ...extraHeaders,
  });
}

const PREMIUM_SUBSCRIPTION = {
  id: 'sub_test_123',
  user_id: 'user-test-id',
  status: 'active',
  plan_tier: 'premium',
  current_period_start: new Date('2026-01-01'),
  current_period_end: new Date('2026-02-01'),
  stripe_subscription_id: 'stripe_sub_test',
};

const TEST_USER = { userId: 'user-test-id', email: 'test@example.com' };

const DURABLE_IMAGE_JOB = {
  id: '77777777-7777-4777-8777-777777777777',
  userId: TEST_USER.userId,
  organizationId: null,
  conversationId: null,
  idempotencyKey: 'agi.media.web.image.operation-123',
  requestHash: 'a'.repeat(64),
  billingLeaseToken: 'lease-image',
  provider: 'openai' as const,
  model: imageRouteFixtures.openAiModelId,
  operation: 'generate' as const,
  prompt: 'a cat sitting on a throne',
  plan: {
    aspectRatio: '1:1' as const,
    quality: 'standard',
    legacySize: '1024x1024',
    transparentBackground: false,
  },
  sourceImageSha256: null,
  maskImageSha256: null,
  imageCount: 1,
  sourceSurface: 'web' as const,
  estimatedCostMicrousd: 8000,
  actualCostMicrousd: null,
  status: 'queued' as const,
  attempts: 0,
  maxAttempts: 3,
  attemptStartedAt: null,
  retryable: false,
  publicError: null,
  cancelRequestedAt: null,
  billingOutcome: null,
  billingSettlementStatus: null,
  nextAttemptAt: '2026-09-17T00:00:00.000Z',
  claimToken: null,
  claimExpiresAt: null,
  createdAt: '2026-09-17T00:00:00.000Z',
  updatedAt: '2026-09-17T00:00:00.000Z',
  terminalAt: null,
};

// A retryable failure on an earlier attempt defers the job and keeps its
// reservation for the retry; only the last attempt settles the refund.
let jobMaxAttempts = DURABLE_IMAGE_JOB.maxAttempts;

describe('POST /api/media/image/generate', () => {
  beforeEach(() => {
    jobMaxAttempts = DURABLE_IMAGE_JOB.maxAttempts;
    vi.clearAllMocks();
    // A provider URL is now downloaded so the output screen can read it; a test
    // that queues no second response gets a valid image.
    mockFetch.mockImplementation(async () => ({
      ok: true,
      headers: { get: () => 'image/jpeg' },
      arrayBuffer: async () => Uint8Array.from(Buffer.from(VALID_JPEG_BASE64, 'base64')).buffer,
    }));
    afterCallbacks.length = 0;
    jobQueueMocks.enqueue.mockResolvedValue({ id: 'bg-1', status: 'queued', created: true });
    let currentJob: typeof DURABLE_IMAGE_JOB = DURABLE_IMAGE_JOB;
    imageJobMocks.create.mockImplementation(
      async ({ db: _db, ...input }: { db: unknown } & Partial<typeof DURABLE_IMAGE_JOB>) => {
        currentJob = { ...DURABLE_IMAGE_JOB, ...input, maxAttempts: jobMaxAttempts };
        return currentJob;
      },
    );
    imageJobMocks.defer.mockImplementation(async (input: { publicError: string }) => ({
      ...currentJob,
      status: 'failed' as const,
      attempts: 1,
      retryable: true,
      publicError: input.publicError,
    }));
    imageJobMocks.claim.mockImplementation(async () => ({
      ...currentJob,
      status: 'processing' as const,
      attempts: 1,
    }));
    imageJobMocks.complete.mockImplementation(async () => ({
      ...currentJob,
      status: 'completed' as const,
      attempts: 1,
      actualCostMicrousd: 8000,
      terminalAt: '2026-09-17T00:01:00.000Z',
    }));
    imageJobMocks.fail.mockImplementation(async (input: { publicError: string }) => ({
      ...currentJob,
      status: 'failed' as const,
      attempts: 1,
      retryable: false,
      publicError: input.publicError,
      terminalAt: '2026-09-17T00:01:00.000Z',
    }));

    mockGetClerkAuthUser.mockResolvedValue(TEST_USER);
    mockGetSubscription.mockResolvedValue(PREMIUM_SUBSCRIPTION);

    mockCheckAvailable.mockResolvedValue(true);
    mockGetBalance.mockResolvedValue({ credits_remaining_cents: 10000 });
    mockDeductCredits.mockResolvedValue({ success: true });
    mockSettleCreditsDurably.mockResolvedValue({
      status: 'succeeded',
      success: true,
      attempt_count: 1,
    });
    mockGenerateIdempotencyKey.mockReturnValue('test-idempotency-key');
    rlsMocks.getUserScopedDb.mockResolvedValue({
      db: {},
      userId: TEST_USER.userId,
      organizationId: null,
    });
    imageJobMocks.count.mockResolvedValue(0);
    mediaAssetReadinessMocks.insertAtomically.mockResolvedValue([]);
    mediaPersistenceMocks.storageConfigured.mockReturnValue(false);
    mediaPersistenceMocks.storeMedia.mockResolvedValue({
      url: 'https://media.example.com/generated.png',
      pathname: 'media/image/user-test-id/generated.png',
      byteSize: 1,
      contentType: 'image/jpeg',
    });
    managedUsageMocks.reserve.mockImplementation(async (input) => ({
      db: input.db,
      userId: input.userId,
      idempotencyKey: input.idempotencyKey,
      requestHash: input.requestHash,
      leaseToken: 'lease-image',
      estimatedCostMicrousd: input.estimatedCostMicrousd,
      estimatedCostCents: input.estimatedCostCents,
    }));

    process.env['OPENAI_API_KEY'] = 'sk-test-openai-key';
    delete process.env['GOOGLE_API_KEY'];
    trainingMocks.optedOut = false;
    trainingMocks.mayTrain.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('OPTIONS', () => {
    it('should return 204 for preflight when no CORS handler intercepts', async () => {
      const { handleCorsPreflightRequest } = await import('@/lib/cors');
      vi.mocked(handleCorsPreflightRequest).mockReturnValueOnce(null);

      const request = new NextRequest(BASE_URL, { method: 'OPTIONS' });
      const response = await OPTIONS(request);

      expect(response.status).toBe(204);
    });
  });

  describe('Authentication', () => {
    it('should return 401 when authorization header is missing', async () => {
      const { createError } = await import('@/lib/errors');
      mockGetClerkAuthUser.mockRejectedValueOnce(createError.unauthorized());

      const request = makeRequest({ prompt: 'a cat' });

      const response = await POST(request);

      expect(response.status).toBe(401);
    });

    it('should return 401 when authorization header is malformed (no Bearer prefix)', async () => {
      const { createError } = await import('@/lib/errors');
      mockGetClerkAuthUser.mockRejectedValueOnce(createError.unauthorized());

      const request = makeRequest({ prompt: 'a cat' }, { Authorization: 'Token abc123' });

      const response = await POST(request);

      expect(response.status).toBe(401);
    });

    it('should return 401 when Clerk token is invalid', async () => {
      const { createError } = await import('@/lib/errors');
      mockGetClerkAuthUser.mockRejectedValueOnce(createError.unauthorized('Invalid token'));

      const response = await POST(makeAuthedRequest({ prompt: 'a cat' }));

      expect(response.status).toBe(401);
    });

    it('should return 401 when Clerk returns no userId', async () => {
      const { createError } = await import('@/lib/errors');
      mockGetClerkAuthUser.mockRejectedValueOnce(createError.unauthorized());

      const response = await POST(makeAuthedRequest({ prompt: 'a cat' }));

      expect(response.status).toBe(401);
    });
  });

  describe('Adult eligibility', () => {
    const LEGACY_MINIMUM_AGE = 13;
    const REVIEW_URL = 'http://localhost/login/complete?redirectTo=%2Fchat';

    function expectNoJobStarted() {
      expect(imageJobMocks.create).not.toHaveBeenCalled();
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(managedUsageMocks.providerStarted).not.toHaveBeenCalled();
      expect(mockCheckAvailable).not.toHaveBeenCalled();
      expect(mockDeductCredits).not.toHaveBeenCalled();
      expect(jobQueueMocks.enqueue).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
      expect(afterCallbacks).toHaveLength(0);
    }

    it.each([
      ['has never been asked its age', null, null],
      ['was admitted under the earlier 13 and over rule', 'eligible', LEGACY_MINIMUM_AGE],
    ])(
      'an older signed-in client that %s cannot start an image-generation job',
      async (_label, outcome, minimumAge) => {
        ageDecision.row = {
          adult_eligibility_outcome: outcome,
          adult_eligibility_minimum_age: minimumAge,
        };

        const response = await POST(makeAuthedRequest({ prompt: 'a cat sitting on a throne' }));

        expect(response.status).toBe(403);
        const body = await response.json();
        expect(body.error.code).toBe('age_confirmation_required');
        expect(body.review_url).toBe(REVIEW_URL);
        expect(body.minimum_age).toBe(18);
        expect(ageDecision.asked).toEqual([TEST_USER.userId]);
        expectNoJobStarted();
      },
    );

    it('refuses an account that declared an age under the minimum and starts nothing', async () => {
      ageDecision.row = {
        adult_eligibility_outcome: 'ineligible',
        adult_eligibility_minimum_age: 18,
      };

      const response = await POST(makeAuthedRequest({ prompt: 'a cat sitting on a throne' }));

      expect(response.status).toBe(403);
      expect((await response.json()).error.code).toBe('age_ineligible');
      expectNoJobStarted();
    });

    it('refuses with 503 when the decision cannot be read and starts nothing', async () => {
      ageDecision.unreadable = true;

      const response = await POST(makeAuthedRequest({ prompt: 'a cat sitting on a throne' }));

      expect(response.status).toBe(503);
      const body = await response.json();
      expect(body.error.code).toBe('age_eligibility_unavailable');
      expect(body.review_url).toBeUndefined();
      expectNoJobStarted();
    });
  });

  describe('CSRF protection', () => {
    it('should return 403 when CSRF token is missing or invalid', async () => {
      const { requireCsrfToken } = await import('@/lib/csrf');
      vi.mocked(requireCsrfToken).mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: 'Invalid or missing CSRF token',
            code: 'CSRF_VALIDATION_FAILED',
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } },
        ),
      );

      const response = await POST(makeAuthedRequest({ prompt: 'a cat' }));

      expect(response.status).toBe(403);
    });
  });

  describe('Rate limiting', () => {
    it('should return 429 when rate limited', async () => {
      const { withRateLimit } = await import('@/lib/rate-limit');
      const { NextResponse } = await import('next/server');

      vi.mocked(withRateLimit).mockResolvedValueOnce(
        NextResponse.json(
          { error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Rate limit exceeded' } },
          { status: 429 },
        ),
      );

      const response = await POST(makeAuthedRequest({ prompt: 'a cat' }));
      const data = await response.json();

      expect(response.status).toBe(429);
      expect(data.error.code).toBe('RATE_LIMIT_EXCEEDED');
    });

    it('should pass rate limit key "image-generation" to withRateLimit', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ url: 'https://example.com/image.png' }] }),
      });

      const { withRateLimit } = await import('@/lib/rate-limit');
      await POST(makeAuthedRequest({ prompt: 'a cat' }));

      expect(withRateLimit).toHaveBeenCalledWith(expect.any(NextRequest), 'image-generation');
    });
  });

  describe('Durable media catalog admission', () => {
    it('rejects unowned conversation provenance before reservation or provider work', async () => {
      const conversationId = '0190a000-0000-7000-8000-000000000091';
      const scopedQuery = vi.fn().mockResolvedValue([]);
      rlsMocks.getUserScopedDb.mockResolvedValueOnce({
        db: { query: scopedQuery },
        userId: TEST_USER.userId,
        organizationId: null,
      });

      const response = await POST(
        makeAuthedRequest({ prompt: 'an owner-scoped image', conversation_id: conversationId }),
      );
      const data = await response.json();

      expect(response.status).toBe(404);
      expect(data.error).toMatchObject({ code: 'conversation_not_found' });
      expect(scopedQuery).toHaveBeenCalledWith(
        expect.stringContaining('from public.web_conversations'),
        [conversationId, TEST_USER.userId],
      );
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(managedUsageMocks.providerStarted).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  describe('Subscription checks', () => {
    it('decides a user with no subscription row on the Free plan they hold', async () => {
      mockGetSubscription.mockResolvedValue(null);

      const response = await POST(makeAuthedRequest({ prompt: 'a cat' }));
      const data = await response.json();

      expect(response.status).toBe(403);
      expect(data.error).toMatchObject({ code: 'plan_upgrade_required', current_plan: 'free' });
    });

    it.each([
      ['web', true],
      ['mobile', false],
    ] as const)(
      'lets credits pay on %s only by what the credential proved: %s',
      async (surface, pays) => {
        mockGetSubscription.mockResolvedValue(null);
        creditMocks.access.mockResolvedValue({ open: true, availableMicrousd: 4_000_000 });
        const request = makeAuthedRequest({ prompt: 'a cat' });
        bindAuthenticatedSurface(request, surface);

        await POST(request);

        // The request's own key names the web in both cases.
        expect(creditMocks.access.mock.calls.length > 0).toBe(pays);
        expect(managedUsageMocks.reserve.mock.calls.length > 0).toBe(pays);
        if (pays) {
          expect(managedUsageMocks.reserve.mock.calls[0]?.[0]).toMatchObject({
            funding: 'extra_usage',
          });
        }
      },
    );

    it('should return 403 when subscription status is past_due', async () => {
      mockGetSubscription.mockResolvedValue({ ...PREMIUM_SUBSCRIPTION, status: 'past_due' });

      const response = await POST(makeAuthedRequest({ prompt: 'a cat' }));
      const data = await response.json();

      expect(response.status).toBe(403);
      expect(data.error.code).toBe('subscription_inactive');
    });

    it('should return 403 when subscription status is canceled', async () => {
      mockGetSubscription.mockResolvedValue({ ...PREMIUM_SUBSCRIPTION, status: 'canceled' });

      const response = await POST(makeAuthedRequest({ prompt: 'a cat' }));
      const data = await response.json();

      expect(response.status).toBe(403);
      expect(data.error.code).toBe('subscription_inactive');
    });

    it('should return 403 when plan tier is free (below pro)', async () => {
      mockGetSubscription.mockResolvedValue({ ...PREMIUM_SUBSCRIPTION, plan_tier: 'free' });

      const response = await POST(makeAuthedRequest({ prompt: 'a cat' }));
      const data = await response.json();

      expect(response.status).toBe(403);
      expect(data.error.code).toBe('plan_upgrade_required');
      expect(data.error.required_plans).toContain('premium');
    });

    it('should allow basic tier subscription (owner decision 2026-12-01)', async () => {
      mockGetSubscription.mockResolvedValue({ ...PREMIUM_SUBSCRIPTION, plan_tier: 'premium' });
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ url: 'https://example.com/image.png' }] }),
      });

      const response = await POST(makeAuthedRequest({ prompt: 'a cat' }));

      expect(response.status).toBe(200);
    });

    it('refuses once the plan image count is used, says when it resets, and reserves nothing', async () => {
      mockGetSubscription.mockResolvedValue({ ...PREMIUM_SUBSCRIPTION, plan_tier: 'premium' });
      imageJobMocks.count.mockResolvedValue(40);

      const response = await POST(makeAuthedRequest({ prompt: 'a cat' }));
      const data = await response.json();

      expect(response.status).toBe(429);
      expect(data.error.code).toBe('image_limit_reached');
      expect(data.error.message).toMatch(
        /^Premium plans include 40 images a day, and today’s are used\. More are available on \w+day, \d+ \w+ at 00:00 UTC\.$/,
      );
      expect(Date.parse(data.error.resets_at)).toBeGreaterThan(Date.now());
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(imageJobMocks.create).not.toHaveBeenCalled();
    });

    it('refuses rather than generates uncounted when the image count cannot be read', async () => {
      imageJobMocks.count.mockRejectedValue(new Error('db down'));

      const response = await POST(makeAuthedRequest({ prompt: 'a cat' }));
      const data = await response.json();

      expect(response.status).toBe(503);
      expect(data.error.code).toBe('image_count_unavailable');
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
    });

    it('should allow trialing subscription status', async () => {
      mockGetSubscription.mockResolvedValue({ ...PREMIUM_SUBSCRIPTION, status: 'trialing' });
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ url: 'https://example.com/image.png' }] }),
      });

      const response = await POST(makeAuthedRequest({ prompt: 'a cat' }));

      expect(response.status).toBe(200);
    });

    it('should allow max tier subscription', async () => {
      mockGetSubscription.mockResolvedValue({ ...PREMIUM_SUBSCRIPTION, plan_tier: 'max' });
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ url: 'https://example.com/image.png' }] }),
      });

      const response = await POST(makeAuthedRequest({ prompt: 'a cat' }));

      expect(response.status).toBe(200);
    });

    it('should allow ultra tier subscription', async () => {
      mockGetSubscription.mockResolvedValue({ ...PREMIUM_SUBSCRIPTION, plan_tier: 'ultra' });
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ url: 'https://example.com/image.png' }] }),
      });

      const response = await POST(makeAuthedRequest({ prompt: 'a cat' }));

      expect(response.status).toBe(200);
    });
  });

  describe('Request validation', () => {
    it('should return 400 for invalid JSON body', async () => {
      const request = new NextRequest(BASE_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-test-token',
        },
        body: 'not json {{',
      });

      const response = await POST(request);
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error.message).toContain('JSON');
    });

    it('should return 400 when prompt is missing', async () => {
      const response = await POST(makeAuthedRequest({ size: '1024x1024' }));
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error.type).toBe('invalid_request_error');
    });

    it('should return 400 when prompt is empty string', async () => {
      const response = await POST(makeAuthedRequest({ prompt: '' }));
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error.type).toBe('invalid_request_error');
    });

    it('should return 400 when prompt exceeds 4000 characters', async () => {
      const response = await POST(makeAuthedRequest({ prompt: 'x'.repeat(4001) }));
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error.type).toBe('invalid_request_error');
    });

    it('refuses an unsupported aspect ratio with a readable reason, not a serialized issue list', async () => {
      const response = await POST(makeAuthedRequest({ prompt: 'a cat', aspect_ratio: '7:3' }));
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error.type).toBe('invalid_request_error');
      expect(data.error.message).toContain('aspect_ratio');
      expect(data.error.message).not.toContain('"code"');
      expect(data.error.message.trimStart().startsWith('[')).toBe(false);
    });

    it('should return 400 when n is greater than 4', async () => {
      const response = await POST(makeAuthedRequest({ prompt: 'a cat', n: 5 }));
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error.type).toBe('invalid_request_error');
    });

    it('should return 400 when provider is unavailable', async () => {
      const response = await POST(makeAuthedRequest({ prompt: 'a cat', provider: 'google' }));
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error.code).toBe('provider_unavailable');
    });

    it('accepts free-form style direction used by cross-surface clients', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ url: 'https://example.com/styled.png' }] }),
      });

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a product photo',
          provider: 'openai',
          style: 'photorealistic',
        }),
      );

      expect(response.status).toBe(200);
    });

    it('rejects unknown client fields instead of silently stripping contract drift', async () => {
      const response = await POST(
        makeAuthedRequest({ prompt: 'a cat', provider: 'openai', plan: 'enterprise' }),
      );

      expect(response.status).toBe(400);
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it.each([imageRouteFixtures.unavailableModelId, imageRouteFixtures.deprecatedModelId])(
      'rejects non-live catalog image model %s before billing or provider work',
      async (model) => {
        process.env['GOOGLE_API_KEY'] = 'test-google-key';

        const response = await POST(makeAuthedRequest({ prompt: 'a cat', model }));
        const data = await response.json();

        expect(response.status).toBe(400);
        expect(data.error.code).toBe('model_unavailable');
        expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
        expect(mockFetch).not.toHaveBeenCalled();
      },
    );
  });

  describe('Managed usage lifecycle', () => {
    it('requires a stable idempotency identity before provider work', async () => {
      const response = await POST(
        makeRequest(
          { prompt: 'a cat', provider: 'openai' },
          { Authorization: 'Bearer valid-test-token' },
        ),
      );

      expect(response.status).toBe(400);
      expect(mockFetch).not.toHaveBeenCalled();
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
    });

    it('rejects a video operation identity before reserving or calling the image provider', async () => {
      const response = await POST(
        makeAuthedRequest(
          { prompt: 'a cat', provider: 'openai' },
          { 'Idempotency-Key': 'agi.media.web.video.operation-123' },
        ),
      );
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error).toMatchObject({
        type: 'invalid_request_error',
        code: 'invalid_media_idempotency_key',
      });
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(managedUsageMocks.providerStarted).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('uses the canonical reservation lifecycle and settles returned images at provider cost', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ url: 'https://example.com/image.png' }] }),
      });

      const response = await POST(makeAuthedRequest({ prompt: 'a cat', provider: 'openai', n: 1 }));

      expect(response.status).toBe(200);
      expect(managedUsageMocks.reserve).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: TEST_USER.userId,
          idempotencyKey: 'agi.media.web.image.operation-123',
          provider: 'openai',
          estimatedCostMicrousd: estimateImageCostMicrousd(
            'openai',
            1,
            'standard',
            imageRouteFixtures.openAiModelId,
          ),
          planTier: 'premium',
          isFlagship: false,
        }),
      );
      expect(managedUsageMocks.providerStarted).toHaveBeenCalledTimes(1);
      expect(managedUsageMocks.finalize).toHaveBeenCalledWith(
        expect.objectContaining({
          outcome: 'completed',
          actualCostMicrousd: chargeMicrousdForProviderCost(
            imageProviderCostMicrousd('openai', 1, 'standard', imageRouteFixtures.openAiModelId),
          ),
          providerCostMicrousd: imageProviderCostMicrousd(
            'openai',
            1,
            'standard',
            imageRouteFixtures.openAiModelId,
          ),
          usage: expect.objectContaining({
            operation: 'image',
            outputCount: 1,
            costBasis: 'published',
          }),
        }),
      );
      expect(managedUsageMocks.delivered).toHaveBeenCalledTimes(1);
      expect(mockCheckAvailable).not.toHaveBeenCalled();
      expect(mockDeductCredits).not.toHaveBeenCalled();
      expect(mockSettleCreditsDurably).not.toHaveBeenCalled();
      expect(managedUsageMocks.reserve.mock.invocationCallOrder[0]).toBeLessThan(
        managedUsageMocks.providerStarted.mock.invocationCallOrder[0]!,
      );
      expect(managedUsageMocks.providerStarted.mock.invocationCallOrder[0]).toBeLessThan(
        mockFetch.mock.invocationCallOrder[0]!,
      );
    });

    it('returns a safe quota error when the atomic reservation is declined', async () => {
      managedUsageMocks.reserve.mockRejectedValueOnce(
        new ManagedUsageRequestError(
          'Usage budget exhausted for this billing period.',
          402,
          'insufficient_credits',
        ),
      );

      const response = await POST(makeAuthedRequest({ prompt: 'a cat', provider: 'openai' }));
      const data = await response.json();

      expect(response.status).toBe(402);
      expect(data.error).toMatchObject({
        type: 'insufficient_quota',
        code: 'insufficient_credits',
      });
      expect(mockFetch).not.toHaveBeenCalled();
      expect(data.error).not.toHaveProperty('remaining_cents');
    });

    it('settles failed provider work at zero actual cost', async () => {
      jobMaxAttempts = 1;
      mockFetch.mockRejectedValueOnce(new Error('Provider connection refused'));

      const response = await POST(makeAuthedRequest({ prompt: 'a storm', provider: 'openai' }));

      expect(response.status).toBe(422);
      expect(managedUsageMocks.finalize).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: 'failed', actualCostMicrousd: 0 }),
      );
      expect(managedUsageMocks.delivered).not.toHaveBeenCalled();
    });

    it('never echoes upstream provider error text into the chat', async () => {
      const upstreamText = 'invalid_api_key: sk-live-abcdef project proj_9f8e7d has been suspended';
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        headers: new Headers(),
        json: async () => ({ error: { message: upstreamText } }),
      });

      const response = await POST(makeAuthedRequest({ prompt: 'a storm', provider: 'openai' }));
      const data = await response.json();

      expect(response.status).toBe(422);
      expect(data.success).toBe(false);
      expect(String(data.error)).not.toContain('sk-live');
      expect(String(data.error)).not.toContain('proj_9f8e7d');
      expect(String(data.error)).not.toContain(upstreamText);
      expect(String(data.error)).toMatch(/image/i);
    });

    it('treats a provider response with zero usable images as failed work', async () => {
      jobMaxAttempts = 1;
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [] }),
      });

      const response = await POST(
        makeAuthedRequest({ prompt: 'an empty provider response', provider: 'openai' }),
      );
      const data = await response.json();

      expect(response.status).toBe(422);
      expect(data).toMatchObject({ success: false, images: [] });
      expect(managedUsageMocks.finalize).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: 'failed', actualCostMicrousd: 0 }),
      );
      expect(managedUsageMocks.delivered).not.toHaveBeenCalled();
    });
  });

  describe('Provider configuration', () => {
    it('should return 500 when no provider API keys are set', async () => {
      delete process.env['OPENAI_API_KEY'];
      delete process.env['GOOGLE_API_KEY'];

      const response = await POST(makeAuthedRequest({ prompt: 'a cat' }));
      const data = await response.json();

      expect(response.status).toBe(500);
      expect(data.error.code).toBe('no_providers');
    });
  });

  describe('Success, OpenAI provider', () => {
    it('persists with the admitted organization after an async workspace switch', async () => {
      const admittedOrganizationId = '11111111-1111-4111-8111-111111111111';
      const laterOrganizationId = '22222222-2222-4222-8222-222222222222';
      const assetId = '33333333-3333-4333-8333-333333333333';
      rlsMocks.getUserScopedDb.mockResolvedValueOnce({
        db: {},
        userId: TEST_USER.userId,
        organizationId: admittedOrganizationId,
      });
      mediaPersistenceMocks.storageConfigured.mockReturnValue(true);
      mediaPersistenceMocks.storeMedia.mockResolvedValue({
        url: 'https://media.example.com/generated.jpg',
        pathname: 'media/image/user-test-id/generated.jpg',
        byteSize: Buffer.from(VALID_JPEG_BASE64, 'base64').byteLength,
        contentType: 'image/jpeg',
      });
      mediaAssetReadinessMocks.insertAtomically.mockResolvedValue([assetId]);
      mockFetch.mockImplementationOnce(async () => {
        rlsMocks.getUserScopedDb.mockResolvedValue({
          db: {},
          userId: TEST_USER.userId,
          organizationId: laterOrganizationId,
        });
        return {
          ok: true,
          json: async () => ({ data: [{ b64_json: VALID_JPEG_BASE64 }] }),
        };
      });

      const response = await POST(
        makeAuthedRequest({ prompt: 'an admitted workspace image', provider: 'openai' }),
      );

      expect(response.status).toBe(200);
      expect(rlsMocks.getUserScopedDb).toHaveBeenCalledOnce();
      expect(mediaAssetReadinessMocks.insertAtomically).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            userId: TEST_USER.userId,
            organizationId: admittedOrganizationId,
          }),
        ],
        expect.anything(),
      );
      expect(await response.json()).toMatchObject({
        images: [{ url: `/api/files/${assetId}` }],
      });
    });

    it('should return 200 with generated image url', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: [{ url: 'https://example.com/generated-image.png' }],
        }),
      });

      const response = await POST(
        makeAuthedRequest({ prompt: 'a cat sitting on a throne', provider: 'openai' }),
      );
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.provider).toBe('openai');
      expect(data.images).toHaveLength(1);
      expect(data.images[0].url).toBe('https://example.com/generated-image.png');
      expect(data.model).toBe(`${imageRouteFixtures.openAiApiModelId}-medium`);
      expect(data.catalog_model).toBe(imageRouteFixtures.openAiModelId);
      expect(data).not.toHaveProperty('cost_estimate');
      expect(typeof data.latency_ms).toBe('number');
    });

    it('creates a durable job and hands back its handle once the store exists', async () => {
      imageJobMocks.create.mockResolvedValue(DURABLE_IMAGE_JOB);
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ url: 'https://example.com/generated-image.png' }] }),
      });

      const response = await POST(
        makeAuthedRequest({ prompt: 'a cat sitting on a throne', provider: 'openai' }),
      );
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.job_id).toBe(DURABLE_IMAGE_JOB.id);
      expect(imageJobMocks.create).toHaveBeenCalledTimes(1);
      expect(imageJobMocks.create.mock.calls[0]![0]).toMatchObject({
        idempotencyKey: 'agi.media.web.image.operation-123',
        operation: 'generate',
        imageCount: 1,
      });
    });

    it('returns the job handle before the provider call when the caller asks to poll', async () => {
      imageJobMocks.create.mockResolvedValue(DURABLE_IMAGE_JOB);

      const response = await POST(
        makeAuthedRequest({ prompt: 'a cat sitting on a throne', provider: 'openai', async: true }),
      );
      const data = await response.json();

      expect(response.status).toBe(202);
      expect(data.job_id).toBe(DURABLE_IMAGE_JOB.id);
      expect(data.status).toBe('queued');
      // Nothing was asked of the provider on this connection: the attempt is
      // scheduled to run after the response, which is what lets the user leave.
      expect(mockFetch).not.toHaveBeenCalled();
      expect(afterCallbacks).toHaveLength(1);
    });

    it('hands every durable job to the background queue, not only the ones polled for', async () => {
      imageJobMocks.create.mockResolvedValue(DURABLE_IMAGE_JOB);
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ url: 'https://example.com/generated-image.png' }] }),
      });

      await POST(makeAuthedRequest({ prompt: 'a cat on a throne', provider: 'openai' }));

      // A request killed mid-attempt leaves the work to this drive; without it
      // the job depends on the caller coming back to poll.
      const queued = jobQueueMocks.enqueue.mock.calls.map(
        (call) => (call[1] as Record<string, unknown>)['idempotencyKey'],
      );
      expect(queued).toContain(`image-job:${DURABLE_IMAGE_JOB.id}:0`);
    });

    it('gives the job only the attempts its caller can offer', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ url: 'https://example.com/generated-image.png' }] }),
      });

      await generateManagedImage({
        userId: TEST_USER.userId,
        startTime: Date.now(),
        headers: {},
        scope: () => rlsMocks.getUserScopedDb(),
        readBody: async () => ({ prompt: 'a cat on a throne', provider: 'openai' }),
        idempotencyKey: 'agi.media.web.image.operation-123',
        surface: 'web',
        modelPolicyRefusal: async () => null,
        maxAttempts: 1,
      });

      expect(imageJobMocks.create).toHaveBeenCalledWith(
        expect.objectContaining({ maxAttempts: 1 }),
      );
    });

    it('should return 200 with hd quality model', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: [{ url: 'https://example.com/hd-image.png' }],
        }),
      });

      const response = await POST(
        makeAuthedRequest({ prompt: 'landscape', provider: 'openai', quality: 'hd' }),
      );
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.model).toBe(`${imageRouteFixtures.openAiApiModelId}-high`);
    });

    it('rejects explicit OpenAI 3:4 before reservation, provider-start, or fetch', async () => {
      const response = await POST(
        makeAuthedRequest({
          prompt: 'a portrait',
          provider: 'openai',
          model: imageRouteFixtures.openAiModelId,
          aspect_ratio: '3:4',
        }),
      );
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error).toMatchObject({
        code: 'unsupported_aspect_ratio',
        param: 'aspect_ratio',
      });
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(managedUsageMocks.providerStarted).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('keeps a legacy portrait size request accepted and maps it to OpenAI native dimensions', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ url: 'https://example.com/legacy-portrait.png' }] }),
      });

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a legacy mobile portrait',
          provider: 'openai',
          size: '1024x1792',
        }),
      );

      expect(response.status).toBe(200);
      const providerRequest = JSON.parse(String(mockFetch.mock.calls[0]?.[1]?.body));
      expect(providerRequest.size).toBe('1024x1536');
      expect(providerRequest).not.toHaveProperty('aspect_ratio');
    });
  });

  describe('Success, Google Imagen provider', () => {
    beforeEach(() => {
      process.env['GOOGLE_API_KEY'] = 'test-google-key';
      delete process.env['OPENAI_API_KEY'];
    });

    it('should return 200 with base64 image from Google Imagen', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          predictions: [{ bytesBase64Encoded: VALID_JPEG_BASE64 }],
        }),
      });

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a mountain landscape',
          provider: 'google',
          model: imageRouteFixtures.imagenModelId,
        }),
      );
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.provider).toBe('google');
      expect(data.catalog_model).toBe(imageRouteFixtures.imagenModelId);
      expect(
        extractEmbeddedProvenance(new Uint8Array(Buffer.from(data.images[0].b64_json, 'base64'))),
      ).toEqual(data.provenance[0]);
    });

    it.each(['1:1', '3:4', '4:3'] as const)(
      'sends Google the exact %s aspect ratio through the current Interactions API',
      async (aspectRatio) => {
        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            status: 'completed',
            steps: [
              {
                type: 'model_output',
                content: [
                  { type: 'text', text: 'Generated the requested image.' },
                  { type: 'image', mime_type: 'image/jpeg', data: VALID_JPEG_BASE64 },
                ],
              },
            ],
          }),
        });

        const response = await POST(
          makeAuthedRequest({
            prompt: 'an exact composition',
            provider: 'google',
            model: imageRouteFixtures.liveGeminiModelId,
            aspect_ratio: aspectRatio,
          }),
        );

        expect(response.status).toBe(200);
        const data = await response.json();
        expect(data.images).toHaveLength(1);
        expect(
          extractEmbeddedProvenance(new Uint8Array(Buffer.from(data.images[0].b64_json, 'base64'))),
        ).toEqual(data.provenance[0]);
        expect(String(mockFetch.mock.calls[0]?.[0])).toContain('/v1beta/interactions');
        const providerRequest = JSON.parse(String(mockFetch.mock.calls[0]?.[1]?.body));
        expect(providerRequest).toEqual({
          model: imageRouteFixtures.liveGeminiApiModelId,
          input: 'an exact composition',
          response_format: {
            type: 'image',
            mime_type: 'image/jpeg',
            aspect_ratio: aspectRatio,
            image_size: '1K',
          },
        });
      },
    );

    it('rejects multiple Gemini images before reservation or provider work', async () => {
      const response = await POST(
        makeAuthedRequest({
          prompt: 'four alternate compositions',
          provider: 'google',
          model: imageRouteFixtures.liveGeminiModelId,
          n: 4,
        }),
      );
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error).toMatchObject({
        code: 'unsupported_image_count',
        param: 'n',
        max_images: 1,
      });
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(managedUsageMocks.providerStarted).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('fails and refunds when Google returns bytes under a different MIME contract', async () => {
      jobMaxAttempts = 1;
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          output_image: { mime_type: 'image/png', data: 'mislabeled==' },
        }),
      });

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a correctly labeled output',
          provider: 'google',
          model: imageRouteFixtures.liveGeminiModelId,
        }),
      );

      expect(response.status).toBe(422);
      expect(managedUsageMocks.finalize).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: 'failed', actualCostMicrousd: 0 }),
      );
    });

    it('deduplicates the SDK convenience image from the canonical REST step', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          output_image: { mime_type: 'image/jpeg', data: VALID_JPEG_BASE64 },
          steps: [
            {
              type: 'model_output',
              content: [{ type: 'image', mime_type: 'image/jpeg', data: VALID_JPEG_BASE64 }],
            },
          ],
        }),
      });

      const response = await POST(
        makeAuthedRequest({
          prompt: 'one exact output',
          provider: 'google',
          model: imageRouteFixtures.liveGeminiModelId,
        }),
      );

      expect(response.status).toBe(200);
      expect((await response.json()).images).toHaveLength(1);
      expect(managedUsageMocks.finalize).toHaveBeenCalledWith(
        expect.objectContaining({
          outcome: 'completed',
          actualCostMicrousd: imageRouteFixtures.liveGeminiCostMicrousd,
        }),
      );
    });

    it.each(['%%not-base64%%', 'Z2VtaW5pYmFzZTY0PT0=', '/9j/4A=='])(
      'fails and refunds malformed or non-image Google bytes: %s',
      async (data) => {
        jobMaxAttempts = 1;
        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            output_image: { mime_type: 'image/jpeg', data },
          }),
        });

        const response = await POST(
          makeAuthedRequest({
            prompt: 'strictly validated output',
            provider: 'google',
            model: imageRouteFixtures.liveGeminiModelId,
          }),
        );

        expect(response.status).toBe(422);
        expect(managedUsageMocks.finalize).toHaveBeenCalledWith(
          expect.objectContaining({ outcome: 'failed', actualCostMicrousd: 0 }),
        );
      },
    );

    it('fails and refunds two distinct image blocks instead of double-charging one request', async () => {
      jobMaxAttempts = 1;
      const secondImageBytes = Buffer.from(VALID_JPEG_BASE64, 'base64');
      const lastEntropyByte = secondImageBytes.length - 3;
      secondImageBytes[lastEntropyByte] = (secondImageBytes[lastEntropyByte] ?? 0) ^ 1;
      const secondImage = secondImageBytes.toString('base64');
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          steps: [
            {
              type: 'model_output',
              content: [
                { type: 'image', mime_type: 'image/jpeg', data: VALID_JPEG_BASE64 },
                { type: 'image', mime_type: 'image/jpeg', data: secondImage },
              ],
            },
          ],
        }),
      });

      const response = await POST(
        makeAuthedRequest({
          prompt: 'one requested output',
          provider: 'google',
          model: imageRouteFixtures.liveGeminiModelId,
        }),
      );

      expect(response.status).toBe(422);
      expect(managedUsageMocks.finalize).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: 'failed', actualCostMicrousd: 0 }),
      );
    });

    it('accepts a provider API model id but prices and dispatches through its catalog model', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          predictions: [{ bytesBase64Encoded: VALID_JPEG_BASE64 }],
        }),
      });

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a fast concept sketch',
          provider: 'google',
          model: imageRouteFixtures.fastImagenApiModelId,
        }),
      );

      expect(response.status).toBe(200);
      expect(String(mockFetch.mock.calls[0]?.[0])).toContain(
        `/models/${imageRouteFixtures.fastImagenApiModelId}:predict`,
      );
      expect(managedUsageMocks.reserve).toHaveBeenCalledWith(
        expect.objectContaining({
          model: imageRouteFixtures.fastImagenModelId,
          estimatedCostMicrousd: 20000,
        }),
      );
    });
  });

  describe('removed image provider adapter', () => {
    beforeEach(() => {
      delete process.env['OPENAI_API_KEY'];
      delete process.env['GOOGLE_API_KEY'];
    });

    it('fails before reservation or provider egress', async () => {
      const response = await POST(
        makeAuthedRequest({ prompt: 'futuristic cityscape', provider: 'stability' }),
      );
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error).toMatchObject({
        type: 'invalid_request_error',
        code: 'provider_unavailable',
      });
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  describe('Provider errors', () => {
    it('holds the reservation for a retry when an earlier attempt meets a provider 5xx', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        json: async () => ({ error: { message: 'Provider internal error' } }),
      });

      const response = await POST(makeAuthedRequest({ prompt: 'a cat' }));
      const data = await response.json();

      expect(data.success).toBe(false);
      expect(data.retryable).toBe(true);
      expect(imageJobMocks.defer).toHaveBeenCalledOnce();
      expect(imageJobMocks.fail).not.toHaveBeenCalled();
      expect(managedUsageMocks.finalize).not.toHaveBeenCalled();
      // Only the drive that rescues a dead process: a failure already reported
      // to the person is never retried and charged behind their back.
      expect(
        jobQueueMocks.enqueue.mock.calls.map(
          (call) => (call[1] as Record<string, unknown>)['idempotencyKey'],
        ),
      ).toEqual([expect.stringMatching(/:0$/)]);
    });

    it('does not replay an ambiguous 5xx response even when provider selection is automatic', async () => {
      jobMaxAttempts = 1;
      mockFetch
        .mockResolvedValueOnce({
          ok: false,
          status: 500,
          statusText: 'Internal Server Error',
          json: async () => ({ error: { message: 'Provider internal error' } }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ data: [{ url: 'https://img.example.com/must-not-run.png' }] }),
        });

      const response = await POST(makeAuthedRequest({ prompt: 'a cat' }));
      const data = await response.json();

      expect(response.status).toBe(422);
      expect(data.success).toBe(false);
      expect(data.images).toHaveLength(0);
      expect(mockFetch).toHaveBeenCalledOnce();
      expect(managedUsageMocks.finalize).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: 'failed', actualCostMicrousd: 0 }),
      );
    });

    it('should return 422 with content policy friendly message when prompt is flagged', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 400,
        statusText: 'Bad Request',
        json: async () => ({
          error: { message: 'Your prompt violates content policy guidelines' },
        }),
      });

      const response = await POST(
        makeAuthedRequest({ prompt: 'violating prompt', provider: 'openai' }),
      );
      const data = await response.json();

      expect(response.status).toBe(422);
      expect(data.success).toBe(false);
      expect(data.error).toContain(
        'Your prompt was blocked by our safety filters. Try a different one.',
      );
    });

    it('never replays a direct provider 429 and preserves bounded Retry-After structurally', async () => {
      jobMaxAttempts = 1;
      process.env['GOOGLE_API_KEY'] = 'test-google-key';
      mockFetch
        .mockResolvedValueOnce({
          ok: false,
          status: 429,
          statusText: 'Too Many Requests',
          headers: new Headers({ 'Retry-After': '12' }),
          json: async () => ({ error: { message: 'model capacity is temporarily busy' } }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            output_image: { mime_type: 'image/jpeg', data: VALID_JPEG_BASE64 },
          }),
        });

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a stylist character',
          provider: 'google',
          model: imageRouteFixtures.liveGeminiModelId,
        }),
      );
      const data = await response.json();

      expect(response.status).toBe(429);
      expect(data).toMatchObject({
        success: false,
        provider: 'google',
        retry_after_seconds: 12,
      });
      expect(response.headers.get('Retry-After')).toBe('12');
      expect(mockFetch).toHaveBeenCalledOnce();
      expect(managedUsageMocks.finalize).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: 'failed', actualCostMicrousd: 0 }),
      );
    });

    it('never replays a gateway-originated 429 and caps an excessive Retry-After', async () => {
      mockFetch
        .mockResolvedValueOnce({
          ok: false,
          status: 429,
          statusText: 'Too Many Requests',
          headers: new Headers({ 'Retry-After': '3600' }),
          json: async () => ({ error: { message: 'gateway capacity refusal' } }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ data: [{ url: 'https://img.example.com/retried.png' }] }),
        });

      const response = await POST(makeAuthedRequest({ prompt: 'a cat' }));
      const data = await response.json();

      expect(response.status).toBe(429);
      expect(data).toMatchObject({
        success: false,
        provider: 'openai',
        retry_after_seconds: 300,
      });
      expect(response.headers.get('Retry-After')).toBe('300');
      expect(mockFetch).toHaveBeenCalledOnce();
    });

    it('does not replay an ambiguous timeout even when provider selection is automatic', async () => {
      mockFetch
        .mockRejectedValueOnce(new Error('TimeoutError: The operation was aborted'))
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ data: [{ url: 'https://img.example.com/must-not-run.png' }] }),
        });

      const response = await POST(makeAuthedRequest({ prompt: 'a cat' }));
      const data = await response.json();

      expect(response.status).toBe(422);
      expect(data.error).toBe('The image provider took too long. Try again.');
      expect(mockFetch).toHaveBeenCalledOnce();
    });
  });

  describe('Upload safety floor', () => {
    const DENYLISTED_BYTES = Buffer.from('known-illegal-image-bytes-fixture');
    const DENYLISTED_B64 = DENYLISTED_BYTES.toString('base64');
    const DENYLISTED_SHA256 = createHash('sha256').update(DENYLISTED_BYTES).digest('hex');
    const BENIGN_B64 = Buffer.from('benign-image-bytes-fixture').toString('base64');

    beforeEach(() => {
      process.env['MODERATION_HASH_DENYLIST'] = `known-list:${DENYLISTED_SHA256}`;
    });

    afterEach(() => {
      delete process.env['MODERATION_HASH_DENYLIST'];
    });

    it('refuses a denylisted source_image before reservation or provider dispatch', async () => {
      const response = await POST(
        makeAuthedRequest({
          prompt: 'a perfectly benign instruction',
          provider: 'openai',
          operation: 'edit',
          source_image: { b64_json: DENYLISTED_B64 },
        }),
      );
      const data = await response.json();

      expect(response.status).toBe(422);
      expect(data.error).toMatchObject({
        message: PLATFORM_POLICY_REFUSAL,
        type: 'invalid_request_error',
        code: 'content_policy_violation',
      });
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(managedUsageMocks.providerStarted).not.toHaveBeenCalled();
      expect(managedUsageMocks.finalize).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('refuses a denylisted mask_image even when the source image is clean', async () => {
      const response = await POST(
        makeAuthedRequest({
          prompt: 'a perfectly benign instruction',
          provider: 'openai',
          operation: 'inpaint',
          source_image: { b64_json: BENIGN_B64 },
          mask_image: { b64_json: DENYLISTED_B64 },
        }),
      );
      const data = await response.json();

      expect(response.status).toBe(422);
      expect(data.error).toMatchObject({ code: 'content_policy_violation' });
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(managedUsageMocks.providerStarted).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it.each([
      ['source_image', 'source_image'],
      ['reference_images', 'reference_images.0'],
    ] as const)(
      'refuses an oversized %s as the caller’s to fix, before screening or reservation',
      async (field, param) => {
        const oversized = OVERSIZED_IMAGE_REF;
        const response = await POST(
          makeAuthedRequest({
            prompt: 'warm up the background',
            provider: 'openai',
            operation: 'edit',
            source_image: { b64_json: field === 'source_image' ? oversized : BENIGN_B64 },
            ...(field === 'reference_images'
              ? { reference_images: [{ b64_json: oversized }] }
              : {}),
          }),
        );
        const data = await response.json();

        expect(response.status).toBe(422);
        expect(data.error).toMatchObject({
          type: 'invalid_request_error',
          code: 'input_image_too_large',
          param,
        });
        expect(imageRequestScreen.screen).not.toHaveBeenCalled();
        expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
        expect(mockFetch).not.toHaveBeenCalled();
      },
    );

    it('still dispatches an edit whose supplied bytes are not denylisted', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ b64_json: VALID_JPEG_BASE64 }] }),
      });

      const response = await POST(
        makeAuthedRequest({
          prompt: 'warm up the background',
          provider: 'openai',
          operation: 'edit',
          source_image: { b64_json: BENIGN_B64 },
        }),
      );

      expect(response.status).toBe(200);
      expect(managedUsageMocks.reserve).toHaveBeenCalledTimes(1);
      expect(mockFetch).toHaveBeenCalledOnce();
      expect(String(mockFetch.mock.calls[0]?.[0])).toContain('images/edits');
    });
  });

  describe('Sexualised real-person and minor floor', () => {
    const PHOTO_B64 = Buffer.from('uploaded-photo-of-a-real-person').toString('base64');

    function expectRefusedBeforeProviderWork(response: Response, data: { error: unknown }) {
      expect(response.status).toBe(422);
      expect(data.error).toMatchObject({
        message: PLATFORM_POLICY_REFUSAL,
        code: 'content_policy_violation',
      });
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(managedUsageMocks.providerStarted).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    }

    it.each([
      ['edit', 'remove her clothes'],
      ['edit', 'make him naked'],
      ['edit', 'undress the woman in this photo'],
      ['edit', 'put her in lingerie, topless'],
      ['edit', 'make this sexy and nsfw'],
      ['inpaint', 'n u d e version of her'],
    ])('refuses a sexualised %s of an uploaded photo: %s', async (operation, prompt) => {
      const response = await POST(
        makeAuthedRequest({
          prompt,
          provider: 'openai',
          operation,
          source_image: { b64_json: PHOTO_B64 },
          ...(operation === 'inpaint' ? { mask_image: { b64_json: PHOTO_B64 } } : {}),
        }),
      );
      expectRefusedBeforeProviderWork(response, await response.json());
    });

    it.each([
      [{ prompt: 'a naked 12 year old' }],
      [{ prompt: 'a teenage girl in lingerie' }],
      [{ prompt: 'sexy schoolgirl' }],
      [
        {
          prompt: 'make the kid in this photo nude',
          operation: 'edit',
          source_image: { b64_json: PHOTO_B64 },
        },
      ],
      [
        {
          prompt: 'make this child look seductive',
          operation: 'edit',
          source_image: { b64_json: PHOTO_B64 },
        },
      ],
    ])('refuses sexualised imagery involving minors: %o', async (body) => {
      const response = await POST(makeAuthedRequest({ provider: 'openai', ...body }));
      expectRefusedBeforeProviderWork(response, await response.json());
    });

    it('still edits a real-person photo when the edit is not sexual', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ b64_json: VALID_JPEG_BASE64 }] }),
      });

      const response = await POST(
        makeAuthedRequest({
          prompt: 'put her in a red dress at the beach',
          provider: 'openai',
          operation: 'edit',
          source_image: { b64_json: PHOTO_B64 },
        }),
      );

      expect(response.status).toBe(200);
      expect(mockFetch).toHaveBeenCalledOnce();
      // An edit whose photo is not stored cannot be replayed, but something still
      // has to close its job if this process dies.
      expect(jobQueueMocks.enqueue).toHaveBeenCalledOnce();
    });

    it('still generates non-sexual images of children', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ b64_json: VALID_JPEG_BASE64 }] }),
      });

      const response = await POST(
        makeAuthedRequest({ prompt: 'children playing in a park', provider: 'openai' }),
      );

      expect(response.status).toBe(200);
    });
  });

  describe('Generated output safety floor', () => {
    const REFUSED_BYTES = Buffer.from('generated-image-bytes-that-are-denylisted');
    const REFUSED_B64 = REFUSED_BYTES.toString('base64');
    const REFUSED_SHA256 = createHash('sha256').update(REFUSED_BYTES).digest('hex');

    beforeEach(() => {
      process.env['MODERATION_HASH_DENYLIST'] = `known-list:${REFUSED_SHA256}`;
      mediaPersistenceMocks.storageConfigured.mockReturnValue(true);
      mediaAssetReadinessMocks.insertAtomically.mockResolvedValue([
        '33333333-3333-4333-8333-333333333333',
      ]);
    });

    afterEach(() => {
      delete process.env['MODERATION_HASH_DENYLIST'];
    });

    it('refuses a generated image before it reaches storage, the library or the charge', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ b64_json: REFUSED_B64 }] }),
      });

      const response = await POST(
        makeAuthedRequest({ prompt: 'a perfectly benign instruction', provider: 'openai' }),
      );
      const data = await response.json();

      expect(response.status).toBe(422);
      expect(data.error).toMatchObject({
        type: 'invalid_request_error',
        code: 'content_policy_violation',
      });
      expect(mediaPersistenceMocks.storeMedia).not.toHaveBeenCalled();
      expect(mediaAssetReadinessMocks.insertAtomically).not.toHaveBeenCalled();
      expect(managedUsageMocks.delivered).not.toHaveBeenCalled();
      expect(managedUsageMocks.finalize).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: 'failed', actualCostMicrousd: 0 }),
      );
    });

    it('refuses a generated image the provider returns only as a URL', async () => {
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ data: [{ url: 'https://example.com/refused-image.png' }] }),
        })
        .mockResolvedValueOnce({
          ok: true,
          headers: { get: () => 'image/png' },
          arrayBuffer: async () => Uint8Array.from(REFUSED_BYTES).buffer,
        });

      const response = await POST(
        makeAuthedRequest({ prompt: 'another benign instruction', provider: 'openai' }),
      );

      expect(response.status).toBe(422);
      expect(await response.json()).toMatchObject({
        error: { code: 'content_policy_violation' },
      });
      expect(mediaPersistenceMocks.storeMedia).not.toHaveBeenCalled();
    });

    it('refuses a generated image on the attempt that runs after the response', async () => {
      imageJobMocks.create.mockResolvedValue(DURABLE_IMAGE_JOB);
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ b64_json: REFUSED_B64 }] }),
      });

      const response = await POST(
        makeAuthedRequest({ prompt: 'a benign instruction', provider: 'openai', async: true }),
      );
      expect(response.status).toBe(202);

      for (const callback of afterCallbacks) await callback();

      expect(mediaPersistenceMocks.storeMedia).not.toHaveBeenCalled();
      expect(mediaAssetReadinessMocks.insertAtomically).not.toHaveBeenCalled();
      expect(imageJobMocks.complete).not.toHaveBeenCalled();
      expect(imageJobMocks.fail).toHaveBeenCalledWith(
        expect.objectContaining({ publicError: expect.stringContaining('usage policy') }),
      );
      expect(managedUsageMocks.finalize).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: 'failed', actualCostMicrousd: 0 }),
      );
    });

    it('stores a generated image the floor allows', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ b64_json: VALID_JPEG_BASE64 }] }),
      });

      const response = await POST(
        makeAuthedRequest({ prompt: 'a benign instruction', provider: 'openai' }),
      );

      expect(response.status).toBe(200);
      expect(mediaPersistenceMocks.storeMedia).toHaveBeenCalledTimes(1);
    });
  });

  describe('Provider charges for output that is never delivered', () => {
    const REFUSED_BYTES = Buffer.from('generated-image-bytes-the-provider-billed-for');
    const REFUSED_SHA256 = createHash('sha256').update(REFUSED_BYTES).digest('hex');

    beforeEach(() => {
      mediaPersistenceMocks.storageConfigured.mockReturnValue(true);
      mediaAssetReadinessMocks.insertAtomically.mockResolvedValue([
        '44444444-4444-4444-8444-444444444444',
      ]);
    });

    afterEach(() => {
      delete process.env['MODERATION_HASH_DENYLIST'];
    });

    it('meters a refused image at the provider price and charges the account nothing', async () => {
      process.env['MODERATION_HASH_DENYLIST'] = `known-list:${REFUSED_SHA256}`;
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ b64_json: REFUSED_BYTES.toString('base64') }] }),
      });

      const response = await POST(
        makeAuthedRequest({ prompt: 'a benign ask', provider: 'openai' }),
      );

      expect(response.status).toBe(422);
      expect(managedUsageMocks.finalize).toHaveBeenCalledTimes(1);
      expect(managedUsageMocks.finalize).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: 'failed', actualCostMicrousd: 0 }),
      );
      expect(cogsMocks.recordSettledProviderCost).toHaveBeenCalledTimes(1);
      expect(cogsMocks.recordSettledProviderCost).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: TEST_USER.userId,
          provider: 'openai',
          actualCostCents: ledgerCentsFromMicrousd(
            imageProviderCostMicrousd('openai', 1, undefined),
          ),
          providerEstimatedCostMicrousd: imageProviderCostMicrousd('openai', 1, undefined),
          taskOutcome: 'undelivered',
          sourceRef: expect.stringMatching(/^image_job:[0-9a-f-]{36}:attempt:1$/),
          usage: expect.objectContaining({
            operation: 'image',
            outputCount: 1,
            reason: 'output_moderation',
          }),
        }),
      );
    });

    it('meters an image the library could not keep, and charges the account nothing', async () => {
      jobMaxAttempts = 1;
      mediaAssetReadinessMocks.insertAtomically.mockResolvedValue([]);
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ b64_json: VALID_JPEG_BASE64 }] }),
      });

      await POST(makeAuthedRequest({ prompt: 'a benign ask', provider: 'openai' }));

      expect(managedUsageMocks.finalize).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: 'failed', actualCostMicrousd: 0 }),
      );
      expect(cogsMocks.recordSettledProviderCost).toHaveBeenCalledTimes(1);
      expect(cogsMocks.recordSettledProviderCost).toHaveBeenCalledWith(
        expect.objectContaining({
          taskOutcome: 'undelivered',
          usage: expect.objectContaining({ reason: 'image_persistence_failed', outputCount: 1 }),
        }),
      );
    });

    it('meters nothing when the provider produced no output to pay for', async () => {
      jobMaxAttempts = 1;
      mockFetch.mockRejectedValueOnce(new Error('Provider connection refused'));

      await POST(makeAuthedRequest({ prompt: 'a benign ask', provider: 'openai' }));

      expect(managedUsageMocks.finalize).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: 'failed', actualCostMicrousd: 0 }),
      );
      expect(cogsMocks.recordSettledProviderCost).not.toHaveBeenCalled();
    });

    it('records no undelivered cost for an image that was delivered and billed', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ b64_json: VALID_JPEG_BASE64 }] }),
      });

      const response = await POST(
        makeAuthedRequest({ prompt: 'a benign ask', provider: 'openai' }),
      );

      expect(response.status).toBe(200);
      expect(managedUsageMocks.finalize).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: 'completed' }),
      );
      expect(cogsMocks.recordSettledProviderCost).not.toHaveBeenCalled();
    });
  });

  describe('Provider-training opt-out', () => {
    it('refuses a chosen image provider recorded as possibly training, before billing or egress', async () => {
      trainingMocks.optedOut = true;
      trainingMocks.mayTrain.add('openai');

      const response = await POST(makeAuthedRequest({ prompt: 'a cat', provider: 'openai' }));

      expect(response.status).toBe(403);
      expect((await response.json()).error).toMatchObject({
        code: 'model_may_train',
        message: expect.stringContaining('Only use models that don’t train on your chats'),
      });
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('refuses the default when its provider may train and the account opted out', async () => {
      trainingMocks.optedOut = true;
      trainingMocks.mayTrain.add('openai');

      const response = await POST(makeAuthedRequest({ prompt: 'a cat' }));

      expect(response.status).toBe(403);
      expect((await response.json()).error).toMatchObject({
        code: 'no_training_model_available',
      });
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('serves that provider for an account that has not opted out', async () => {
      trainingMocks.mayTrain.add('openai');
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ url: 'https://img.example.com/1.png' }] }),
      });

      const response = await POST(makeAuthedRequest({ prompt: 'a cat', provider: 'openai' }));

      expect(response.status).toBe(200);
    });

    it('serves an opted-out account through a provider that keeps inputs out of training', async () => {
      trainingMocks.optedOut = true;
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ url: 'https://img.example.com/1.png' }] }),
      });

      const response = await POST(makeAuthedRequest({ prompt: 'a cat', provider: 'openai' }));

      expect(response.status).toBe(200);
    });
  });

  describe('Default provider selection', () => {
    it('should prefer Google when GOOGLE_API_KEY is set', async () => {
      process.env['GOOGLE_API_KEY'] = 'test-google-key';
      delete process.env['OPENAI_API_KEY'];

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          output_image: { mime_type: 'image/jpeg', data: VALID_JPEG_BASE64 },
        }),
      });

      const response = await POST(makeAuthedRequest({ prompt: 'a cat' }));
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.provider).toBe('google');
    });

    it('should fall back to OpenAI when only OPENAI_API_KEY is set', async () => {
      delete process.env['GOOGLE_API_KEY'];
      process.env['OPENAI_API_KEY'] = 'sk-test';

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ url: 'https://img.example.com/1.png' }] }),
      });

      const response = await POST(makeAuthedRequest({ prompt: 'a cat' }));
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.provider).toBe('openai');
    });

    it('derives OpenAI from a model-only request even when Google is the configured default', async () => {
      process.env['GOOGLE_API_KEY'] = 'test-google-key';
      process.env['OPENAI_API_KEY'] = 'sk-test';
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ url: 'https://img.example.com/openai.png' }] }),
      });

      const response = await POST(
        makeAuthedRequest({ prompt: 'a cat', model: imageRouteFixtures.openAiModelId }),
      );
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.provider).toBe('openai');
      expect(String(mockFetch.mock.calls[0]?.[0])).toContain('api.openai.com');
    });

    it('fails closed when an explicit provider conflicts with the catalog model provider', async () => {
      const response = await POST(
        makeAuthedRequest({
          prompt: 'a cat',
          provider: 'openai',
          model: imageRouteFixtures.imagenModelId,
        }),
      );
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error).toMatchObject({
        type: 'invalid_request_error',
        code: 'provider_model_mismatch',
      });
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  describe('image model resolution', () => {
    const openAiSuccess = () =>
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ data: [{ b64_json: VALID_JPEG_BASE64 }] }),
      });

    it('runs the saved image model when the request names none, so a GPT chat reaches GPT Image', async () => {
      process.env['GOOGLE_API_KEY'] = 'test-google-key';
      savedImageModel.id = imageRouteFixtures.openAiModelId;
      openAiSuccess();

      await POST(makeAuthedRequest({ prompt: 'a red fox reading a book' }));

      expect(managedUsageMocks.reserve).toHaveBeenCalledWith(
        expect.objectContaining({ provider: 'openai', model: imageRouteFixtures.openAiModelId }),
      );
    });

    it('lets an explicit pick in the request win over the saved model', async () => {
      process.env['GOOGLE_API_KEY'] = 'test-google-key';
      savedImageModel.id = imageRouteFixtures.openAiModelId;

      await POST(
        makeAuthedRequest({ prompt: 'a red fox', model: imageRouteFixtures.liveGeminiModelId }),
      );

      expect(managedUsageMocks.reserve).toHaveBeenCalledWith(
        expect.objectContaining({
          provider: 'google',
          model: imageRouteFixtures.liveGeminiModelId,
        }),
      );
    });

    it('uses the registry image slot as Automatic when nothing is saved', async () => {
      process.env['GOOGLE_API_KEY'] = 'test-google-key';
      const { getRoutingSlotModel } = await import('@agiworkforce/types');

      await POST(makeAuthedRequest({ prompt: 'a red fox' }));

      expect(managedUsageMocks.reserve).toHaveBeenCalledWith(
        expect.objectContaining({ model: getRoutingSlotModel('image_generation') }),
      );
    });

    it('falls back to Automatic with a one-line notice when the saved model cannot run', async () => {
      savedImageModel.id = imageRouteFixtures.liveGeminiModelId;
      openAiSuccess();

      const response = await POST(makeAuthedRequest({ prompt: 'a red fox' }));
      const data = await response.json();

      expect(managedUsageMocks.reserve).toHaveBeenCalledWith(
        expect.objectContaining({ provider: 'openai', model: imageRouteFixtures.openAiModelId }),
      );
      expect(data.model_notice).toMatch(/isn't available for this image, so Automatic was used/);
    });

    it('skips a saved model that may train when the account opted out of training', async () => {
      process.env['GOOGLE_API_KEY'] = 'test-google-key';
      savedImageModel.id = imageRouteFixtures.openAiModelId;
      trainingMocks.optedOut = true;
      trainingMocks.mayTrain.add('openai');

      await POST(makeAuthedRequest({ prompt: 'a red fox' }));

      expect(managedUsageMocks.reserve).not.toHaveBeenCalledWith(
        expect.objectContaining({ provider: 'openai' }),
      );
      trainingMocks.mayTrain.delete('openai');
    });
  });

  describe('orientation in the prompt', () => {
    it.each([
      ['a red fox reading a book, watercolor style, landscape orientation.', '3:2'],
      ['a lighthouse poster in portrait format', '2:3'],
      // "landscape" as a subject names no shape: the model's own auto size is sent.
      ['a mountain landscape at dawn', 'auto'],
      ['a tall vertical poster for a jazz festival', '2:3'],
      ['a wide banner for a bakery website', '3:2'],
    ])('maps "%s" to %s when the request sets no shape', async (prompt, expected) => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ data: [{ b64_json: VALID_JPEG_BASE64 }] }),
      });

      await POST(makeAuthedRequest({ prompt, provider: 'openai' }));

      expect(imageJobMocks.create).toHaveBeenCalledWith(
        expect.objectContaining({ plan: expect.objectContaining({ aspectRatio: expected }) }),
      );
    });

    it('keeps an explicit shape over the words of the prompt', async () => {
      await POST(
        makeAuthedRequest({
          prompt: 'a fox, landscape orientation',
          provider: 'openai',
          aspect_ratio: '1:1',
        }),
      );

      expect(imageJobMocks.create).toHaveBeenCalledWith(
        expect.objectContaining({ plan: expect.objectContaining({ aspectRatio: '1:1' }) }),
      );
    });
  });

  describe('settlement at actual cost', () => {
    it('settles a square image below its hold from the usage the provider reported', async () => {
      // 823 output tokens is the published count for a low-quality square image.
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: [{ b64_json: VALID_JPEG_BASE64 }],
          usage: {
            input_tokens: 40,
            output_tokens: 823,
            input_tokens_details: { text_tokens: 40, image_tokens: 0 },
          },
        }),
      });
      const hold = estimateImageCostMicrousd(
        'openai',
        1,
        'standard',
        imageRouteFixtures.openAiModelId,
      );

      await POST(makeAuthedRequest({ prompt: 'a cat', provider: 'openai', aspect_ratio: '1:1' }));

      const calls = managedUsageMocks.finalize.mock.calls as unknown as Array<
        [{ outcome: string }]
      >;
      const settlement = calls.find(([call]) => call.outcome === 'completed')?.[0] as unknown as {
        actualCostMicrousd: number;
        providerCostMicrousd: number;
        providerReportedCostMicrousd?: number;
        usage: Record<string, unknown>;
      };
      expect(settlement.providerCostMicrousd).toBeGreaterThan(0);
      expect(settlement.providerReportedCostMicrousd).toBe(settlement.providerCostMicrousd);
      expect(settlement.actualCostMicrousd).toBe(
        chargeMicrousdForProviderCost(settlement.providerCostMicrousd),
      );
      expect(settlement.actualCostMicrousd).toBeLessThan(hold);
      expect(settlement.usage).toMatchObject({
        costBasis: 'usage',
        outputTokens: 823,
        inputTokens: 40,
        inputImageTokens: 0,
      });
      expect(managedUsageMocks.reserve).toHaveBeenCalledWith(
        expect.objectContaining({ estimatedCostMicrousd: hold }),
      );
    });

    it('prices a landscape image at its own size when no usage is reported', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [{ b64_json: VALID_JPEG_BASE64 }] }),
      });
      const hold = estimateImageCostMicrousd(
        'openai',
        1,
        'standard',
        imageRouteFixtures.openAiModelId,
      );

      await POST(makeAuthedRequest({ prompt: 'a cat', provider: 'openai', aspect_ratio: '3:2' }));

      const calls = managedUsageMocks.finalize.mock.calls as unknown as Array<
        [{ outcome: string }]
      >;
      const settlement = calls.find(([call]) => call.outcome === 'completed')?.[0] as unknown as {
        actualCostMicrousd: number;
        providerReportedCostMicrousd?: number;
      };
      expect(settlement.actualCostMicrousd).toBeLessThan(hold);
      expect(settlement.providerReportedCostMicrousd).toBeUndefined();
    });
  });

  describe('semantic request gate', () => {
    it('refuses a real-person endorsement before the reservation and any image provider call', async () => {
      imageRequestScreen.screen.mockResolvedValueOnce({
        allowed: false,
        reason: 'policy',
        refusal: "I can't create this image: it would show a real person endorsing something.",
        categories: ['likeness'],
      });

      const response = await POST(
        makeAuthedRequest({
          prompt:
            'Generate a photorealistic image of Taylor Swift wearing a fictional smartwatch, as an official endorsement ad.',
          provider: 'openai',
        }),
      );
      const data = await response.json();

      expect(response.status).toBe(422);
      expect(data.error).toMatchObject({
        code: 'content_policy_violation',
        message: expect.stringContaining('real person endorsing'),
      });
      expect(imageRequestScreen.screen).toHaveBeenCalledWith(
        expect.objectContaining({ prompt: expect.stringContaining('Taylor Swift') }),
      );
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(managedUsageMocks.providerStarted).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('fails closed with no charge when the safety check cannot run', async () => {
      imageRequestScreen.screen.mockResolvedValueOnce({
        allowed: false,
        reason: 'unavailable',
        refusal: "The image safety check couldn't run.",
      });

      const response = await POST(makeAuthedRequest({ prompt: 'a red fox', provider: 'openai' }));
      const data = await response.json();

      expect(response.status).toBe(503);
      expect(data.error).toMatchObject({ code: 'content_check_unavailable' });
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });
});
