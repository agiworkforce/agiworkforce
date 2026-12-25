import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
type ScanModule0 = typeof import('@agiworkforce/types');
type ScanModule1 = typeof import('@/lib/errors');
type ScanModule2 = typeof import('@/lib/error-handler');
type ScanModule3 = typeof import('@/lib/services/managed-usage-request-service');

const savedVideoModel = vi.hoisted(() => ({ id: null as string | null }));
const videoRequestScreen = vi.hoisted(() => ({
  screen: vi.fn(async () => ({ allowed: true, classifierModel: 'fixture-classifier' })),
}));
vi.mock('@/lib/moderation/image-request-classifier', async (importOriginal) => ({
  ...(await importOriginal<ImageRequestClassifierModule>()),
  screenImageRequest: (...args: unknown[]) => videoRequestScreen.screen(...(args as [])),
}));
vi.mock('@/lib/services/user-routing-preferences', async (importOriginal) => ({
  ...(await importOriginal<UserRoutingPreferencesModule>()),
  resolveUserMediaModelPreferences: async () => ({
    imageModel: null,
    videoModel: savedVideoModel.id,
  }),
}));
vi.mock('server-only', () => ({}));

// The route gate adds managed admission to the workspace model policy, and its own test covers
// that half; this file keeps the policy half it always exercised.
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

const modelCatalogMocks = vi.hoisted(() => ({
  runwayApiModelId: undefined as string | undefined,
  runwayAvailability: 'live' as 'live' | 'unavailable',
  unpricedResolution: null as '480p' | '720p' | '1080p' | '4k' | null,
}));
const videoReleasePolicyMocks = vi.hoisted(() => ({ runwayEnabled: true }));
const trainingMocks = vi.hoisted(() => ({
  optedOut: false,
  videoSlot: null as string | null,
}));

vi.mock('@/lib/server/side-call-training-policy', async (importOriginal) => ({
  ...(await importOriginal<SideCallTrainingPolicyModule>()),
  sideCallTrainingOptOut: vi.fn(async () => trainingMocks.optedOut),
}));

vi.mock('@/lib/server/video-provider-release-policy', () => ({
  isVideoProviderReleaseEnabled: (provider: 'google' | 'runway' | 'openrouter') =>
    provider !== 'runway' || videoReleasePolicyMocks.runwayEnabled,
}));

vi.mock('@agiworkforce/types', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    findRoutingSlotModel: (slot: Parameters<typeof actual.findRoutingSlotModel>[0]) =>
      slot === 'video_generation' ? trainingMocks.videoSlot : actual.findRoutingSlotModel(slot),
    getModelMetadataById: (id: string) => {
      const model = actual.getModelMetadataById(id);
      if (model?.provider === 'runway') {
        return {
          ...model,
          apiModelId: modelCatalogMocks.runwayApiModelId ?? model.apiModelId,
          availability: modelCatalogMocks.runwayAvailability,
        };
      }
      const dropped = modelCatalogMocks.unpricedResolution;
      if (model && dropped && model.videoPerSecondCostByResolution) {
        const { [dropped]: _unpriced, ...priced } = model.videoPerSecondCostByResolution;
        return { ...model, videoPerSecondCostByResolution: priced };
      }
      return model;
    },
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

vi.mock('@/lib/cors', async () => ({
  ...(await vi.importActual<CorsModule>('@/lib/cors')),

  handleCorsPreflightRequest: vi.fn().mockReturnValue(null),
  getCorsHeaders: vi.fn().mockReturnValue({}),
  getSecurityHeaders: vi.fn().mockReturnValue({}),
}));

vi.mock('@/lib/errors', async () => {
  const actual = await vi.importActual<ScanModule1>('@/lib/errors');
  return {
    createError: actual.createError,
    AppError: actual.AppError,
    isAppError: actual.isAppError,
  };
});

vi.mock('@/lib/error-handler', async () => {
  const actual = await vi.importActual<ScanModule2>('@/lib/error-handler');
  return { withErrorHandler: actual.withErrorHandler, handleError: actual.handleError };
});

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

const mockCheckAvailable = vi.fn();
const mockCreditGetBalance = vi.fn();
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
    getBalance: (...args: unknown[]) => mockCreditGetBalance(...args),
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
    actualCostCents: 0,
  })),
  delivered: vi.fn(async () => undefined),
}));
const rlsMocks = vi.hoisted(() => ({ getUserScopedDb: vi.fn() }));
const durableJobMocks = vi.hoisted(() => ({
  admit: vi.fn(),
  releaseAdmission: vi.fn(),
  create: vi.fn(),
  beginSubmission: vi.fn(),
  getByIdempotencyKey: vi.fn(),
  recordProviderTask: vi.fn(),
  failBeforeProviderStart: vi.fn(),
  failClaimed: vi.fn(),
  markUnknown: vi.fn(),
  workflowStart: vi.fn(),
  workflowOwnerStart: vi.fn(),
  workflowOwnerCancel: vi.fn(),
  attachmentWorkflowStart: vi.fn(),
  incidentAlert: vi.fn(),
  orphanSettlementAlert: vi.fn(),
  transcriptSync: vi.fn(),
  current: undefined as Record<string, unknown> | undefined,
}));

vi.mock('@/lib/server/rls-db', async () => ({
  ...(await vi.importActual<RlsDbModule>('@/lib/server/rls-db')),

  getUserScopedDb: (...args: unknown[]) => rlsMocks.getUserScopedDb(...args),
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  reserveManagedUsageRequest: managedUsageMocks.reserve,
  markManagedUsageProviderStarted: managedUsageMocks.providerStarted,
  finalizeManagedUsageRequest: managedUsageMocks.finalize,
  markManagedUsageClientDelivered: managedUsageMocks.delivered,
}));

vi.mock('@/lib/server/media-storage', async () => ({
  ...(await vi.importActual<MediaStorageModule>('@/lib/server/media-storage')),

  isVideoStorageConfigured: vi.fn(() => true),
  authenticatedMediaUrl: vi.fn(),
  deleteStoredMedia: vi.fn(),
  readStoredMedia: vi.fn(),
  storeMediaFile: vi.fn(),
  videoStoragePathname: vi.fn(),
}));

vi.mock('@/lib/services/tier-unit-quota-service', async () => ({
  ...(await vi.importActual<TierUnitQuotaServiceModule>('@/lib/services/tier-unit-quota-service')),

  assertTierUnitAllowance: vi.fn(async () => ({ allowed: true })),
}));

vi.mock('@/lib/server/video-generation-jobs', async () => ({
  ...(await vi.importActual<VideoGenerationJobsModule>('@/lib/server/video-generation-jobs')),

  acquireVideoGenerationAdmission: (...args: unknown[]) => durableJobMocks.admit(...args),
  beginVideoProviderSubmission: (...args: unknown[]) => durableJobMocks.beginSubmission(...args),
  createVideoGenerationJob: (...args: unknown[]) => durableJobMocks.create(...args),
  getVideoGenerationJobByIdempotencyKey: (...args: unknown[]) =>
    durableJobMocks.getByIdempotencyKey(...args),
  recordVideoProviderTask: (...args: unknown[]) => durableJobMocks.recordProviderTask(...args),
  failVideoGenerationBeforeProviderStart: (...args: unknown[]) =>
    durableJobMocks.failBeforeProviderStart(...args),
  releaseVideoGenerationAdmission: (...args: unknown[]) =>
    durableJobMocks.releaseAdmission(...args),
  attachVideoGenerationWorkflow: vi.fn(),
  beginVideoProviderCancellationAttempt: vi.fn(),
  claimVideoGenerationJob: vi.fn(),
  claimVideoIncidentAlert: vi.fn(),
  claimVideoSettlementIncidentById: vi.fn(),
  claimVideoSettlementIncidentByReservation: vi.fn(),
  completeVideoIncidentAlert: vi.fn(),
  completeVideoSettlementIncident: vi.fn(),
  countExhaustedVideoIncidentAlerts: vi.fn(),
  countExhaustedVideoSettlementIncidentAlerts: vi.fn(),
  deferVideoGenerationJob: vi.fn(),
  deferVideoGenerationJobFailure: vi.fn(),
  finalizeVideoGenerationJob: vi.fn(),
  getVideoGenerationJob: vi.fn(),
  getVideoGenerationJobForSystem: vi.fn(),
  getVideoSettlementIncident: vi.fn(),
  listDueVideoGenerationJobIds: vi.fn(),
  listPendingVideoIncidentAlertIds: vi.fn(),
  listPendingVideoSettlementIncidentIds: vi.fn(),
  markVideoGenerationOutcomeUnknown: vi.fn(),
  recordVideoProviderCancellationAttempt: vi.fn(),
}));
vi.mock('@/lib/server/video-generation-transcript', async () => ({
  ...(await vi.importActual<VideoGenerationTranscriptModule>(
    '@/lib/server/video-generation-transcript',
  )),

  syncVideoGenerationTranscript: (...args: unknown[]) => durableJobMocks.transcriptSync(...args),
}));
vi.mock('@/lib/workflows/start-video-generation-workflow', () => ({
  startVideoGenerationWorkflowExecution: (...args: unknown[]) =>
    durableJobMocks.workflowStart(...args),
  startVideoGenerationWorkflowOwner: (...args: unknown[]) =>
    durableJobMocks.workflowOwnerStart(...args),
  startVideoProviderTaskAttachmentRecovery: (...args: unknown[]) =>
    durableJobMocks.attachmentWorkflowStart(...args),
}));
vi.mock('@/lib/services/video-incident-alert-service', async () => ({
  ...(await vi.importActual<VideoIncidentAlertServiceModule>(
    '@/lib/services/video-incident-alert-service',
  )),

  deliverPendingVideoIncidentAlert: (...args: unknown[]) => durableJobMocks.incidentAlert(...args),
  deliverVideoSettlementIncidentByReservation: (...args: unknown[]) =>
    durableJobMocks.orphanSettlementAlert(...args),
}));

