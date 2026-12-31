import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const connectorRelease = vi.hoisted(() => ({ released: true }));
vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<TypesModule>()),
  connectorsReleased: () => connectorRelease.released,
}));

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  sourceHoldsGoogleUserData: vi.fn(),
  requireCsrfToken: vi.fn(),
  withRateLimit: vi.fn(),
  getUserScopedDb: vi.fn(),
  assertAccountActive: vi.fn(),
  readRunnableArtifact: vi.fn(),
  selectArtifactRuntimeRoute: vi.fn(),
  buildArtifactConnectorPlan: vi.fn(),
  completeArtifactPrompt: vi.fn(),
  evaluateActiveWorkspacePolicy: vi.fn(),
  resolveEntitlementBundle: vi.fn(),
  evaluateManagedComputeAccess: vi.fn(),
  buildManagedComputeAccessGateResponse: vi.fn(),
  moderateManagedPrompt: vi.fn(),
  enforceManagedContentSafetyPreference: vi.fn(),
  applySecretHandlingToTexts: vi.fn(),
  buildModelPolicyGateResponse: vi.fn(),
  buildProviderEgressGateResponse: vi.fn(),
  allowsConnectors: vi.fn(),
  usesConnectors: vi.fn(),
  adultEligibility: vi.fn(),
  termsStanding: vi.fn(),
  acquireTurnSlot: vi.fn(),
  releaseTurnSlot: vi.fn(),
  db: { query: vi.fn() },
}));

