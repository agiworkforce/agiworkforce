import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { VideoGenerationJob } from '@/lib/server/video-generation-jobs';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  csrf: vi.fn(),
  rateLimit: vi.fn(),
  scoped: vi.fn(),
  entitlement: vi.fn(),
  getJob: vi.fn(),
  requestCancel: vi.fn(),
  reconcile: vi.fn(),
}));

vi.mock('@/lib/api-auth', async () => ({
  ...(await vi.importActual<ApiAuthModule>('@/lib/api-auth')),

  getClerkAuthUser: (...args: unknown[]) => mocks.auth(...args),
}));
vi.mock('@/lib/csrf', async () => ({
  ...(await vi.importActual<CsrfModule>('@/lib/csrf')),
  requireCsrfToken: (...args: unknown[]) => mocks.csrf(...args),
}));
vi.mock('@/lib/rate-limit', async () => ({
  ...(await vi.importActual<RateLimitModule>('@/lib/rate-limit')),

  withRateLimit: (...args: unknown[]) => mocks.rateLimit(...args),
}));
vi.mock('@/lib/cors', async () => ({
  ...(await vi.importActual<CorsModule>('@/lib/cors')),

  handleCorsPreflightRequest: () => null,
  getCorsHeaders: () => ({}),
  getSecurityHeaders: () => ({}),
}));
vi.mock('@/lib/logger', async () => ({
  ...(await vi.importActual<LoggerModule>('@/lib/logger')),

  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/rls-db', async () => ({
  ...(await vi.importActual<RlsDbModule>('@/lib/server/rls-db')),

  getUserScopedDb: (...args: unknown[]) => mocks.scoped(...args),
}));
vi.mock('@/lib/services/entitlement-resolution', async () => ({
  ...(await vi.importActual<EntitlementModule>('@/lib/services/entitlement-resolution')),

  resolveEntitlementBundle: (...args: unknown[]) => mocks.entitlement(...args),
}));
vi.mock('@/lib/server/video-generation-jobs', async () => ({
  ...(await vi.importActual<VideoGenerationJobsModule>('@/lib/server/video-generation-jobs')),

  getVideoGenerationJob: (...args: unknown[]) => mocks.getJob(...args),
  requestVideoGenerationCancellation: (...args: unknown[]) => mocks.requestCancel(...args),
  beginVideoProviderCancellationAttempt: vi.fn(),
  claimVideoGenerationJob: vi.fn(),
  deferVideoGenerationJob: vi.fn(),
  deferVideoGenerationJobFailure: vi.fn(),
  finalizeVideoGenerationJob: vi.fn(),
  getVideoGenerationJobForSystem: vi.fn(),
  listDueVideoGenerationJobIds: vi.fn(),
  markVideoGenerationOutcomeUnknown: vi.fn(),
  recordVideoProviderCancellationAttempt: vi.fn(),
}));
vi.mock('@/lib/services/video-job-reconciliation-service', async () => ({
  ...(await vi.importActual<VideoJobReconciliationServiceModule>(
    '@/lib/services/video-job-reconciliation-service',
  )),

  publicVideoJobStatus: (job: VideoGenerationJob) => ({
    success: true,
    task_id: job.id,
    status: job.status === 'submitting' ? 'queued' : job.status,
  }),
  reconcileVideoGenerationJob: (...args: unknown[]) => mocks.reconcile(...args),
}));

import { POST } from '@/app/api/media/video/cancel/route';
type ApiAuthModule = typeof import('@/lib/api-auth');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type CorsModule = typeof import('@/lib/cors');
type LoggerModule = typeof import('@/lib/logger');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type EntitlementModule = typeof import('@/lib/services/entitlement-resolution');
type VideoGenerationJobsModule = typeof import('@/lib/server/video-generation-jobs');
type VideoJobReconciliationServiceModule =
  typeof import('@/lib/services/video-job-reconciliation-service');

const JOB_ID = '11111111-1111-4111-8111-111111111111';
const db = {} as never;

function job(overrides: Partial<VideoGenerationJob> = {}): VideoGenerationJob {
  const now = new Date().toISOString();
  return {
    id: JOB_ID,
    userId: 'user-1',
    organizationId: null,
    idempotencyKey: 'agi.media.web.video.operation-123',
    requestHash: 'a'.repeat(64),
    billingLeaseToken: 'lease',
    provider: 'google',
    model: 'synthetic-google-video-model',
    workflowRunId: 'wrun-video-1',
    providerTaskId: 'operations/task',
    prompt: 'a sunset',
    durationSecs: 4,
    resolution: '720p',
    sourceSurface: 'web',
    estimatedCostCents: 20,
    estimatedDurationSecs: 150,
    status: 'processing',
    providerStartedAt: now,
    cancelRequestedAt: null,
    providerCancelAttemptedAt: null,
    providerCancelAcknowledgedAt: null,
    cancelAttempts: 0,
    cancelLastError: null,
    progress: 20,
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
    ...overrides,
  };
}

