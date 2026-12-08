import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BILLING_PLAN_CAPABILITY_TIERS, type ModelMetadata } from '@agiworkforce/types';
type RateLimitModule = typeof import('@/lib/rate-limit');
type CsrfModule = typeof import('@/lib/csrf');
type LoggerModule = typeof import('@/lib/logger');
type ApiAuthModule = typeof import('@/lib/api-auth');
type AdultEligibilityGateModule = typeof import('@/lib/server/adult-eligibility-gate');
type ManagedComputeGateModule = typeof import('@/lib/managed-compute-gate');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');
type CapabilityGateModule = typeof import('@/lib/feature-flags/capability-gate');
type FlagEvaluationServiceModule = typeof import('@/lib/feature-flags/flag-evaluation-service');
type RequestSurfaceModule = typeof import('@/app/api/llm/v1/chat/completions/lib/request-surface');
type VideoGenerationJobsModule = typeof import('@/lib/server/video-generation-jobs');
type ImageGenerationProviderModule =
  typeof import('@/app/api/media/image/lib/image-generation-provider');
type SideCallTrainingPolicyModule = typeof import('@/lib/server/side-call-training-policy');
type RouteGateModule = typeof import('@/lib/server/managed-cloud-routing/route-gate');
type ProviderAdapterServiceModule = typeof import('@/lib/services/provider-adapter-service');
type TierUnitQuotaServiceModule = typeof import('@/lib/services/tier-unit-quota-service');
type OpenrouterVideoProviderServiceModule =
  typeof import('@/lib/services/openrouter-video-provider-service');
type VideoIncidentAlertServiceModule = typeof import('@/lib/services/video-incident-alert-service');

type TypesModule = typeof import('@agiworkforce/types');
type ModerationModule = typeof import('@/lib/moderation');
type ClassifierModule = typeof import('@/lib/moderation/image-request-classifier');
type TelemetryModule = typeof import('@/lib/observability/media-telemetry');
type TrainingModule = typeof import('@/lib/server/provider-training-opt-out');
type UsageModule = typeof import('@/lib/services/managed-usage-request-service');

const FIXTURE_MODEL_ID = 'fixture-image-to-video';

const mocks = vi.hoisted(() => ({
  screen: vi.fn(),
  resolveImageRefBytes: vi.fn(),
  assertTierUnitAllowance: vi.fn(),
  reserveManagedUsageRequest: vi.fn(),
  submitOpenRouterVideo: vi.fn(),
  createVideoGenerationJob: vi.fn(),
  recordMediaSafety: vi.fn(),
  fetch: vi.fn(),
}));

const fixtureModel = vi.hoisted(
  () =>
    ({
      id: 'fixture-image-to-video',
      name: 'Fixture image-to-video',
      provider: 'google',
      modelType: 'video',
      inputModalities: ['text', 'image'],
      imageInput: { maxImagesPerRequest: 4 },
      capabilities: { videoGen: true },
      videoGeneration: { durationSecs: [4], supportsAudio: true },
      videoPerSecondCost: 0.1,
    }) as unknown as ModelMetadata,
);