vi.mock('@/lib/connectors/google-user-data-runs', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  publishedArtifactSourceHoldsGoogleUserData: mocks.sourceHoldsGoogleUserData,
}));
vi.mock('@/lib/server/adult-eligibility', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readAdultEligibilityState: mocks.adultEligibility,
}));
vi.mock('@/lib/server/terms', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readTermsStanding: mocks.termsStanding,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getNeonDb: () => ({ service: true }),
}));
vi.mock('@/lib/logger', () => ({
  PINO_LEVELS: vi.fn(),
  loggerOptions: vi.fn(),
  resolveLogLevel: vi.fn(),
  shouldUsePrettyLogTransport: vi.fn(),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/csrf', () => ({
  generateCsrfToken: vi.fn(),
  getOrCreateAnonSession: vi.fn(),
  getSessionIdFromRequest: vi.fn(),
  isBearerTokenValid: vi.fn(),
  readCookie: vi.fn(),
  resetCsrfCache: vi.fn(),
  validateCsrfFromRequest: vi.fn(),
  verifyCsrfToken: vi.fn(),
  requireCsrfToken: mocks.requireCsrfToken,
}));
vi.mock('@/lib/rate-limit', () => ({
  REDIS_OUTAGE_POLICY_ENV: 'AGI_RATE_LIMIT_REDIS_OUTAGE_POLICY',
  acquireManagedTurnSlot: mocks.acquireTurnSlot,
  checkRateLimit: vi.fn(),
  clientIpRateLimitIdentifier: vi.fn(),
  getClientIpForRateLimit: vi.fn(),
  isSharedStoreQuotaExhausted: vi.fn(),
  rateLimitConfigs: vi.fn(),
  readManagedTurnSlots: vi.fn(),
  resolveRedisOutagePolicy: vi.fn(),
  resolveTierRateLimit: vi.fn(),
  withRateLimitHandler: vi.fn(),
  withRateLimit: mocks.withRateLimit,
}));
vi.mock('@/lib/server/rls-db', async () => ({
  ...(await vi.importActual<RlsDbModule>('@/lib/server/rls-db')),

  ACTIVE_ORG_HEADER: vi.fn(),
  getCurrentUserRlsDb: vi.fn(),
  getVerifiedBearerUserScopedDb: vi.fn(),
  getUserScopedDb: mocks.getUserScopedDb,
}));
vi.mock('@/lib/api-auth', async () => ({
  ...(await vi.importActual<ApiAuthModule>('@/lib/api-auth')),

  getClerkAuthUser: vi.fn(),
  getClerkAuthorizedParties: vi.fn(),
  getOptionalAuthUser: vi.fn(),
  getSuspendedAccountUser: vi.fn(),
  isAccountUnavailableError: vi.fn(),
  assertAccountActive: mocks.assertAccountActive,
}));
vi.mock('@/lib/services/artifact-runtime-service', async (importOriginal) => ({
  ...(await importOriginal<ArtifactRuntimeServiceModule>()),
  deleteArtifactStorageValue: vi.fn(),
  describeArtifactConnectors: vi.fn(),
  listArtifactStorageKeys: vi.fn(),
  readArtifactStorageValue: vi.fn(),
  writeArtifactStorageValue: vi.fn(),
  ArtifactRuntimeRouteUnavailableError: class ArtifactRuntimeRouteUnavailableError extends Error {},
  ArtifactRuntimeGoogleUserDataRouteError: class ArtifactRuntimeGoogleUserDataRouteError extends Error {},
  readRunnableArtifact: mocks.readRunnableArtifact,
  selectArtifactRuntimeRoute: mocks.selectArtifactRuntimeRoute,
  buildArtifactConnectorPlan: mocks.buildArtifactConnectorPlan,
  completeArtifactPrompt: mocks.completeArtifactPrompt,
}));
vi.mock('@/lib/services/published-artifact-service', async (importOriginal) => ({
  ...(await importOriginal<PublishedArtifactServiceModule>()),
  MAX_CONTENT_CHARS: 1_000_000,
  MAX_PUBLISHED_PER_USER: vi.fn(),
  PUBLISHABLE_KINDS: vi.fn(),
  PUBLISHED_ARTIFACT_VISIBILITIES: vi.fn(),
  PublishedArtifactOwnershipError: class PublishedArtifactOwnershipError extends Error {},
  PublishedArtifactQuotaError: class PublishedArtifactQuotaError extends Error {},
  PublishedArtifactValidationError: class PublishedArtifactValidationError extends Error {},
  buildPublishedArtifactUrl: vi.fn(),
  getPublishedArtifactByToken: vi.fn(),
  isPublishableKind: vi.fn(),
  isPublishedArtifactVisibility: vi.fn(),
  listPublishedArtifactVersions: vi.fn(),
  listPublishedArtifacts: vi.fn(),
  mintPublishToken: vi.fn(),
  publishArtifactRecord: vi.fn(),
  readPublishedArtifactVersion: vi.fn(),
  recordPublishedVersion: vi.fn(),
  requiresSandboxedRender: vi.fn(),
  renamePublishedArtifact: vi.fn(),
  unpublishArtifactRecord: vi.fn(),
  unpublishArtifactsForConversations: vi.fn(),
  PUBLISHED_TOKEN_REGEX: /^[A-Za-z0-9_-]{24}$/,
  CONNECTOR_ARTIFACT_PUBLIC_SHARE_MESSAGE:
    "This artifact uses connected apps, so it can't be shared publicly. Share it with your workspace or invited people.",
  publishedArtifactAllowsConnectors: mocks.allowsConnectors,
  publishedArtifactUsesConnectors: mocks.usesConnectors,
}));
vi.mock('@/lib/services/organization-policy-gate', async (importOriginal) => ({
  ...(await importOriginal<OrganizationPolicyGateModule>()),
  diagnoseMemberPolicy: vi.fn(),
  readOrganizationIpAllowList: vi.fn(),
  resolveEffectiveWorkspaceControls: vi.fn(),
  resolveIpAllowListPolicy: vi.fn(),
  resolveMfaPolicy: vi.fn(),
  resolveSecretHandlingPolicy: vi.fn(),
  evaluateActiveWorkspacePolicy: mocks.evaluateActiveWorkspacePolicy,
  evaluateWorkspacePolicyFor: vi.fn(),
}));
vi.mock('@/lib/services/entitlement-resolution', () => ({
  ensureSeatMemberCreditAccount: vi.fn(),
  isSeatBearingBillingPlan: vi.fn(),
  resolveEffectiveSubscription: vi.fn(),
  resolveEntitledPlanTier: vi.fn(),
  resolveEntitlementBundle: mocks.resolveEntitlementBundle,
}));
vi.mock('@/lib/services/managed-compute-access', () => ({
  evaluateManagedComputeSubscriptionAccess: vi.fn(),
  evaluateManagedComputeWorkspaceAccess: vi.fn(),
  scopedRequestForOrganization: vi.fn(),
  evaluateManagedComputeAccess: mocks.evaluateManagedComputeAccess,
  buildManagedComputeAccessGateResponse: mocks.buildManagedComputeAccessGateResponse,
}));
// The viewer's connector consent has its own tests; these cases start past it.
vi.mock('@/lib/services/artifact-connector-gate', () => ({
  artifactConnectorsGateResponse: vi.fn(async () => null),
}));
vi.mock('@/lib/moderation', () => ({
  GENERATED_OUTPUT_REFUSAL: vi.fn(),
  GeneratedMediaModeration: vi.fn(),
  ImageStructureRejection: vi.fn(),
  OutputModerationReason: vi.fn(),
  PLATFORM_POLICY_REFUSAL:
    'This request was refused because it violates the AGI Workforce usage policy. No model request was sent.',
  UPLOADED_IMAGE_REFUSAL: vi.fn(),
  inspectImageBytes: vi.fn(),
  matchDenylistedUpload: vi.fn(),
  moderateGeneratedMedia: vi.fn(),
  moderateUploadedImage: vi.fn(),
  recordGeneratedMediaProviderRefusal: vi.fn(),
  recordModerationEvent: vi.fn(),
  moderateManagedPrompt: mocks.moderateManagedPrompt,
}));
vi.mock('@/lib/services/managed-content-safety-service', () => ({
  ManagedContentSafetyPolicyError: class ManagedContentSafetyPolicyError extends Error {},
  REDUCED_SENSITIVE_CONTENT_WEB_REFUSAL:
    'This content is unavailable while Reduce sensitive content is on. You can change this in Settings > Privacy > Safety.',
  loadManagedContentSafetyPreference: vi.fn(),
  enforceManagedContentSafetyPreference: mocks.enforceManagedContentSafetyPreference,
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ManagedUsageRequestServiceModule>()),
  MANAGED_CHAT_CONTRACT_VERSION: vi.fn(),
  TOP_UP_HREF: '/settings/billing',
  UPGRADE_HREF: '/pricing',
  USAGE_HREF: '/settings/usage',
  createManagedUsageErrorBody: vi.fn(),
  estimateMicrousdOf: vi.fn(),
  finalizeManagedUsageRequest: vi.fn(),
  fingerprintManagedUsageRequest: vi.fn(),
  getServedRouteFromUsage: vi.fn(),
  markManagedUsageClientDelivered: vi.fn(),
  markManagedUsageProviderStarted: vi.fn(),
  parseManagedUsageIdempotencyKey: vi.fn(),
  coverManagedUsageStep: vi.fn(),
  reserveManagedUsageRequest: vi.fn(),
  resolveManagedQuotaRecovery: vi.fn(),
  ManagedUsageRequestError: class ManagedUsageRequestError extends Error {
    constructor(
      message: string,
      readonly status: number,
      readonly code: string,
    ) {
      super(message);
    }
  },
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/secret-handling-gate', () => ({
  applySecretHandlingToRequest: vi.fn(),
  buildSecretRedactionNotice: vi.fn(),
  applySecretHandlingToTexts: mocks.applySecretHandlingToTexts,
}));
vi.mock('@/lib/managed-compute-gate', () => ({
  MANAGED_COMPUTE_BETA_HEADER: 'x-agi-managed-compute-beta',
  MANAGED_COMPUTE_ORG_HEADER: vi.fn(),
  MANAGED_COMPUTE_PRIVATE_BETA_ENV: 'AGI_MANAGED_COMPUTE_PRIVATE_BETA',
  buildExternalSharingGateResponse: vi.fn(),
  buildManagedComputeGateResponse: vi.fn(),
  buildOrganizationPolicyGateResponse: vi.fn(),
  buildSpendLimitGateResponse: vi.fn(),
  buildWorkspaceFeatureGateResponse: vi.fn(),
  isManagedComputePrivateBetaEnabled: vi.fn(),
  resolveWorkspaceControlsForRequest: vi.fn(),
  buildModelPolicyGateResponse: mocks.buildModelPolicyGateResponse,
  buildProviderEgressGateResponse: mocks.buildProviderEgressGateResponse,
}));