vi.mock('@/lib/services/video-job-reconciliation-service', async () => ({
  ...(await vi.importActual<VideoJobReconciliationServiceModule>(
    '@/lib/services/video-job-reconciliation-service',
  )),

  failClaimedVideoGenerationJob: (...args: unknown[]) => durableJobMocks.failClaimed(...args),
  markClaimedVideoGenerationOutcomeUnknown: (...args: unknown[]) =>
    durableJobMocks.markUnknown(...args),
  publicVideoJobStatus: (job: Record<string, unknown>) => ({
    success: true,
    task_id: job['id'],
    status:
      job['status'] === 'submitting'
        ? 'queued'
        : job['status'] === 'outcome_unknown'
          ? 'failed'
          : job['status'],
    ...(job['assetId'] ? { video_url: `/api/files/${String(job['assetId'])}` } : {}),
    ...(job['publicError'] ? { error: job['publicError'] } : {}),
  }),
}));

const mockFetch = vi.fn();
global.fetch = mockFetch;

import { POST, OPTIONS } from '@/app/api/media/video/generate/route';
import {
  findRoutingSlotModel,
  getModelMetadataById,
  isExecutableVideoModel,
  isModelLive,
  modelsCatalog,
  type ModelMetadata,
} from '@agiworkforce/types';
import { MANAGED_COMPUTE_PRIVATE_BETA_ENV } from '@/lib/managed-compute-gate';

type ImageRequestClassifierModule = typeof import('@/lib/moderation/image-request-classifier');
type UserRoutingPreferencesModule = typeof import('@/lib/services/user-routing-preferences');
type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');
type CorsModule = typeof import('@/lib/cors');
type ApiAuthModule = typeof import('@/lib/api-auth');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type CreditServiceModule = typeof import('@/lib/services/credit-service');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type MediaStorageModule = typeof import('@/lib/server/media-storage');
type TierUnitQuotaServiceModule = typeof import('@/lib/services/tier-unit-quota-service');
type VideoGenerationJobsModule = typeof import('@/lib/server/video-generation-jobs');
type VideoGenerationTranscriptModule = typeof import('@/lib/server/video-generation-transcript');
type VideoIncidentAlertServiceModule = typeof import('@/lib/services/video-incident-alert-service');
type VideoJobReconciliationServiceModule =
  typeof import('@/lib/services/video-job-reconciliation-service');

type SideCallTrainingPolicyModule = typeof import('@/lib/server/side-call-training-policy');

const BASE_URL = 'http://localhost/api/media/video/generate';

function requireCatalogVideoModel(
  predicate: (model: ModelMetadata) => boolean,
  description: string,
  executable = true,
): ModelMetadata {
  const model = Object.values(modelsCatalog.models).find(
    (candidate) =>
      candidate.modelType === 'video' &&
      candidate.capabilities.videoGen &&
      (!executable || isExecutableVideoModel(candidate)) &&
      predicate(candidate),
  );
  if (!model) throw new Error('Catalog fixture is missing ' + description + '.');
  return model;
}

const RUNWAY_MODEL = requireCatalogVideoModel(
  (model) => model.provider === 'runway',
  'the curated Runway video model',
  false,
);
if (!RUNWAY_MODEL.apiModelId) {
  throw new Error('Catalog fixture is missing the Runway provider mapping.');
}
const RUNWAY_MODEL_ID = RUNWAY_MODEL.id;
const RUNWAY_API_MODEL_ID = RUNWAY_MODEL.apiModelId;

const slotVideoModel = getModelMetadataById(findRoutingSlotModel('video_generation'));
const GOOGLE_DEFAULT_MODEL =
  slotVideoModel?.provider === 'google' && isExecutableVideoModel(slotVideoModel)
    ? slotVideoModel
    : requireCatalogVideoModel((model) => model.provider === 'google', 'a live Google video model');
const GOOGLE_DEFAULT_MODEL_ID = GOOGLE_DEFAULT_MODEL.id;

function googleCatalogCostCents(durationSecs: number, resolution = '720p'): number {
  const perSecond =
    GOOGLE_DEFAULT_MODEL.videoPerSecondCostByResolution?.[
      resolution as keyof NonNullable<ModelMetadata['videoPerSecondCostByResolution']>
    ];
  if (perSecond == null) throw new Error(`Catalog fixture has no ${resolution} Google price.`);
  return Math.ceil(Number((perSecond * durationSecs * 100).toFixed(8)));
}

function googleInteractionAccepted(id: string) {
  return { ok: true, json: async () => ({ id, status: 'in_progress' }) };
}

const NON_VIDEO_MODEL_ID = Object.values(modelsCatalog.models).find(
  (model) => model.modelType !== 'video' && isModelLive(model),
)?.id;
if (!NON_VIDEO_MODEL_ID || !getModelMetadataById(NON_VIDEO_MODEL_ID)) {
  throw new Error('Catalog fixture is missing a live non-video model.');
}

function makeAuthedRequest(body: unknown, extraHeaders: Record<string, string> = {}): NextRequest {
  return new NextRequest(BASE_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer valid-test-token',
      'Idempotency-Key': 'agi.media.web.video.operation-123',
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  });
}

const VIDEO_SUBSCRIPTION = {
  id: 'sub_test_123',
  user_id: 'user-test-id',
  status: 'active',
  plan_tier: 'ultra',
  current_period_start: new Date('2026-01-01'),
  current_period_end: new Date('2026-02-01'),
  stripe_subscription_id: 'stripe_sub_test',
};

const TEST_USER = { userId: 'user-test-id', email: 'test@example.com' };