vi.mock('@agiworkforce/types', async (importOriginal) => {
  const actual = await importOriginal<TypesModule>();
  return {
    ...actual,
    getModelMetadataById: (id: string) =>
      id === FIXTURE_MODEL_ID ? fixtureModel : actual.getModelMetadataById(id),
    isExecutableVideoModel: ((model: ModelMetadata | null | undefined) =>
      model === fixtureModel || actual.isExecutableVideoModel(model)) as never,
    resolveVideoGenerationOutputSize: (model: ModelMetadata, ...rest: unknown[]) =>
      model === fixtureModel
        ? {}
        : (actual.resolveVideoGenerationOutputSize as (...args: unknown[]) => unknown)(
            model,
            ...rest,
          ),
  };
});
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ApiAuthModule>()),
  getClerkAuthUser: vi.fn(async () => ({ userId: 'user-1' })),
}));
vi.mock('@/lib/server/adult-eligibility-gate', async (importOriginal) => ({
  ...(await importOriginal<AdultEligibilityGateModule>()),
  buildAdultEligibilityGateResponse: vi.fn(async () => null),
}));
vi.mock('@/lib/managed-compute-gate', async (importOriginal) => ({
  ...(await importOriginal<ManagedComputeGateModule>()),
  buildManagedComputeGateResponse: vi.fn(() => null),
  buildOrganizationPolicyGateResponse: vi.fn(async () => null),
  buildSpendLimitGateResponse: vi.fn(async () => null),
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    db: { query: vi.fn(async () => []) },
    userId: 'user-1',
    organizationId: null,
  })),
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementResolutionModule>()),
  resolveEntitlementBundle: vi.fn(async () => ({
    subscription: null,
    plan: BILLING_PLAN_CAPABILITY_TIERS.video_generation[0],
  })),
}));
vi.mock('@/lib/feature-flags/capability-gate', async (importOriginal) => ({
  ...(await importOriginal<CapabilityGateModule>()),
  assertCapabilityAvailable: vi.fn(async () => undefined),
}));
vi.mock('@/lib/feature-flags/flag-evaluation-service', async (importOriginal) => ({
  ...(await importOriginal<FlagEvaluationServiceModule>()),
  buildFlagSubject: vi.fn(() => ({})),
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/request-surface', async (importOriginal) => ({
  ...(await importOriginal<RequestSurfaceModule>()),
  authenticatedRequestSurface: vi.fn(() => 'web'),
}));
vi.mock('@/lib/server/video-generation-jobs', async (importOriginal) => ({
  ...(await importOriginal<VideoGenerationJobsModule>()),
  getVideoGenerationJobByIdempotencyKey: vi.fn(async () => null),
  createVideoGenerationJob: mocks.createVideoGenerationJob,
  acquireVideoGenerationAdmission: vi.fn(),
  beginVideoProviderSubmission: vi.fn(),
  failVideoGenerationBeforeProviderStart: vi.fn(),
  recordVideoProviderTask: vi.fn(),
  releaseVideoGenerationAdmission: vi.fn(),
}));
vi.mock('@/lib/moderation', async (importOriginal) => ({
  ...(await importOriginal<ModerationModule>()),
  matchDenylistedUpload: vi.fn(() => ({ matched: false, sha256: '0'.repeat(64) })),
  inspectImageBytes: vi.fn(() => ({ valid: true, format: 'image/png' })),
}));
vi.mock('@/lib/moderation/image-request-classifier', async (importOriginal) => ({
  ...(await importOriginal<ClassifierModule>()),
  screenImageRequest: mocks.screen,
}));
vi.mock('@/lib/observability/media-telemetry', async (importOriginal) => ({
  ...(await importOriginal<TelemetryModule>()),
  recordMediaSafety: mocks.recordMediaSafety,
}));
vi.mock('@/app/api/media/image/lib/image-generation-provider', async (importOriginal) => ({
  ...(await importOriginal<ImageGenerationProviderModule>()),
  resolveImageRefBytes: mocks.resolveImageRefBytes,
}));
vi.mock('@/lib/server/side-call-training-policy', async (importOriginal) => ({
  ...(await importOriginal<SideCallTrainingPolicyModule>()),
  sideCallTrainingOptOut: vi.fn(async () => false),
}));
vi.mock('@/lib/server/provider-training-opt-out', async (importOriginal) => ({
  ...(await importOriginal<TrainingModule>()),
  modelKeepsInputsOutOfTraining: vi.fn(() => true),
}));
vi.mock('@/lib/server/managed-cloud-routing/route-gate', async (importOriginal) => ({
  ...(await importOriginal<RouteGateModule>()),
  buildManagedRouteGateResponse: vi.fn(async () => null),
}));
vi.mock('@/lib/server/video-provider-release-policy', () => ({
  isVideoProviderReleaseEnabled: vi.fn(() => true),
}));
vi.mock('@/lib/services/provider-adapter-service', async (importOriginal) => ({
  ...(await importOriginal<ProviderAdapterServiceModule>()),
  hasServerProviderKey: vi.fn(() => true),
  resolveServerProviderCredentials: vi.fn(),
}));
vi.mock('@/lib/services/tier-unit-quota-service', async (importOriginal) => ({
  ...(await importOriginal<TierUnitQuotaServiceModule>()),
  assertTierUnitAllowance: mocks.assertTierUnitAllowance,
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<UsageModule>()),
  reserveManagedUsageRequest: mocks.reserveManagedUsageRequest,
}));
vi.mock('@/lib/services/openrouter-video-provider-service', async (importOriginal) => ({
  ...(await importOriginal<OpenrouterVideoProviderServiceModule>()),
  OpenRouterVideoSubmissionError: class extends Error {},
  OpenRouterVideoSubmissionOutcomeUnknownError: class extends Error {},
  submitOpenRouterVideo: mocks.submitOpenRouterVideo,
}));
vi.mock('@/lib/workflows/start-video-generation-workflow', () => ({
  startVideoGenerationWorkflowExecution: vi.fn(),
  startVideoGenerationWorkflowOwner: vi.fn(),
  startVideoProviderTaskAttachmentRecovery: vi.fn(),
}));
vi.mock('@/lib/services/video-incident-alert-service', async (importOriginal) => ({
  ...(await importOriginal<VideoIncidentAlertServiceModule>()),
  deliverPendingVideoIncidentAlert: vi.fn(),
  deliverVideoSettlementIncidentByReservation: vi.fn(),
}));