import { createError } from '@/lib/errors';
import { ArtifactRuntimeRouteUnavailableError } from '@/lib/services/artifact-runtime-service';
import { ManagedUsageRequestError } from '@/lib/services/managed-usage-request-service';
import { POST } from '../route';
type RlsDbModule = typeof import('@/lib/server/rls-db');
type ApiAuthModule = typeof import('@/lib/api-auth');

type ArtifactRuntimeServiceModule = typeof import('@/lib/services/artifact-runtime-service');
type PublishedArtifactServiceModule = typeof import('@/lib/services/published-artifact-service');
type OrganizationPolicyGateModule = typeof import('@/lib/services/organization-policy-gate');
type ManagedUsageRequestServiceModule =
  typeof import('@/lib/services/managed-usage-request-service');

type TypesModule = typeof import('@agiworkforce/types');

const TOKEN = 'Abcdefghijklmnopqrstuv_1';
const ARTIFACT = { ownerUserId: 'owner-9', publishedArtifactId: 'published-1' };
const ROUTE = { provider: 'anthropic', modelKey: 'claude-fast' };

function call(body: unknown, token = TOKEN) {
  return POST(
    new NextRequest(`http://localhost/api/artifacts/runtime/${token}/complete`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ token }) },
  );
}

async function errorCode(response: Response): Promise<string> {
  return ((await response.json()) as { error: { code: string } }).error.code;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('AGI_ARTIFACT_AI_ENABLED', '1');
  mocks.releaseTurnSlot.mockResolvedValue(undefined);
  mocks.acquireTurnSlot.mockResolvedValue({
    admitted: true,
    limit: 3,
    active: 1,
    slot: { release: mocks.releaseTurnSlot },
  });
  mocks.requireCsrfToken.mockResolvedValue(null);
  mocks.withRateLimit.mockResolvedValue(null);
  mocks.getUserScopedDb.mockResolvedValue({
    db: mocks.db,
    userId: 'user-1',
    organizationId: 'org-1',
  });
  mocks.assertAccountActive.mockResolvedValue(undefined);
  mocks.adultEligibility.mockResolvedValue('confirmed');
  mocks.termsStanding.mockResolvedValue({ kind: 'current' });
  mocks.readRunnableArtifact.mockResolvedValue(ARTIFACT);
  mocks.sourceHoldsGoogleUserData.mockResolvedValue(false);
  mocks.evaluateActiveWorkspacePolicy.mockResolvedValue({ allowed: true });
  mocks.resolveEntitlementBundle.mockResolvedValue({
    plan: 'premium',
    subscription: { tier: 'premium' },
  });
  mocks.evaluateManagedComputeAccess.mockResolvedValue({ allowed: true });
  mocks.buildManagedComputeAccessGateResponse.mockReturnValue(null);
  mocks.moderateManagedPrompt.mockReturnValue({ allowed: true });
  mocks.enforceManagedContentSafetyPreference.mockResolvedValue({ allowed: true });
  mocks.applySecretHandlingToTexts.mockResolvedValue({ action: 'allowed', texts: ['Summarize'] });
  mocks.selectArtifactRuntimeRoute.mockResolvedValue(ROUTE);
  mocks.buildModelPolicyGateResponse.mockResolvedValue(null);
  mocks.buildProviderEgressGateResponse.mockResolvedValue(null);
  mocks.buildArtifactConnectorPlan.mockResolvedValue({ unusable: [] });
  mocks.completeArtifactPrompt.mockResolvedValue('A short summary');
  mocks.allowsConnectors.mockResolvedValue(true);
  mocks.usesConnectors.mockResolvedValue(true);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('POST /api/artifacts/runtime/[token]/complete while AI in apps is switched off', () => {
  it.each([undefined, '0', 'false', 'off', 'enabled'])(
    'refuses with the switch set to %s before any gate or billing',
    async (value) => {
      vi.stubEnv('AGI_ARTIFACT_AI_ENABLED', value);

      const response = await call({ prompt: 'Summarize' });

      expect(response.status).toBe(403);
      expect(await errorCode(response)).toBe('artifact_ai_off');
      expect(mocks.evaluateActiveWorkspacePolicy).not.toHaveBeenCalled();
      expect(mocks.acquireTurnSlot).not.toHaveBeenCalled();
      expect(mocks.completeArtifactPrompt).not.toHaveBeenCalled();
    },
  );
});

describe('POST /api/artifacts/runtime/[token]/complete before the account may use Cloud', () => {
  it.each([
    ['confirmation_required', 'age_confirmation_required'],
    ['ineligible', 'age_ineligible'],
  ])('refuses an account whose age decision is %s', async (state, code) => {
    mocks.adultEligibility.mockResolvedValue(state);

    const response = await call({ prompt: 'Summarize' });

    expect(response.status).toBe(403);
    expect(await errorCode(response)).toBe(code);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(mocks.completeArtifactPrompt).not.toHaveBeenCalled();
  });

  it('refuses an account that has not accepted the terms', async () => {
    mocks.termsStanding.mockResolvedValue({ kind: 'required', reason: 'never_accepted' });

    const response = await call({ prompt: 'Summarize' });

    expect(response.status).toBe(403);
    expect(await errorCode(response)).toBe('terms_acceptance_required');
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(mocks.completeArtifactPrompt).not.toHaveBeenCalled();
  });
});

describe('POST /api/artifacts/runtime/[token]/complete concurrency', () => {
  it('takes a turn slot that refuses on any limiter outage, and releases it after the call', async () => {
    const response = await call({ prompt: 'Summarize' });

    expect(response.status).toBe(200);
    expect(mocks.acquireTurnSlot).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', planTier: 'premium', outage: 'refuse' }),
    );
    expect(mocks.releaseTurnSlot).toHaveBeenCalledOnce();
  });

  it('refuses without calling a model when the limiter cannot answer', async () => {
    mocks.acquireTurnSlot.mockResolvedValue({
      admitted: false,
      limit: 3,
      active: 0,
      slot: null,
      denial: 'limiter-unavailable',
    });

    const response = await call({ prompt: 'Summarize' });

    expect(response.status).toBe(503);
    expect(await errorCode(response)).toBe('concurrency_limiter_unavailable');
    expect(mocks.completeArtifactPrompt).not.toHaveBeenCalled();
  });

  it('refuses at the plan concurrency ceiling without calling a model', async () => {
    mocks.acquireTurnSlot.mockResolvedValue({
      admitted: false,
      limit: 3,
      active: 3,
      slot: null,
      denial: 'ceiling-reached',
    });

    const response = await call({ prompt: 'Summarize' });

    expect(response.status).toBe(429);
    expect(await errorCode(response)).toBe('concurrent_turn_limit_reached');
    expect(mocks.completeArtifactPrompt).not.toHaveBeenCalled();
  });

  it('releases the slot when the completion fails', async () => {
    mocks.completeArtifactPrompt.mockRejectedValue(
      new ManagedUsageRequestError('limit', 429, 'artifact_runtime_limit_reached'),
    );

    const response = await call({ prompt: 'Summarize' });

    expect(response.status).toBe(429);
    expect(await errorCode(response)).toBe('artifact_runtime_limit_reached');
    expect(mocks.releaseTurnSlot).toHaveBeenCalledOnce();
  });
});