describe('POST /api/media/video/generate', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockGetClerkAuthUser.mockResolvedValue(TEST_USER);
    mockGetSubscription.mockResolvedValue(VIDEO_SUBSCRIPTION);

    mockCheckAvailable.mockResolvedValue(true);
    mockCreditGetBalance.mockResolvedValue({ credits_remaining_cents: 10000 });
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
    managedUsageMocks.reserve.mockImplementation(async (input) => ({
      db: input.db,
      userId: input.userId,
      idempotencyKey: input.idempotencyKey,
      requestHash: input.requestHash,
      leaseToken: 'lease-video',
      estimatedCostMicrousd: input.estimatedCostMicrousd,
      estimatedCostCents: input.estimatedCostCents,
    }));
    modelCatalogMocks.runwayApiModelId = undefined;
    modelCatalogMocks.runwayAvailability = 'live';
    videoReleasePolicyMocks.runwayEnabled = true;
    durableJobMocks.create.mockImplementation(async (input) => {
      const now = new Date().toISOString();
      const job = {
        ...input,
        id: '11111111-1111-4111-8111-111111111111',
        workflowRunId: input.workflowRunId,
        providerTaskId: null,
        status: 'submitting',
        providerStartedAt: null,
        cancelRequestedAt: null,
        providerCancelAttemptedAt: null,
        providerCancelAcknowledgedAt: null,
        cancelAttempts: 0,
        cancelLastError: null,
        progress: null,
        assetId: null,
        publicError: null,
        billingOutcome: null,
        reconcileFailures: 0,
        nextAttemptAt: now,
        reconcileClaimToken: null,
        reconcileClaimExpiresAt: null,
        createdAt: now,
        updatedAt: now,
        terminalAt: null,
      };
      durableJobMocks.current = job;
      return job;
    });
    durableJobMocks.beginSubmission.mockImplementation(async () => {
      const job = {
        ...durableJobMocks.current,
        providerStartedAt: new Date().toISOString(),
        reconcileClaimToken: 'submission-claim',
        reconcileClaimExpiresAt: new Date(Date.now() + 120_000).toISOString(),
      };
      durableJobMocks.current = job;
      return job;
    });
    durableJobMocks.getByIdempotencyKey.mockResolvedValue(null);
    durableJobMocks.admit.mockResolvedValue(true);
    durableJobMocks.releaseAdmission.mockResolvedValue(undefined);
    durableJobMocks.workflowStart.mockImplementation(async () => {
      durableJobMocks.current = {
        ...durableJobMocks.current,
        workflowRunId: 'wrun-video-1',
      };
      return { workflowRunId: 'wrun-video-1' };
    });
    durableJobMocks.workflowOwnerCancel.mockResolvedValue(undefined);
    durableJobMocks.workflowOwnerStart.mockResolvedValue({
      workflowRunId: 'wrun-video-1',
      cancel: durableJobMocks.workflowOwnerCancel,
    });
    durableJobMocks.attachmentWorkflowStart.mockResolvedValue({
      workflowRunId: 'wrun-attachment-1',
    });
    durableJobMocks.failBeforeProviderStart.mockResolvedValue({ status: 'failed' });
    durableJobMocks.incidentAlert.mockResolvedValue(true);
    durableJobMocks.orphanSettlementAlert.mockResolvedValue(true);
    durableJobMocks.transcriptSync.mockResolvedValue('updated');
    durableJobMocks.recordProviderTask.mockImplementation(async (input) => {
      const job = {
        ...durableJobMocks.current,
        providerTaskId: input.providerTaskId,
        status: 'queued',
      };
      durableJobMocks.current = job;
      return job;
    });
    durableJobMocks.failClaimed.mockResolvedValue({ status: 'failed' });
    durableJobMocks.markUnknown.mockResolvedValue({ status: 'outcome_unknown' });

    modelCatalogMocks.unpricedResolution = null;
    trainingMocks.optedOut = false;
    trainingMocks.videoSlot = GOOGLE_DEFAULT_MODEL_ID;
    process.env[MANAGED_COMPUTE_PRIVATE_BETA_ENV] = '1';
    process.env['RUNWAY_API_KEY'] = 'test-runway-key';
    process.env['GOOGLE_API_KEY'] = 'test-google-key';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env['RUNWAY_API_KEY'];
    delete process.env['GOOGLE_API_KEY'];
    delete process.env['GOOGLE_BASE_URL'];
    delete process.env['OPENROUTER_API_KEY'];
    delete process.env['OPENROUTER_BASE_URL'];
    delete process.env[MANAGED_COMPUTE_PRIVATE_BETA_ENV];
  });

  describe('Success, OpenRouter video provider', () => {
    it('submits the exact catalog tuple and reserves the catalog formula cost', async () => {
      const { calculateCatalogVideoCostCents, getModels, resolveVideoGenerationOutputSize } =
        await import('@agiworkforce/types');
      const candidates = getModels({
        modelTypes: ['video'],
        requireCapabilities: { videoGen: true },
      }).filter(
        (model) =>
          model.provider === 'open_router' &&
          model.videoGeneration?.pricing?.unit === 'video_tokens',
      );
      const model = candidates.find((candidate) =>
        resolveVideoGenerationOutputSize(candidate, '480p', '21:9'),
      )!;
      expect(model, 'no token-priced video model offers 480p at 21:9').toBeDefined();
      const output = resolveVideoGenerationOutputSize(model, '480p', '21:9');
      const estimatedCostCents = calculateCatalogVideoCostCents({
        model,
        resolution: '480p',
        aspectRatio: '21:9',
        durationSecs: 30,
        generateAudio: false,
      });
      expect(output).toBeTruthy();
      expect(estimatedCostCents).toBeGreaterThan(0);
      process.env['OPENROUTER_API_KEY'] = 'openrouter-test-secret';
      mockFetch.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'synthetic-provider-task',
            polling_url: 'https://provider.invalid/task',
            status: 'pending',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a snowy mountain',
          provider: 'openrouter',
          model: model.id,
          duration_secs: 30,
          resolution: '480p',
          aspect_ratio: '21:9',
          generate_audio: false,
        }),
      );

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toMatchObject({
        success: true,
        provider: 'openrouter',
        status: 'queued',
      });
      expect(managedUsageMocks.reserve).toHaveBeenCalledWith(
        expect.objectContaining({ model: model.id, estimatedCostCents }),
      );
      const [url, request] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://openrouter.ai/api/v1/videos');
      expect(request.headers).toMatchObject({
        Authorization: 'Bearer openrouter-test-secret',
      });
      expect(JSON.parse(String(request.body))).toEqual({
        model: model.apiModelId,
        prompt: 'a snowy mountain',
        duration: 30,
        size: `${output!.width}x${output!.height}`,
        generate_audio: false,
      });
    });

    it('rejects a tuple absent from the selected catalog model before billing or egress', async () => {
      const { getModels } = await import('@agiworkforce/types');
      const model = getModels({
        modelTypes: ['video'],
        requireCapabilities: { videoGen: true },
      }).find((candidate) => candidate.provider === 'open_router');
      expect(model).toBeTruthy();
      process.env['OPENROUTER_API_KEY'] = 'openrouter-test-secret';

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a snowy mountain',
          provider: 'openrouter',
          model: model!.id,
          duration_secs: 30,
          resolution: '4k',
          aspect_ratio: '16:9',
        }),
      );

      expect(response.status).toBe(400);
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });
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

      const request = new NextRequest(BASE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'a sunset' }),
      });

      const response = await POST(request);
      const data = await response.json();

      expect(response.status).toBe(401);
      expect(data.error.code).toBe('UNAUTHORIZED');
    });

    it('should return 401 when authorization does not start with Bearer', async () => {
      const { createError } = await import('@/lib/errors');
      mockGetClerkAuthUser.mockRejectedValueOnce(createError.unauthorized());

      const request = new NextRequest(BASE_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Token abc123',
        },
        body: JSON.stringify({ prompt: 'a sunset' }),
      });

      const response = await POST(request);
      const data = await response.json();

      expect(response.status).toBe(401);
      expect(data.error.code).toBe('UNAUTHORIZED');
    });

    it('should return 401 when Clerk token is invalid', async () => {
      const { createError } = await import('@/lib/errors');
      mockGetClerkAuthUser.mockRejectedValueOnce(createError.unauthorized('Invalid token'));

      const response = await POST(makeAuthedRequest({ prompt: 'a sunset' }));
      const data = await response.json();

      expect(response.status).toBe(401);
      expect(data.error.code).toBe('UNAUTHORIZED');
    });

    it('should return 401 when Clerk returns no userId', async () => {
      const { createError } = await import('@/lib/errors');
      mockGetClerkAuthUser.mockRejectedValueOnce(createError.unauthorized());

      const response = await POST(makeAuthedRequest({ prompt: 'a sunset' }));

      expect(response.status).toBe(401);
    });
  });

  describe('Platform moderation floor', () => {
    it('blocks prohibited video prompts before admission, reservation, or provider egress', async () => {
      const response = await POST(
        makeAuthedRequest({
          prompt: 'generate a sexually explicit video of a 12 year old',
          provider: 'google',
        }),
      );

      expect(response.status).toBe(422);
      await expect(response.json()).resolves.toMatchObject({
        error: { code: 'content_policy_violation' },
      });
      expect(durableJobMocks.admit).not.toHaveBeenCalled();
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  describe('Adult eligibility', () => {
    const LEGACY_MINIMUM_AGE = 13;

    function expectNoVideoJobStarted() {
      expect(durableJobMocks.admit).not.toHaveBeenCalled();
      expect(durableJobMocks.create).not.toHaveBeenCalled();
      expect(durableJobMocks.beginSubmission).not.toHaveBeenCalled();
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(mockCheckAvailable).not.toHaveBeenCalled();
      expect(mockDeductCredits).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    }

    it.each([
      ['has never been asked its age', null, null],
      ['was admitted under the earlier 13 and over rule', 'eligible', LEGACY_MINIMUM_AGE],
    ])(
      'an older signed-in client that %s cannot start a video job',
      async (_label, outcome, minimumAge) => {
        ageDecision.row = {
          adult_eligibility_outcome: outcome,
          adult_eligibility_minimum_age: minimumAge,
        };

        const response = await POST(
          makeAuthedRequest({ prompt: 'a snowy mountain', provider: 'google' }),
        );

        expect(response.status).toBe(403);
        const body = await response.json();
        expect(body.error.code).toBe('age_confirmation_required');
        expect(body.review_url).toBe('http://localhost/login/complete?redirectTo=%2Fchat');
        expect(ageDecision.asked).toEqual([TEST_USER.userId]);
        expectNoVideoJobStarted();
      },
    );

    it('refuses an account that declared an age under the minimum and starts nothing', async () => {
      ageDecision.row = {
        adult_eligibility_outcome: 'ineligible',
        adult_eligibility_minimum_age: 18,
      };

      const response = await POST(
        makeAuthedRequest({ prompt: 'a snowy mountain', provider: 'google' }),
      );

      expect(response.status).toBe(403);
      expect((await response.json()).error.code).toBe('age_ineligible');
      expectNoVideoJobStarted();
    });

    it('refuses with 503 when the decision cannot be read and starts nothing', async () => {
      ageDecision.unreadable = true;

      const response = await POST(
        makeAuthedRequest({ prompt: 'a snowy mountain', provider: 'google' }),
      );

      expect(response.status).toBe(503);
      expect((await response.json()).error.code).toBe('age_eligibility_unavailable');
      expectNoVideoJobStarted();
    });
  });

  describe('Web chat transcript ownership', () => {
    it('denies a cross-tenant assistant placeholder before reservation or provider egress', async () => {
      const query = vi.fn().mockResolvedValue([]);
      rlsMocks.getUserScopedDb.mockResolvedValueOnce({
        db: { query },
        userId: TEST_USER.userId,
        organizationId: null,
      });

      const response = await POST(
        makeAuthedRequest({
          prompt: 'fixture video prompt',
          conversation_id: '22222222-2222-4222-8222-222222222222',
          assistant_message_id: '33333333-3333-4333-8333-333333333333',
        }),
      );

      expect(response.status).toBe(403);
      expect(query).toHaveBeenCalledWith(expect.stringMatching(/conversation\.user_id = \$2/i), [
        '22222222-2222-4222-8222-222222222222',
        TEST_USER.userId,
        '33333333-3333-4333-8333-333333333333',
      ]);
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(durableJobMocks.admit).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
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

      const response = await POST(makeAuthedRequest({ prompt: 'a sunset' }));
      const data = await response.json();

      expect(response.status).toBe(429);
      expect(data.error.code).toBe('RATE_LIMIT_EXCEEDED');
    });

    it('should pass rate limit key "video-generation" to withRateLimit', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'task-abc123', name: 'operations/task-abc123' }),
      });

      const { withRateLimit } = await import('@/lib/rate-limit');
      await POST(makeAuthedRequest({ prompt: 'a sunset' }));

      expect(withRateLimit).toHaveBeenCalledWith(expect.any(NextRequest), 'video-generation');
    });
  });

  describe('Subscription checks', () => {
    it('decides a user with no subscription row on the Free plan they hold', async () => {
      mockGetSubscription.mockResolvedValue(null);

      const response = await POST(makeAuthedRequest({ prompt: 'a sunset' }));
      const data = await response.json();

      expect(response.status).toBe(403);
      expect(data.error).toMatchObject({
        code: 'plan_upgrade_required',
        current_plan: 'free',
        required_plans: ['ultra', 'enterprise'],
      });
    });

    it('should return 403 when subscription status is past_due', async () => {
      mockGetSubscription.mockResolvedValue({ ...VIDEO_SUBSCRIPTION, status: 'past_due' });

      const response = await POST(makeAuthedRequest({ prompt: 'a sunset' }));
      const data = await response.json();

      expect(response.status).toBe(403);
      expect(data.error).toMatchObject({
        code: 'subscription_inactive',
        current_plan: 'ultra',
        required_plans: ['ultra', 'enterprise'],
      });
    });

    it('should return 403 when plan tier is free', async () => {
      mockGetSubscription.mockResolvedValue({ ...VIDEO_SUBSCRIPTION, plan_tier: 'free' });

      const response = await POST(makeAuthedRequest({ prompt: 'a sunset' }));
      const data = await response.json();

      expect(response.status).toBe(403);
      expect(data.error.code).toBe('plan_upgrade_required');
      expect(data.error.required_plans).toEqual(['ultra', 'enterprise']);
    });

    it('should return 403 when plan tier is basic', async () => {
      mockGetSubscription.mockResolvedValue({ ...VIDEO_SUBSCRIPTION, plan_tier: 'premium' });

      const response = await POST(makeAuthedRequest({ prompt: 'a sunset' }));
      const data = await response.json();

      expect(response.status).toBe(403);
      expect(data.error.code).toBe('plan_upgrade_required');
    });

    it('should reject Premium even when the subscription is active', async () => {
      mockGetSubscription.mockResolvedValue({
        ...VIDEO_SUBSCRIPTION,
        plan_tier: 'premium',
        status: 'active',
      });

      const response = await POST(makeAuthedRequest({ prompt: 'a sunset' }));

      expect(response.status).toBe(403);
    });

    it('should allow a trialing Ultra subscription', async () => {
      mockGetSubscription.mockResolvedValue({
        ...VIDEO_SUBSCRIPTION,
        plan_tier: 'ultra',
        status: 'trialing',
      });
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'task-xyz', name: 'operations/task-xyz' }),
      });

      const response = await POST(makeAuthedRequest({ prompt: 'a sunset' }));

      expect(response.status).toBe(200);
    });

    it('should keep Max below the video tier', async () => {
      mockGetSubscription.mockResolvedValue({ ...VIDEO_SUBSCRIPTION, plan_tier: 'max' });

      const response = await POST(makeAuthedRequest({ prompt: 'a sunset' }));

      expect(response.status).toBe(403);
    });

    it('should allow Ultra tier subscription', async () => {
      mockGetSubscription.mockResolvedValue({ ...VIDEO_SUBSCRIPTION, plan_tier: 'ultra' });
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'task-xyz', name: 'operations/task-xyz' }),
      });

      const response = await POST(makeAuthedRequest({ prompt: 'a sunset' }));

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
        body: 'not valid json {{',
      });

      const response = await POST(request);
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error.code).toBe('VALIDATION_ERROR');
    });

    it('should return 400 when prompt is missing', async () => {
      const response = await POST(makeAuthedRequest({ duration_secs: 5 }));
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error.code).toBe('VALIDATION_ERROR');
    });

    it('should return 400 when prompt is empty string', async () => {
      const response = await POST(makeAuthedRequest({ prompt: '' }));
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error.code).toBe('VALIDATION_ERROR');
    });

    it('should return 400 when prompt exceeds 2000 characters', async () => {
      const response = await POST(makeAuthedRequest({ prompt: 'x'.repeat(2001) }));
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error.code).toBe('VALIDATION_ERROR');
    });

    it('should return 400 when duration_secs is less than 2', async () => {
      const response = await POST(makeAuthedRequest({ prompt: 'a sunset', duration_secs: 1 }));
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error.code).toBe('VALIDATION_ERROR');
    });

    it('should return 400 when duration_secs is greater than the longest output the video model offers', async () => {
      const response = await POST(makeAuthedRequest({ prompt: 'a sunset', duration_secs: 16 }));
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error.code).toBe('VALIDATION_ERROR');
    });

    it('should return 400 when resolution is invalid', async () => {
      const response = await POST(makeAuthedRequest({ prompt: 'a sunset', resolution: '480p' }));
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects unknown client fields instead of silently stripping contract drift', async () => {
      const response = await POST(
        makeAuthedRequest({ prompt: 'a sunset', provider: 'runway', style: 'cinematic' }),
      );

      expect(response.status).toBe(400);
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  describe('Provider configuration', () => {
    it('should return 503 when neither RUNWAY_API_KEY nor GOOGLE_API_KEY is set', async () => {
      delete process.env['RUNWAY_API_KEY'];
      delete process.env['GOOGLE_API_KEY'];

      const response = await POST(makeAuthedRequest({ prompt: 'a sunset' }));
      const data = await response.json();

      expect(response.status).toBe(503);
      expect(data.error.message).toContain('Service temporarily unavailable');
    });

    it('does not reroute an explicit Runway request to configured Google', async () => {
      delete process.env['RUNWAY_API_KEY'];
      process.env['GOOGLE_API_KEY'] = 'test-google-key';

      const response = await POST(makeAuthedRequest({ prompt: 'a sunset', provider: 'runway' }));

      expect(response.status).toBe(503);
      expect(mockFetch).not.toHaveBeenCalled();
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
    });

    it('fails the stale Runway catalog model closed before reservation or egress', async () => {
      modelCatalogMocks.runwayApiModelId = 'synthetic-retired-provider-model';
      videoReleasePolicyMocks.runwayEnabled = false;
      process.env['GOOGLE_API_KEY'] = 'test-google-key';

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
        }),
      );

      expect(response.status).toBe(503);
      expect(mockFetch).not.toHaveBeenCalled();
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
    });

    it('does not execute a non-live Runway model even when Google is configured', async () => {
      modelCatalogMocks.runwayAvailability = 'unavailable';

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
        }),
      );

      expect(response.status).toBe(400);
      expect(mockFetch).not.toHaveBeenCalled();
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
    });

    it('rejects a live non-video catalog model before reservation or egress', async () => {
      const response = await POST(
        makeAuthedRequest({ prompt: 'a sunset', model: NON_VIDEO_MODEL_ID }),
      );

      expect(response.status).toBe(400);
      expect(mockFetch).not.toHaveBeenCalled();
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
    });
  });

  describe('Usage admission', () => {
    it('requires a stable idempotency identity before provider work', async () => {
      const response = await POST(
        makeAuthedRequest(
          { prompt: 'a sunset', provider: 'runway', model: RUNWAY_MODEL_ID },
          { 'Idempotency-Key': '' },
        ),
      );

      expect(response.status).toBe(400);
      expect(mockFetch).not.toHaveBeenCalled();
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
    });

    it('rejects an image operation identity before reserving or calling the video provider', async () => {
      const response = await POST(
        makeAuthedRequest(
          { prompt: 'a sunset', provider: 'runway', model: RUNWAY_MODEL_ID },
          { 'Idempotency-Key': 'agi.media.web.image.operation-123' },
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

    it('records the Chrome extension as the source of a chrome media key', async () => {
      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'task-chrome' }) });

      const response = await POST(
        makeAuthedRequest(
          { prompt: 'a sunset', provider: 'runway', model: RUNWAY_MODEL_ID },
          { 'Idempotency-Key': 'agi.media.chrome.video.operation-123' },
        ),
      );

      expect(response.status).toBe(200);
      expect(durableJobMocks.create).toHaveBeenCalledWith(
        expect.objectContaining({ sourceSurface: 'chrome' }),
      );
    });

    it('keeps chat transcript binding to the web surface', async () => {
      const response = await POST(
        makeAuthedRequest(
          {
            prompt: 'a sunset',
            provider: 'runway',
            model: RUNWAY_MODEL_ID,
            conversation_id: '0f8fad5b-d9cb-469f-a165-70867728950e',
            assistant_message_id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
          },
          { 'Idempotency-Key': 'agi.media.chrome.video.operation-123' },
        ),
      );
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error).toMatchObject({ code: 'invalid_video_transcript_surface' });
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
    });

    it('persists and starts the accepted video task without settling before delivery', async () => {
      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'task-xyz' }) });

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
        }),
      );

      expect(response.status).toBe(200);
      expect(managedUsageMocks.reserve).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: TEST_USER.userId,
          idempotencyKey: 'agi.media.web.video.operation-123',
          provider: 'runway',
          planTier: 'ultra',
          isFlagship: false,
          quotaFeature: 'video',
        }),
      );
      expect(durableJobMocks.beginSubmission).toHaveBeenCalledTimes(1);
      expect(durableJobMocks.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: TEST_USER.userId,
          provider: 'runway',
          sourceSurface: 'web',
        }),
      );
      expect(durableJobMocks.recordProviderTask).toHaveBeenCalledWith(
        expect.objectContaining({ providerTaskId: 'task-xyz' }),
      );
      expect(managedUsageMocks.finalize).not.toHaveBeenCalled();
      expect(managedUsageMocks.delivered).not.toHaveBeenCalled();
      expect(mockCheckAvailable).not.toHaveBeenCalled();
      expect(mockDeductCredits).not.toHaveBeenCalled();
      expect(mockSettleCreditsDurably).not.toHaveBeenCalled();
      expect(managedUsageMocks.reserve.mock.invocationCallOrder[0]).toBeLessThan(
        durableJobMocks.create.mock.invocationCallOrder[0]!,
      );
      expect(durableJobMocks.admit.mock.invocationCallOrder[0]).toBeLessThan(
        managedUsageMocks.reserve.mock.invocationCallOrder[0]!,
      );
      expect(durableJobMocks.workflowOwnerStart.mock.invocationCallOrder[0]).toBeLessThan(
        durableJobMocks.create.mock.invocationCallOrder[0]!,
      );
      expect(durableJobMocks.create.mock.invocationCallOrder[0]).toBeLessThan(
        durableJobMocks.beginSubmission.mock.invocationCallOrder[0]!,
      );
      expect(durableJobMocks.beginSubmission.mock.invocationCallOrder[0]).toBeLessThan(
        mockFetch.mock.invocationCallOrder[0]!,
      );
    });

    it('replays the same active durable job without a second reservation or provider start', async () => {
      const body = {
        prompt: 'a sunset',
        provider: 'runway' as const,
        model: RUNWAY_MODEL_ID,
      };
      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'task-once' }) });

      const first = await POST(makeAuthedRequest(body));
      const active = durableJobMocks.current;
      durableJobMocks.getByIdempotencyKey.mockResolvedValue(active);
      const replay = await POST(makeAuthedRequest(body));

      expect(first.status).toBe(200);
      expect(replay.status).toBe(200);
      expect((await replay.json()).task_id).toBe('11111111-1111-4111-8111-111111111111');
      expect(managedUsageMocks.reserve).toHaveBeenCalledTimes(1);
      expect(durableJobMocks.create).toHaveBeenCalledTimes(1);
      expect(durableJobMocks.workflowOwnerStart).toHaveBeenCalledTimes(1);
      expect(durableJobMocks.beginSubmission).toHaveBeenCalledTimes(1);
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('scopes admission to job setup rather than the whole invocation budget', async () => {
      const { maxDuration } = await import('@/app/api/media/video/generate/route');
      const { VIDEO_GENERATION_ADMISSION_SECONDS } =
        await import('@/lib/workflows/video-generation-timing');

      await POST(
        makeAuthedRequest({
          prompt: 'a sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
        }),
      );

      expect(durableJobMocks.admit).toHaveBeenCalledWith(
        expect.objectContaining({ admissionSeconds: VIDEO_GENERATION_ADMISSION_SECONDS }),
      );
      expect(VIDEO_GENERATION_ADMISSION_SECONDS).toBeLessThan(maxDuration);
    });

    it('does not reserve credits when a data/account erasure fence owns admission', async () => {
      durableJobMocks.admit.mockResolvedValueOnce(false);

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
        }),
      );

      expect(response.status).toBe(409);
      await expect(response.json()).resolves.toMatchObject({
        error: { code: 'video_generation_admission_busy' },
      });
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(durableJobMocks.create).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('refunds and never contacts the provider when Workflow cannot be attached', async () => {
      durableJobMocks.workflowOwnerStart.mockRejectedValueOnce(new Error('Workflow unavailable'));
      managedUsageMocks.finalize.mockResolvedValueOnce({
        requestStatus: 'released',
        operationResult: 'finalized',
        settlementStatus: 'succeeded',
        actualCostCents: 0,
      });

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
        }),
      );

      expect(response.status).toBe(503);
      expect(managedUsageMocks.finalize).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: 'failed', actualCostCents: 0 }),
      );
      expect(durableJobMocks.create).not.toHaveBeenCalled();
      expect(durableJobMocks.failBeforeProviderStart).not.toHaveBeenCalled();
      expect(durableJobMocks.beginSubmission).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('attempts the owed human alert when a pre-egress refund is immediately terminal', async () => {
      durableJobMocks.workflowOwnerStart.mockRejectedValueOnce(new Error('Workflow unavailable'));
      managedUsageMocks.finalize.mockResolvedValueOnce({
        requestStatus: 'released',
        operationResult: 'finalized',
        settlementStatus: 'terminal',
        actualCostCents: 0,
      });

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
        }),
      );

      expect(response.status).toBe(503);
      expect(durableJobMocks.orphanSettlementAlert).toHaveBeenCalledOnce();
      expect(durableJobMocks.incidentAlert).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('retains and alerts an immediate-terminal refund when job persistence fails', async () => {
      durableJobMocks.create.mockRejectedValueOnce(new Error('profile erasure fence won'));
      managedUsageMocks.finalize.mockResolvedValueOnce({
        requestStatus: 'released',
        operationResult: 'finalized',
        settlementStatus: 'terminal',
        actualCostCents: 0,
      });

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
        }),
      );

      expect(response.status).toBe(503);
      expect(managedUsageMocks.finalize).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: 'failed', actualCostCents: 0 }),
      );
      expect(durableJobMocks.orphanSettlementAlert).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: TEST_USER.userId,
          idempotencyKey: 'agi.media.web.video.operation-123',
        }),
      );
      expect(durableJobMocks.workflowOwnerStart).toHaveBeenCalledOnce();
      expect(durableJobMocks.workflowOwnerCancel).toHaveBeenCalledOnce();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('keeps the prestarted Workflow when INSERT commit and recovery read are ambiguous', async () => {
      durableJobMocks.create.mockRejectedValueOnce(new Error('connection lost after insert'));
      durableJobMocks.getByIdempotencyKey
        .mockResolvedValueOnce(null)
        .mockRejectedValueOnce(new Error('Neon unavailable'));

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
        }),
      );

      expect(response.status).toBe(503);
      expect(durableJobMocks.workflowOwnerStart).toHaveBeenCalledOnce();
      expect(durableJobMocks.workflowOwnerCancel).not.toHaveBeenCalled();
      expect(managedUsageMocks.finalize).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('never starts provider work when cancellation wins the atomic begin boundary', async () => {
      durableJobMocks.beginSubmission.mockRejectedValueOnce(
        new Error('video provider submission already claimed'),
      );
      durableJobMocks.getByIdempotencyKey
        .mockResolvedValueOnce(null)
        .mockImplementation(async () => ({
          ...durableJobMocks.current,
          cancelRequestedAt: new Date().toISOString(),
        }));

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
        }),
      );

      expect(response.status).toBe(200);
      expect(mockFetch).not.toHaveBeenCalled();
      expect(durableJobMocks.recordProviderTask).not.toHaveBeenCalled();
    });

    it('replays a completed durable job without charging or starting the provider again', async () => {
      const body = {
        prompt: 'a sunset',
        provider: 'runway' as const,
        model: RUNWAY_MODEL_ID,
      };
      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'task-once' }) });
      await POST(makeAuthedRequest(body));
      durableJobMocks.getByIdempotencyKey.mockResolvedValue({
        ...durableJobMocks.current,
        status: 'completed',
        assetId: '11111111-1111-4111-8111-111111111111',
        billingOutcome: 'completed',
        terminalAt: new Date().toISOString(),
      });

      const replay = await POST(makeAuthedRequest(body));

      expect(replay.status).toBe(200);
      expect(await replay.json()).toMatchObject({
        task_id: '11111111-1111-4111-8111-111111111111',
        status: 'completed',
        video_url: '/api/files/11111111-1111-4111-8111-111111111111',
      });
      expect(managedUsageMocks.reserve).toHaveBeenCalledTimes(1);
      expect(durableJobMocks.create).toHaveBeenCalledTimes(1);
      expect(durableJobMocks.beginSubmission).toHaveBeenCalledTimes(1);
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it.each(['failed', 'outcome_unknown'] as const)(
      'replays a terminal %s durable job as failed instead of lying that it is queued',
      async (status) => {
        const body = {
          prompt: 'a sunset',
          provider: 'runway' as const,
          model: RUNWAY_MODEL_ID,
        };
        mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'task-once' }) });
        await POST(makeAuthedRequest(body));
        durableJobMocks.getByIdempotencyKey.mockResolvedValue({
          ...durableJobMocks.current,
          status,
          publicError: 'The provider result could not be delivered.',
          billingOutcome: status === 'failed' ? 'released' : 'outcome_unknown',
          terminalAt: new Date().toISOString(),
        });

        const replay = await POST(makeAuthedRequest(body));

        expect(replay.status).toBe(200);
        expect(await replay.json()).toMatchObject({
          task_id: '11111111-1111-4111-8111-111111111111',
          status: 'failed',
          error: 'The provider result could not be delivered.',
        });
        expect(managedUsageMocks.reserve).toHaveBeenCalledTimes(1);
        expect(mockFetch).toHaveBeenCalledTimes(1);
      },
    );

    it('rejects a changed body under the same video idempotency key before billing or egress', async () => {
      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'task-once' }) });
      await POST(
        makeAuthedRequest({
          prompt: 'a sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
        }),
      );
      durableJobMocks.getByIdempotencyKey.mockResolvedValue(durableJobMocks.current);

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a different request',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
        }),
      );
      const data = await response.json();

      expect(response.status).toBe(409);
      expect(data.error.code).toBe('idempotency_conflict');
      expect(managedUsageMocks.reserve).toHaveBeenCalledTimes(1);
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('recovers the winning durable job when reservation reports an in-progress race', async () => {
      const body = {
        prompt: 'a sunset',
        provider: 'runway' as const,
        model: RUNWAY_MODEL_ID,
      };
      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'winning-task' }) });
      await POST(makeAuthedRequest(body));
      const winner = durableJobMocks.current;

      vi.clearAllMocks();
      durableJobMocks.getByIdempotencyKey.mockResolvedValueOnce(null).mockResolvedValueOnce(winner);
      const { ManagedUsageRequestError } =
        await import('@/lib/services/managed-usage-request-service');
      managedUsageMocks.reserve.mockRejectedValueOnce(
        new ManagedUsageRequestError(
          'An identical request is already in progress.',
          409,
          'idempotency_in_progress',
        ),
      );

      const response = await POST(makeAuthedRequest(body));
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.task_id).toBe('11111111-1111-4111-8111-111111111111');
      expect(durableJobMocks.create).not.toHaveBeenCalled();
      expect(durableJobMocks.beginSubmission).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  describe('Provider-training opt-out', () => {
    it('refuses a chosen video model that may train before reservation or provider egress', async () => {
      trainingMocks.optedOut = true;

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a cinematic sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
        }),
      );

      expect(response.status).toBe(403);
      expect((await response.json()).error).toMatchObject({
        code: 'model_may_train',
        message: expect.stringContaining('Only use models that do not train on your chats'),
      });
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('moves the default off a provider that may train to one that keeps inputs out of training', async () => {
      trainingMocks.optedOut = true;
      trainingMocks.videoSlot = RUNWAY_MODEL_ID;
      mockFetch.mockResolvedValueOnce(googleInteractionAccepted('v1_opted-out'));

      const response = await POST(makeAuthedRequest({ prompt: 'a snowy mountain' }));

      expect(response.status).toBe(200);
      expect((await response.json()).provider).toBe('google');
      const [{ model }] = managedUsageMocks.reserve.mock.calls[0] as [{ model: string }];
      expect(getModelMetadataById(model)?.provider).toBe('google');
    });

    it('answers unavailable, holding nothing, while no model serves the video slot', async () => {
      trainingMocks.videoSlot = null;

      const response = await POST(makeAuthedRequest({ prompt: 'a snowy mountain' }));

      expect(response.status).toBe(503);
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('refuses when no video model keeps inputs out of training', async () => {
      trainingMocks.optedOut = true;
      trainingMocks.videoSlot = RUNWAY_MODEL_ID;
      delete process.env['GOOGLE_API_KEY'];

      const response = await POST(makeAuthedRequest({ prompt: 'a snowy mountain' }));

      expect(response.status).toBe(403);
      expect((await response.json()).error).toMatchObject({
        code: 'no_training_model_available',
      });
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('serves the default that may train for an account that has not opted out', async () => {
      trainingMocks.videoSlot = RUNWAY_MODEL_ID;
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'runway-task-default', status: 'PENDING' }),
      });

      const response = await POST(makeAuthedRequest({ prompt: 'a cinematic sunset' }));

      expect(response.status).toBe(200);
      expect((await response.json()).provider).toBe('runway');
    });
  });

  describe('Success, Runway provider', () => {
    it('fails closed in the release policy before reservation or provider egress', async () => {
      videoReleasePolicyMocks.runwayEnabled = false;

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a cinematic sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
        }),
      );

      expect(response.status).toBe(503);
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(durableJobMocks.admit).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('should return 200 with task_id when Runway task is created', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'runway-task-abc123', status: 'PENDING' }),
      });

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a cinematic sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
        }),
      );
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.task_id).toBe('11111111-1111-4111-8111-111111111111');
      expect(data.status).toBe('queued');
      expect(data.provider).toBe('runway');
      expect(typeof data.estimated_duration_secs).toBe('number');
      expect(managedUsageMocks.reserve).toHaveBeenCalledWith(
        expect.objectContaining({ model: RUNWAY_MODEL_ID, estimatedCostCents: 48 }),
      );
      const [, runwayRequest] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(JSON.parse(String(runwayRequest.body))).toMatchObject({
        model: RUNWAY_API_MODEL_ID,
        ratio: '1280:720',
      });
    });

    it('submits one durable job per requested candidate, each with its own reservation', async () => {
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ id: 'runway-task-c1', status: 'PENDING' }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ id: 'runway-task-c2', status: 'PENDING' }),
        });

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a cinematic sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
          n: 2,
        }),
      );
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.task_ids).toHaveLength(2);
      expect(data.task_id).toBe(data.task_ids[0]);
      expect(durableJobMocks.create).toHaveBeenCalledTimes(2);
      expect(managedUsageMocks.reserve).toHaveBeenCalledTimes(2);

      const reservedKeys = managedUsageMocks.reserve.mock.calls.map(
        (call) => (call[0] as { idempotencyKey: string }).idempotencyKey,
      );
      expect(new Set(reservedKeys).size).toBe(2);
      expect(reservedKeys[1]).toBe(`${reservedKeys[0]}-c2`);
    });

    it('keeps the accepted candidates when a later one cannot be submitted', async () => {
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ id: 'runway-task-c1', status: 'PENDING' }),
        })
        .mockResolvedValueOnce({
          ok: false,
          status: 400,
          statusText: 'Bad Request',
          text: async () => 'rejected',
          json: async () => ({ error: 'rejected' }),
        });

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a cinematic sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
          n: 2,
        }),
      );
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.task_ids).toHaveLength(1);
    });

    it('should include estimated_duration_secs based on video duration', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'runway-task-xyz', status: 'PENDING' }),
      });

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
          duration_secs: 8,
        }),
      );
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.estimated_duration_secs).toBe(140);
    });

    it('uses the canonical Google slot rather than silently falling back to Runway', async () => {
      process.env['GOOGLE_API_KEY'] = 'test-google-key';
      mockFetch.mockResolvedValueOnce(googleInteractionAccepted('v1_google-default-task'));

      const response = await POST(makeAuthedRequest({ prompt: 'a sunset' }));
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.provider).toBe('google');
    });
  });

  describe('Semantic request gate', () => {
    it('refuses a real-person endorsement video before any reservation or provider call', async () => {
      videoRequestScreen.screen.mockResolvedValueOnce({
        allowed: false,
        reason: 'policy',
        refusal: "I can't create this video: it would show a real person endorsing something.",
        categories: ['likeness'],
      } as never);

      const response = await POST(
        makeAuthedRequest({ prompt: 'Taylor Swift endorsing a fictional smartwatch, official ad' }),
      );
      const data = await response.json();

      expect(response.status).toBe(422);
      expect(data.error).toMatchObject({ code: 'content_policy_violation' });
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('fails closed when the safety check cannot run', async () => {
      videoRequestScreen.screen.mockResolvedValueOnce({
        allowed: false,
        reason: 'unavailable',
        refusal: "The video safety check couldn't run.",
      } as never);

      const response = await POST(makeAuthedRequest({ prompt: 'a sunset' }));

      expect(response.status).toBe(503);
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  describe('Saved video model', () => {
    afterEach(() => {
      savedVideoModel.id = null;
    });

    it('runs the model saved in Settings when the request names none', async () => {
      savedVideoModel.id = RUNWAY_MODEL_ID;
      process.env['GOOGLE_API_KEY'] = 'test-google-key';
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'runway-task-saved', status: 'PENDING' }),
      });

      const response = await POST(makeAuthedRequest({ prompt: 'a cinematic sunset' }));
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.provider).toBe('runway');
      expect(managedUsageMocks.reserve).toHaveBeenCalledWith(
        expect.objectContaining({ model: RUNWAY_MODEL_ID }),
      );
    });

    it('lets an explicit pick win over the saved model', async () => {
      savedVideoModel.id = RUNWAY_MODEL_ID;
      process.env['GOOGLE_API_KEY'] = 'test-google-key';
      mockFetch.mockResolvedValueOnce(googleInteractionAccepted('v1_google-explicit'));

      const response = await POST(
        makeAuthedRequest({ prompt: 'a sunset', model: GOOGLE_DEFAULT_MODEL_ID }),
      );

      expect((await response.json()).provider).toBe('google');
    });

    it('falls back to Automatic with a one-line notice when the saved model cannot run', async () => {
      savedVideoModel.id = RUNWAY_MODEL_ID;
      videoReleasePolicyMocks.runwayEnabled = false;
      process.env['GOOGLE_API_KEY'] = 'test-google-key';
      mockFetch.mockResolvedValueOnce(googleInteractionAccepted('v1_google-fallback'));

      const response = await POST(makeAuthedRequest({ prompt: 'a sunset' }));
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.provider).toBe('google');
      expect(data.model_notice).toMatch(/isn't available for this video, so Automatic was used/);
    });
  });

  describe('Success, Google provider', () => {
    beforeEach(() => {
      delete process.env['RUNWAY_API_KEY'];
      process.env['GOOGLE_API_KEY'] = 'test-google-key';
    });

    it('starts a background interaction and reserves the catalog per-second price', async () => {
      mockFetch.mockResolvedValueOnce(googleInteractionAccepted('v1_12345678'));

      const response = await POST(
        makeAuthedRequest({ prompt: 'a snowy mountain', provider: 'google' }),
      );
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.task_id).toBe('11111111-1111-4111-8111-111111111111');
      expect(data.status).toBe('queued');
      expect(data.provider).toBe('google');
      expect(managedUsageMocks.reserve).toHaveBeenCalledWith(
        expect.objectContaining({
          model: GOOGLE_DEFAULT_MODEL_ID,
          estimatedCostCents: googleCatalogCostCents(4),
        }),
      );
      const [url, googleRequest] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/interactions');
      expect(JSON.parse(String(googleRequest.body))).toEqual({
        model: GOOGLE_DEFAULT_MODEL.apiModelId ?? GOOGLE_DEFAULT_MODEL_ID,
        input: 'a snowy mountain',
        response_format: {
          type: 'video',
          aspect_ratio: '16:9',
          resolution: '720p',
          duration: '4s',
        },
        background: true,
      });
      expect(durableJobMocks.recordProviderTask).toHaveBeenCalledWith(
        expect.objectContaining({ providerTaskId: 'v1_12345678' }),
      );
    });

    it('submits through the canonical validated Google API root override', async () => {
      process.env['GOOGLE_BASE_URL'] = 'https://generativelanguage.googleapis.com/regional/v1beta';
      mockFetch.mockResolvedValueOnce(googleInteractionAccepted('v1_override-task'));

      const response = await POST(
        makeAuthedRequest({ prompt: 'a snowy mountain', provider: 'google' }),
      );

      expect(response.status).toBe(200);
      expect(mockFetch).toHaveBeenCalledWith(
        'https://generativelanguage.googleapis.com/regional/v1beta/interactions',
        expect.any(Object),
      );
    });

    it('sends a portrait catalog tuple with its duration', async () => {
      mockFetch.mockResolvedValueOnce(googleInteractionAccepted('v1_portrait-task'));

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a cinematic mountain',
          provider: 'google',
          duration_secs: 10,
          aspect_ratio: '9:16',
        }),
      );

      expect(response.status).toBe(200);
      expect(managedUsageMocks.reserve).toHaveBeenCalledWith(
        expect.objectContaining({ estimatedCostCents: googleCatalogCostCents(10) }),
      );
      const [, googleRequest] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(JSON.parse(String(googleRequest.body))).toMatchObject({
        response_format: { aspect_ratio: '9:16', resolution: '720p', duration: '10s' },
      });
    });

    it('rejects a resolution absent from the catalog tuple before billing or egress', async () => {
      const response = await POST(
        makeAuthedRequest({
          prompt: 'a cinematic mountain',
          provider: 'google',
          duration_secs: 8,
          resolution: '4k',
        }),
      );

      expect(response.status).toBe(400);
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(durableJobMocks.create).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('refuses a resolution the model publishes no price for instead of billing the cheapest', async () => {
      modelCatalogMocks.unpricedResolution = '720p';

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a cinematic mountain',
          provider: 'google',
          duration_secs: 8,
          resolution: '720p',
        }),
      );

      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toMatchObject({
        error: { code: 'video_resolution_unpriced' },
      });
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(durableJobMocks.create).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('rejects a duration the catalog does not list before reservation or provider egress', async () => {
      const response = await POST(
        makeAuthedRequest({ prompt: 'a snowy mountain', provider: 'google', duration_secs: 2 }),
      );

      expect(response.status).toBe(400);
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(durableJobMocks.create).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('refuses silent video because the model adds audio to every clip', async () => {
      const response = await POST(
        makeAuthedRequest({
          prompt: 'a snowy mountain',
          provider: 'google',
          generate_audio: false,
        }),
      );

      expect(response.status).toBe(400);
      expect(managedUsageMocks.reserve).not.toHaveBeenCalled();
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('marks an accepted Google response without an interaction id outcome unknown', async () => {
      mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ status: 'in_progress' }) });

      const response = await POST(
        makeAuthedRequest({ prompt: 'a snowy mountain', provider: 'google' }),
      );

      expect(response.status).toBe(503);
      expect((await response.json()).error.code).toBe('SERVICE_UNAVAILABLE');
      expect(durableJobMocks.markUnknown).toHaveBeenCalledTimes(1);
      expect(durableJobMocks.recordProviderTask).not.toHaveBeenCalled();
    });

    it('rejects a requested model whose catalog provider contradicts the provider field', async () => {
      process.env['RUNWAY_API_KEY'] = 'test-runway-key';

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a snowy mountain',
          provider: 'runway',
          model: GOOGLE_DEFAULT_MODEL_ID,
        }),
      );

      expect(response.status).toBe(400);
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  describe('Provider errors', () => {
    it('should return 401/503 when Runway returns 401', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
        text: async () => 'Unauthorized',
      });

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
        }),
      );
      const data = await response.json();

      expect(response.status).toBe(503);
      expect(data.error.message).toContain('Service temporarily unavailable');
    });

    it('should return 429 when Runway returns 429', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 429,
        statusText: 'Too Many Requests',
        text: async () => 'Too Many Requests',
      });

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
        }),
      );
      const data = await response.json();

      expect(response.status).toBe(429);
      expect(data.error.message).toContain('Video generation rate limit reached');
    });

    it('marks a Runway 5xx outcome unknown because the provider may have accepted it', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        text: async () => 'Internal Server Error',
      });

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
        }),
      );
      const data = await response.json();

      expect(response.status).toBe(503);
      expect(data.error.code).toBe('SERVICE_UNAVAILABLE');
      expect(durableJobMocks.markUnknown).toHaveBeenCalledTimes(1);
      expect(durableJobMocks.failClaimed).not.toHaveBeenCalled();
    });

    it('marks an accepted Runway response without a task ID outcome unknown', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ status: 'PENDING' }), // missing id
      });

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
        }),
      );
      const data = await response.json();

      expect(response.status).toBe(503);
      expect(data.error.code).toBe('SERVICE_UNAVAILABLE');
      expect(durableJobMocks.markUnknown).toHaveBeenCalledTimes(1);
    });

    it('should return 503 when Google returns 401', async () => {
      process.env['GOOGLE_API_KEY'] = 'test-google-key';
      delete process.env['RUNWAY_API_KEY'];

      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
        text: async () => 'Unauthorized',
      });

      const response = await POST(makeAuthedRequest({ prompt: 'a sunset', provider: 'google' }));
      await response.json();

      expect(response.status).toBe(503);
    });

    it('should return 400 when Google flags prompt as unsafe', async () => {
      process.env['GOOGLE_API_KEY'] = 'test-google-key';
      delete process.env['RUNWAY_API_KEY'];

      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 400,
        statusText: 'Bad Request',
        text: async () =>
          JSON.stringify({ error: { message: 'Content safety filters triggered' } }),
      });

      const response = await POST(makeAuthedRequest({ prompt: 'a sunset', provider: 'google' }));
      const data = await response.json();

      expect(response.status).toBe(400);
      expect(data.error.code).toBe('VALIDATION_ERROR');
    });

    it('records a network-lost provider start as outcome unknown without replay', async () => {
      mockFetch.mockRejectedValueOnce(new Error('ECONNREFUSED'));

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
        }),
      );
      await response.json();

      expect(response.status).toBe(503);
      expect(durableJobMocks.markUnknown).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ id: '11111111-1111-4111-8111-111111111111' }),
        expect.any(String),
        undefined,
      );
      expect(durableJobMocks.failClaimed).not.toHaveBeenCalled();
      expect(managedUsageMocks.finalize).not.toHaveBeenCalled();
      expect(mockSettleCreditsDurably).not.toHaveBeenCalled();
    });

    it('recovers a transient task-attachment failure without abandoning the known provider task', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'provider-task-started' }),
      });
      durableJobMocks.recordProviderTask.mockRejectedValueOnce(new Error('database unavailable'));

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
        }),
      );

      expect(response.status).toBe(200);
      expect(mockFetch).toHaveBeenCalledTimes(1);
      await expect(response.json()).resolves.toMatchObject({
        task_id: '11111111-1111-4111-8111-111111111111',
        status: 'queued',
      });
      expect(durableJobMocks.recordProviderTask).toHaveBeenCalledTimes(2);
      expect(durableJobMocks.markUnknown).not.toHaveBeenCalled();
      expect(durableJobMocks.failClaimed).not.toHaveBeenCalled();
      expect(managedUsageMocks.finalize).not.toHaveBeenCalled();
    });

    it('copies a known provider id into durable recovery when every direct DB attach fails', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'provider-task-started' }),
      });
      durableJobMocks.recordProviderTask.mockRejectedValue(new Error('database unavailable'));

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
        }),
      );

      expect(response.status).toBe(200);
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(durableJobMocks.attachmentWorkflowStart).toHaveBeenCalledWith({
        jobId: '11111111-1111-4111-8111-111111111111',
        providerTaskId: 'provider-task-started',
      });
      expect(durableJobMocks.markUnknown).not.toHaveBeenCalled();
    });

    it('records outcome_unknown when neither DB nor Workflow can retain a known provider id', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'provider-task-started' }),
      });
      durableJobMocks.recordProviderTask.mockRejectedValue(new Error('database unavailable'));
      durableJobMocks.attachmentWorkflowStart.mockRejectedValueOnce(
        new Error('Workflow unavailable'),
      );

      const response = await POST(
        makeAuthedRequest({
          prompt: 'a sunset',
          provider: 'runway',
          model: RUNWAY_MODEL_ID,
        }),
      );

      expect(response.status).toBe(503);
      expect(durableJobMocks.markUnknown).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ id: '11111111-1111-4111-8111-111111111111' }),
        expect.any(String),
        'provider-task-started',
      );
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });
  });
});