function request(taskId = JOB_ID): NextRequest {
  return new NextRequest('http://localhost/api/media/video/cancel', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer token' },
    body: JSON.stringify({ task_id: taskId }),
  });
}

describe('POST /api/media/video/cancel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ userId: 'user-1' });
    mocks.csrf.mockResolvedValue(null);
    mocks.rateLimit.mockResolvedValue(null);
    mocks.scoped.mockResolvedValue({ db, userId: 'user-1', organizationId: null });
    mocks.entitlement.mockResolvedValue({ plan: 'max' });
  });

  it.each([
    ['Google', job()],
    [
      'OpenRouter',
      job({
        provider: 'openrouter',
        model: 'catalog-video-model',
        providerTaskId: 'synthetic-provider-task',
      }),
    ],
  ])(
    'ends a cancelled %s job at once and says it is not charged but its seconds count',
    async (_provider, active) => {
      const requested = job({ ...active, cancelRequestedAt: new Date().toISOString() });
      const ended = job({
        ...requested,
        status: 'failed',
        terminalAt: new Date().toISOString(),
      });
      mocks.getJob.mockResolvedValue(active);
      mocks.requestCancel.mockResolvedValue(requested);
      mocks.reconcile.mockResolvedValue(ended);

      const response = await POST(request());
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data).toMatchObject({
        task_id: JOB_ID,
        status: 'failed',
        cancel_requested: true,
        provider_cancellation: 'unsupported',
        message: expect.stringMatching(
          /You are not charged.*seconds still count toward your monthly video limit/,
        ),
      });
      expect(mocks.requestCancel).toHaveBeenCalledWith({ db, jobId: JOB_ID, userId: 'user-1' });
      expect(mocks.reconcile).toHaveBeenCalledWith(db, requested);
    },
  );

  async function cancelledMessage(active: VideoGenerationJob): Promise<string> {
    const requested = job({ ...active, cancelRequestedAt: new Date().toISOString() });
    mocks.getJob.mockResolvedValue(active);
    mocks.requestCancel.mockResolvedValue(requested);
    mocks.reconcile.mockResolvedValue(job({ ...requested, status: 'failed' }));
    return ((await (await POST(request())).json()) as { message: string }).message;
  }

  it('says no seconds were used when the provider never got the video', async () => {
    expect(
      await cancelledMessage(job({ providerTaskId: null, providerStartedAt: null })),
    ).toContain("Cancelled before it started. You aren't charged.");
  });

  it.each([
    [
      'has no monthly video limit',
      () => mocks.entitlement.mockResolvedValue({ plan: 'enterprise' }),
    ],
    ['cannot be read', () => mocks.entitlement.mockRejectedValue(new Error('plan store down'))],
  ])('names no video limit when the plan %s', async (_label, arrange) => {
    arrange();

    const message = await cancelledMessage(job());

    expect(message).toContain('You are not charged');
    expect(message).not.toContain('limit');
  });

  it('still records the cancellation when the immediate settlement is deferred', async () => {
    const active = job();
    const requested = job({ cancelRequestedAt: new Date().toISOString() });
    mocks.getJob.mockResolvedValue(active);
    mocks.requestCancel.mockResolvedValue(requested);
    mocks.reconcile.mockRejectedValue(new Error('claim held by another worker'));

    const response = await POST(request());

    expect(response.status).toBe(202);
    await expect(response.json()).resolves.toMatchObject({
      task_id: JOB_ID,
      cancel_requested: true,
      provider_cancellation: 'unsupported',
    });
  });

  it('routes a Runway request through the claimed shared reconciler', async () => {
    const active = job({ provider: 'runway', providerTaskId: 'runway-task' });
    const requested = job({
      provider: 'runway',
      providerTaskId: 'runway-task',
      cancelRequestedAt: new Date().toISOString(),
    });
    const acknowledged = job({
      ...requested,
      providerCancelAttemptedAt: new Date().toISOString(),
      providerCancelAcknowledgedAt: new Date().toISOString(),
      cancelAttempts: 1,
    });
    mocks.getJob.mockResolvedValue(active);
    mocks.requestCancel.mockResolvedValue(requested);
    mocks.reconcile.mockResolvedValue(acknowledged);

    const response = await POST(request());
    const data = await response.json();

    expect(response.status).toBe(202);
    expect(data.provider_cancellation).toBe('provider_request_acknowledged');
    expect(mocks.reconcile).toHaveBeenCalledWith(db, requested);
  });

  it('denies a task not visible to the authenticated tenant', async () => {
    mocks.getJob.mockResolvedValue(null);

    const response = await POST(request());

    expect(response.status).toBe(404);
    expect(mocks.requestCancel).not.toHaveBeenCalled();
    expect(mocks.reconcile).not.toHaveBeenCalled();
  });
});