describe('POST /api/artifacts/runtime/[token]/complete with connected apps the publisher never bound', () => {
  it('refuses a viewer’s connected apps before any gate or billing', async () => {
    mocks.usesConnectors.mockResolvedValue(false);

    const response = await call({ prompt: 'Summarize', connectors: ['linear'] });

    expect(response.status).toBe(403);
    expect(await errorCode(response)).toBe('connectors_not_declared');
    expect(mocks.usesConnectors).toHaveBeenCalledWith(mocks.db, ARTIFACT.publishedArtifactId);
    expect(mocks.completeArtifactPrompt).not.toHaveBeenCalled();
  });

  it('still answers a request that names no connected apps', async () => {
    mocks.usesConnectors.mockResolvedValue(false);

    const response = await call({ prompt: 'Summarize' });

    expect(response.status).toBe(200);
    expect(mocks.usesConnectors).not.toHaveBeenCalled();
  });
});

describe('POST /api/artifacts/runtime/[token]/complete billing identity', () => {
  it('bills the signed-in viewer for a published app and never its publisher', async () => {
    const response = await call({ prompt: 'Summarize' });

    expect(response.status).toBe(200);
    const billed = mocks.completeArtifactPrompt.mock.calls[0]![0] as Record<string, unknown>;
    expect(billed['userId']).toBe('user-1');
    expect(JSON.stringify(billed)).not.toContain(ARTIFACT.ownerUserId);
    expect(mocks.acquireTurnSlot).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1' }),
    );
  });

  it('reads the operator switches for the viewer this request came from (S-F57)', async () => {
    const response = await call({ prompt: 'Summarize' });

    expect(response.status).toBe(200);
    const billed = mocks.completeArtifactPrompt.mock.calls[0]![0] as Record<string, unknown>;
    expect(billed['killSwitchSubject']).toMatchObject({
      userId: 'user-1',
      workspaceId: 'org-1',
      plan: 'premium',
    });
  });

  it('reads nothing and bills no one for a signed-out visitor', async () => {
    mocks.getUserScopedDb.mockRejectedValue(createError.unauthorized());

    const response = await call({ prompt: 'Summarize' });

    expect(response.status).toBe(401);
    expect(mocks.readRunnableArtifact).not.toHaveBeenCalled();
    expect(mocks.acquireTurnSlot).not.toHaveBeenCalled();
    expect(mocks.completeArtifactPrompt).not.toHaveBeenCalled();
  });
});