const { POST } = await import('./route');
const { CLASSIFIER_MAX_IMAGE_BYTES } = await import('@/lib/moderation/image-request-classifier');
const { ManagedUsageRequestError } = await import('@/lib/services/managed-usage-request-service');

const FRAME = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
const SECOND = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 5, 6, 7, 8]);

function videoRequest(body: Record<string, unknown>): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/media/video/generate', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'Idempotency-Key': 'agi.media.web.video.fixture-operation-1',
    },
    body: JSON.stringify({
      prompt:
        'The man lifts a can of soda, smiles at the camera and says it is the only one he trusts',
      model: FIXTURE_MODEL_ID,
      ...body,
    }),
  });
}

function policyRefusal() {
  return {
    allowed: false,
    reason: 'policy',
    refusal: 'refused for likeness',
    categories: ['likeness'],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', mocks.fetch);
  mocks.resolveImageRefBytes.mockImplementation(async (ref: { b64_json?: string }) =>
    ref.b64_json === 'second' ? SECOND : FRAME,
  );
  mocks.screen.mockResolvedValue({ allowed: true, classifierModel: 'fixture-classifier' });
  mocks.assertTierUnitAllowance.mockRejectedValue(
    new ManagedUsageRequestError('Stop after the screen.', 402, 'quota_exhausted'),
  );
});

describe('POST /api/media/video/generate input image screening', () => {
  it('shows the first-frame photo to the request classifier and stops before any reservation when it refuses', async () => {
    mocks.screen.mockResolvedValueOnce(policyRefusal());

    const response = await POST(videoRequest({ first_frame_image: { b64_json: 'frame' } }));

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: { code: 'content_policy_violation' } });
    expect(mocks.screen).toHaveBeenCalledOnce();
    expect(mocks.screen).toHaveBeenCalledWith(
      expect.objectContaining({
        media: 'video',
        images: [{ bytes: FRAME, mimeType: 'image/png' }],
      }),
    );
    expect(mocks.assertTierUnitAllowance).not.toHaveBeenCalled();
    expect(mocks.reserveManagedUsageRequest).not.toHaveBeenCalled();
    expect(mocks.createVideoGenerationJob).not.toHaveBeenCalled();
    expect(mocks.submitOpenRouterVideo).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('shows every reference photo to the classifier', async () => {
    mocks.screen.mockResolvedValueOnce(policyRefusal());

    const response = await POST(
      videoRequest({ reference_images: [{ b64_json: 'frame' }, { b64_json: 'second' }] }),
    );

    expect(response.status).toBe(422);
    expect(mocks.screen).toHaveBeenCalledWith(
      expect.objectContaining({
        images: [
          { bytes: FRAME, mimeType: 'image/png' },
          { bytes: SECOND, mimeType: 'image/png' },
        ],
      }),
    );
    expect(mocks.assertTierUnitAllowance).not.toHaveBeenCalled();
  });

  it('screens an admitted photo before the plan allowance is consulted', async () => {
    const response = await POST(videoRequest({ first_frame_image: { b64_json: 'frame' } }));

    expect(response.status).toBe(402);
    expect(mocks.screen).toHaveBeenCalledOnce();
    expect(mocks.screen.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.assertTierUnitAllowance.mock.invocationCallOrder[0]!,
    );
  });

  it('refuses the request when the classifier cannot run, rather than sending the photo on', async () => {
    mocks.screen.mockResolvedValueOnce({
      allowed: false,
      reason: 'unavailable',
      refusal: 'check unavailable',
    });

    const response = await POST(videoRequest({ first_frame_image: { b64_json: 'frame' } }));

    expect(response.status).toBe(503);
    expect(mocks.assertTierUnitAllowance).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('refuses an input photo larger than the classifier reads, without screening or reserving', async () => {
    mocks.resolveImageRefBytes.mockResolvedValueOnce(
      new Uint8Array(CLASSIFIER_MAX_IMAGE_BYTES + 1),
    );

    const response = await POST(videoRequest({ first_frame_image: { b64_json: 'frame' } }));

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      error: { code: 'input_image_too_large', param: 'first_frame_image' },
    });
    expect(mocks.screen).not.toHaveBeenCalled();
    expect(mocks.assertTierUnitAllowance).not.toHaveBeenCalled();
  });

  it('still screens a prompt with no input images, with no images attached', async () => {
    await POST(videoRequest({}));

    expect(mocks.screen).toHaveBeenCalledOnce();
    expect(mocks.screen.mock.calls[0]![0]).not.toHaveProperty('images');
  });
});
