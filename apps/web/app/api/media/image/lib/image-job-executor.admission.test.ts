import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  claim: vi.fn(),
  generate: vi.fn(),
  fail: vi.fn(),
  settle: vi.fn(),
  admit: vi.fn(),
}));

type ImageGenerationJobsModule = typeof import('@/lib/server/image-generation-jobs');
type ImageGenerationProviderModule = typeof import('./image-generation-provider');
type AdmissionModule = typeof import('@/lib/server/managed-cloud-routing/admission');
type ManagedUsageModule = typeof import('@/lib/services/managed-usage-request-service');

vi.mock('@/lib/server/image-generation-jobs', async (importOriginal) => ({
  ...(await importOriginal<ImageGenerationJobsModule>()),
  claimImageGenerationJobAttempt: (...args: unknown[]) => mocks.claim(...args),
  failImageGenerationJob: (...args: unknown[]) => mocks.fail(...args),
}));

vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ManagedUsageModule>()),
  finalizeManagedUsageRequest: (...args: unknown[]) => mocks.settle(...args),
  markManagedUsageProviderStarted: vi.fn(async () => undefined),
}));

vi.mock('./image-generation-provider', async (importOriginal) => ({
  ...(await importOriginal<ImageGenerationProviderModule>()),
  generateImages: (...args: unknown[]) => mocks.generate(...args),
}));

vi.mock('@/lib/server/managed-cloud-routing/admission', async (importOriginal) => ({
  ...(await importOriginal<AdmissionModule>()),
  admitManagedCloudRoute: (...args: unknown[]) => mocks.admit(...args),
}));

import { getRoutingSlotModel } from '@agiworkforce/types';
import { runImageGenerationJobAttempt } from './image-job-executor';
import type { ImageGenerationJob } from '@/lib/server/image-generation-jobs';

const MODEL = getRoutingSlotModel('image_generation');

function claimedJob(): ImageGenerationJob {
  return {
    id: '33333333-3333-4333-8333-333333333333',
    userId: 'user-1',
    organizationId: 'org-1',
    conversationId: null,
    provider: 'google',
    model: MODEL,
    operation: 'generate',
    status: 'processing',
    attempts: 1,
    maxAttempts: 1,
    billingLeaseToken: 'lease',
    idempotencyKey: 'key',
    claimToken: 'claim',
    terminalAt: null,
    cancelRequestedAt: null,
  } as ImageGenerationJob;
}

describe('an image job attempt', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.claim.mockImplementation(async () => claimedJob());
    mocks.fail.mockImplementation(async () => ({ ...claimedJob(), status: 'failed' }));
  });

  it('is admitted on the job route before the provider is called', async () => {
    mocks.admit.mockResolvedValue({ status: 'refused', reason: 'no_route', code: null });

    const outcome = await runImageGenerationJobAttempt({ db: {} as never, job: claimedJob() });

    expect(mocks.admit).toHaveBeenCalledWith({
      kind: 'fixed_model',
      account: { db: null, userId: 'user-1', organizationId: 'org-1', conversationId: null },
      need: { modelKey: MODEL, provider: 'google' },
    });
    expect(mocks.generate).not.toHaveBeenCalled();
    expect(mocks.fail).toHaveBeenCalledWith(
      expect.objectContaining({
        publicError: expect.stringContaining('is not available for your workspace'),
      }),
    );
    expect(outcome.failureKind).toBe('setup');
  });
});