describe('POST /api/artifacts/runtime/[token]/complete', () => {
  it('answers 404 for a malformed token before any auth', async () => {
    const response = await call({ prompt: 'Summarize' }, 'bad');

    expect(response.status).toBe(404);
    expect(await errorCode(response)).toBe('artifact_not_found');
    expect(mocks.getUserScopedDb).not.toHaveBeenCalled();
  });

  it('returns the CSRF refusal', async () => {
    mocks.requireCsrfToken.mockResolvedValue(new Response(null, { status: 403 }));

    const response = await call({ prompt: 'Summarize' });

    expect(response.status).toBe(403);
    expect(mocks.getUserScopedDb).not.toHaveBeenCalled();
  });

  it('rejects a signed-out caller with 401', async () => {
    mocks.getUserScopedDb.mockRejectedValue(createError.unauthorized());

    const response = await call({ prompt: 'Summarize' });

    expect(response.status).toBe(401);
    expect(mocks.completeArtifactPrompt).not.toHaveBeenCalled();
  });

  it('rate limits per user', async () => {
    mocks.withRateLimit.mockResolvedValue(new Response(null, { status: 429 }));

    const response = await call({ prompt: 'Summarize' });

    expect(response.status).toBe(429);
    expect(mocks.withRateLimit).toHaveBeenCalledWith(
      expect.anything(),
      'llm-completion',
      'user:user-1',
    );
  });

  it('rejects an empty prompt', async () => {
    const response = await call({ prompt: '' });

    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe('invalid_prompt');
    expect(mocks.readRunnableArtifact).not.toHaveBeenCalled();
  });

  it('answers 404 when the app is no longer runnable', async () => {
    mocks.readRunnableArtifact.mockResolvedValue(null);

    const response = await call({ prompt: 'Summarize' });

    expect(response.status).toBe(404);
  });

  it('refuses when the workspace privacy policy forbids managed AI', async () => {
    mocks.evaluateActiveWorkspacePolicy.mockResolvedValue({
      allowed: false,
      code: 'privacy_mode_local_only',
      reason: 'Local only',
    });

    const response = await call({ prompt: 'Summarize' });

    expect(response.status).toBe(403);
    expect(await errorCode(response)).toBe('privacy_mode_local_only');
    expect(mocks.completeArtifactPrompt).not.toHaveBeenCalled();
  });

  it('returns the plan gate answer when managed compute is not available', async () => {
    mocks.buildManagedComputeAccessGateResponse.mockReturnValue(
      new Response(null, { status: 402 }),
    );

    const response = await call({ prompt: 'Summarize' });

    expect(response.status).toBe(402);
    expect(mocks.completeArtifactPrompt).not.toHaveBeenCalled();
  });

  it('refuses a prompt that fails moderation', async () => {
    mocks.moderateManagedPrompt.mockReturnValue({ allowed: false, refusal: 'Not allowed' });

    const response = await call({ prompt: 'Summarize' });

    expect(response.status).toBe(422);
    expect(await errorCode(response)).toBe('content_policy_violation');
  });

  it('fails closed when the content safety preference cannot be read', async () => {
    mocks.enforceManagedContentSafetyPreference.mockRejectedValue(new Error('db down'));

    const response = await call({ prompt: 'Summarize' });

    expect(response.status).toBe(503);
    expect(await errorCode(response)).toBe('content_safety_preference_unavailable');
    expect(mocks.completeArtifactPrompt).not.toHaveBeenCalled();
  });

  it('blocks a prompt carrying credentials', async () => {
    mocks.applySecretHandlingToTexts.mockResolvedValue({ action: 'blocked', texts: [] });

    const response = await call({ prompt: 'Summarize' });

    expect(response.status).toBe(403);
    expect(await errorCode(response)).toBe('secrets_blocked');
  });

  it('answers 503 when no model route is available', async () => {
    mocks.selectArtifactRuntimeRoute.mockRejectedValue(new ArtifactRuntimeRouteUnavailableError());

    const response = await call({ prompt: 'Summarize' });

    expect(response.status).toBe(503);
    expect(await errorCode(response)).toBe('model_unavailable');
  });

  it.each([
    ['a Google connector', ['linear', 'gmail'], true],
    ['no Google connector', ['linear'], false],
  ])('routes a run that names %s accordingly', async (_label, connectors, googleUserData) => {
    const response = await call({ prompt: 'Summarize', connectors });

    expect(response.status).toBe(200);
    expect(mocks.selectArtifactRuntimeRoute).toHaveBeenCalledWith(
      { db: mocks.db, userId: 'user-1', organizationId: 'org-1' },
      'Summarize',
      'premium',
      { needsTools: true, googleUserData },
    );
  });

  it('forces no-training for a run whose app was made in a chat holding Google data', async () => {
    mocks.sourceHoldsGoogleUserData.mockResolvedValue(true);

    const response = await call({ prompt: 'Summarize' });

    expect(response.status).toBe(200);
    expect(mocks.sourceHoldsGoogleUserData).toHaveBeenCalledWith(
      { service: true },
      ARTIFACT.publishedArtifactId,
    );
    expect(mocks.selectArtifactRuntimeRoute).toHaveBeenCalledWith(
      { db: mocks.db, userId: 'user-1', organizationId: 'org-1' },
      'Summarize',
      'premium',
      { needsTools: false, googleUserData: true },
    );
  });

  it('answers 503 when the run refuses a model that may train on Google data', async () => {
    mocks.completeArtifactPrompt.mockRejectedValue(
      new ArtifactRuntimeRouteUnavailableError("This app can't run right now. Try again later."),
    );

    const response = await call({ prompt: 'Summarize', connectors: ['gmail'] });

    expect(response.status).toBe(503);
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error).toEqual({
      code: 'model_unavailable',
      message: "This app can't run right now. Try again later.",
    });
  });

  it('refuses connectors the plan cannot use', async () => {
    mocks.buildArtifactConnectorPlan.mockResolvedValue(null);

    const response = await call({ prompt: 'Summarize', connectors: ['gmail'] });

    expect(response.status).toBe(403);
    expect(await errorCode(response)).toBe('connectors_unavailable');
  });

  it('asks the user to connect connectors that are not ready', async () => {
    mocks.buildArtifactConnectorPlan.mockResolvedValue({ unusable: ['google_drive'] });

    const response = await call({ prompt: 'Summarize', connectors: ['google_drive'] });

    expect(response.status).toBe(409);
    const body = (await response.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('connectors_not_ready');
    expect(body.error.message).toContain('Google Drive');
  });

  it('maps a managed usage refusal to its status', async () => {
    mocks.completeArtifactPrompt.mockRejectedValue(
      new ManagedUsageRequestError('Out of usage', 402, 'usage_limit_reached'),
    );

    const response = await call({ prompt: 'Summarize' });

    expect(response.status).toBe(402);
    expect(await errorCode(response)).toBe('usage_limit_reached');
  });

  it('completes the redacted prompt for the caller', async () => {
    mocks.applySecretHandlingToTexts.mockResolvedValue({
      action: 'redacted',
      texts: ['Summarize [redacted]'],
    });

    const response = await call({ prompt: 'Summarize sk-live-123' });

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toEqual({ text: 'A short summary' });
    expect(mocks.readRunnableArtifact).toHaveBeenCalledWith(mocks.db, TOKEN);
    expect(mocks.completeArtifactPrompt).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        organizationId: 'org-1',
        subject: { kind: 'published', publishedArtifactId: ARTIFACT.publishedArtifactId },
        prompt: 'Summarize [redacted]',
        route: ROUTE,
        planTier: 'premium',
        plan: null,
      }),
    );
    expect(mocks.buildArtifactConnectorPlan).not.toHaveBeenCalled();
  });
});

describe('POST /api/artifacts/runtime/[token]/complete on a publicly shared app', () => {
  it.each([
    ['a viewer with the app connected', { unusable: [] }],
    ['a viewer without it', { unusable: ['gmail'] }],
  ])('answers %s the same way, before any plan or catalog', async (_viewer, plan) => {
    mocks.allowsConnectors.mockResolvedValue(false);
    mocks.buildArtifactConnectorPlan.mockResolvedValue(plan);

    const response = await call({ prompt: 'Summarize', connectors: ['gmail'] });

    expect(response.status).toBe(403);
    expect(await errorCode(response)).toBe('connectors_not_on_public_share');
    expect(mocks.allowsConnectors).toHaveBeenCalledWith(mocks.db, ARTIFACT.publishedArtifactId);
    expect(mocks.evaluateManagedComputeAccess).not.toHaveBeenCalled();
    expect(mocks.buildArtifactConnectorPlan).not.toHaveBeenCalled();
    expect(mocks.completeArtifactPrompt).not.toHaveBeenCalled();
  });

  it('still runs AI without connected apps on a public app', async () => {
    mocks.allowsConnectors.mockResolvedValue(false);

    const response = await call({ prompt: 'Summarize' });

    expect(response.status).toBe(200);
    expect(mocks.allowsConnectors).not.toHaveBeenCalled();
  });
});

describe('POST /api/artifacts/runtime/[token]/complete while connectors are coming soon', () => {
  beforeEach(() => {
    connectorRelease.released = false;
  });
  afterEach(() => {
    connectorRelease.released = true;
  });

  it('refuses an app run that asks for connected apps as coming soon, not as a plan limit', async () => {
    const response = await call({ prompt: 'Summarize', connectors: ['gmail'] });

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: { code: 'connectors_coming_soon', message: 'Connectors are coming soon.' },
    });
    expect(mocks.evaluateManagedComputeAccess).not.toHaveBeenCalled();
    expect(mocks.buildArtifactConnectorPlan).not.toHaveBeenCalled();
    expect(mocks.completeArtifactPrompt).not.toHaveBeenCalled();
  });

  it('still runs an app that uses no connected apps', async () => {
    const response = await call({ prompt: 'Summarize' });

    expect(response.status).toBe(200);
    expect(mocks.completeArtifactPrompt).toHaveBeenCalled();
  });
});
