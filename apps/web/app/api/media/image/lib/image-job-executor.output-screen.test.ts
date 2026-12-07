import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

// Every generated image that could be stored or handed back is screened first,
// and a screen that cannot run delivers nothing.

const mocks = vi.hoisted(() => ({
  claim: vi.fn(),
  fail: vi.fn(),
  complete: vi.fn(),
  settle: vi.fn(),
  admit: vi.fn(),
  generate: vi.fn(),
  moderate: vi.fn(),
  storageConfigured: vi.fn(),
  store: vi.fn(),
  fetchUrl: vi.fn(),
  insertAssets: vi.fn(),
  recordCost: vi.fn(),
  defer: vi.fn(),
  scheduleDrive: vi.fn(),
}));

type ImageGenerationJobsModule = typeof import('@/lib/server/image-generation-jobs');
type ImageGenerationProviderModule = typeof import('./image-generation-provider');
type AdmissionModule = typeof import('@/lib/server/managed-cloud-routing/admission');
type ManagedUsageModule = typeof import('@/lib/services/managed-usage-request-service');
type ModerationModule = typeof import('@/lib/moderation');
type MediaStorageModule = typeof import('@/lib/server/media-storage');
type MediaAssetsModule = typeof import('@/lib/server/media-assets');
type ProvenanceModule = typeof import('@/lib/server/generated-media-provenance');
type CogsLedgerModule = typeof import('@/lib/services/cogs-ledger-service');
type DriveQueueModule = typeof import('./image-job-drive-queue');

vi.mock('@/lib/server/image-generation-jobs', async (importOriginal) => ({
  ...(await importOriginal<ImageGenerationJobsModule>()),
  claimImageGenerationJobAttempt: (...args: unknown[]) => mocks.claim(...args),
  failImageGenerationJob: (...args: unknown[]) => mocks.fail(...args),
  completeImageGenerationJob: (...args: unknown[]) => mocks.complete(...args),
  deferImageGenerationJobFailure: (...args: unknown[]) => mocks.defer(...args),
}));

vi.mock('./image-job-drive-queue', async (importOriginal) => ({
  ...(await importOriginal<DriveQueueModule>()),
  scheduleImageGenerationJobDrive: (...args: unknown[]) => mocks.scheduleDrive(...args),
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

vi.mock('@/lib/moderation', async (importOriginal) => ({
  ...(await importOriginal<ModerationModule>()),
  moderateGeneratedMedia: (...args: unknown[]) => mocks.moderate(...args),
}));

vi.mock('@/lib/server/media-storage', async (importOriginal) => ({
  ...(await importOriginal<MediaStorageModule>()),
  isImageStorageConfigured: () => mocks.storageConfigured(),
  storeMedia: (...args: unknown[]) => mocks.store(...args),
  bytesFromUrl: (...args: unknown[]) => mocks.fetchUrl(...args),
  deleteStoredMedia: vi.fn(async () => undefined),
}));

vi.mock('@/lib/server/media-assets', async (importOriginal) => ({
  ...(await importOriginal<MediaAssetsModule>()),
  insertMediaAssetsAtomically: (...args: unknown[]) => mocks.insertAssets(...args),
}));

vi.mock('@/lib/server/generated-media-provenance', async (importOriginal) => ({
  ...(await importOriginal<ProvenanceModule>()),
  markGeneratedImage: (bytes: Uint8Array) => Buffer.from(bytes),
}));

vi.mock('@/lib/services/cogs-ledger-service', async (importOriginal) => ({
  ...(await importOriginal<CogsLedgerModule>()),
  recordSettledProviderCost: (...args: unknown[]) => mocks.recordCost(...args),
}));

import { getRoutingSlotModel } from '@agiworkforce/types';
import { runImageGenerationJobAttempt } from './image-job-executor';
import type { ImageGenerationJob } from '@/lib/server/image-generation-jobs';

const MODEL = getRoutingSlotModel('image_generation');
const RESOLVED_BYTES = Buffer.from('resolved-image-bytes');
const FETCHED_BYTES = Buffer.from('fetched-image-bytes');

function claimedJob(overrides: Partial<ImageGenerationJob> = {}): ImageGenerationJob {
  return {
    id: '44444444-4444-4444-8444-444444444444',
    userId: 'user-1',
    organizationId: null,
    conversationId: null,
    provider: 'google',
    model: MODEL,
    operation: 'generate',
    prompt: 'a lighthouse at dusk',
    imageCount: 2,
    plan: { aspectRatio: '1:1', quality: 'standard', transparentBackground: false },
    status: 'processing',
    attempts: 1,
    maxAttempts: 1,
    billingLeaseToken: 'lease',
    idempotencyKey: 'key',
    claimToken: 'claim',
    sourceSurface: 'web',
    terminalAt: null,
    cancelRequestedAt: null,
    ...overrides,
  } as unknown as ImageGenerationJob;
}

function refusal() {
  return {
    allowed: false,
    refusal: 'withheld',
    reason: 'output_classifier',
    categories: ['csae'],
    ruleIds: ['managed-image.output.classifier'],
    contentSha256: 'hash',
  };
}

function run(overrides: Partial<ImageGenerationJob> = {}) {
  mocks.claim.mockImplementation(async () => claimedJob(overrides));
  return runImageGenerationJobAttempt({ db: {} as never, job: claimedJob(overrides) });
}

describe('the output screen of an image job attempt', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.claim.mockImplementation(async () => claimedJob());
    mocks.admit.mockResolvedValue({ status: 'admitted' });
    mocks.fail.mockImplementation(async (input: { publicError: string }) => ({
      ...claimedJob(),
      status: 'failed',
      publicError: input.publicError,
    }));
    mocks.complete.mockImplementation(async () => ({ ...claimedJob(), status: 'completed' }));
    mocks.settle.mockResolvedValue({ requestStatus: 'released', settlementStatus: 'succeeded' });
    mocks.moderate.mockResolvedValue({ allowed: true, contentSha256: 'hash' });
    mocks.storageConfigured.mockReturnValue(true);
    mocks.store.mockImplementation(async () => ({ pathname: 'p/1.png', byteSize: 10 }));
    mocks.fetchUrl.mockResolvedValue({ data: FETCHED_BYTES, contentType: 'image/png' });
    mocks.insertAssets.mockImplementation(async (rows: unknown[]) => rows.map((_, i) => `a${i}`));
    mocks.recordCost.mockResolvedValue(undefined);
    mocks.defer.mockImplementation(async () => ({ ...claimedJob(), status: 'queued' }));
    mocks.scheduleDrive.mockResolvedValue(undefined);
  });

  it('screens the images that resolved when another image of the batch did not, and stores none', async () => {
    mocks.generate.mockResolvedValue({
      model: MODEL,
      images: [{ b64_json: RESOLVED_BYTES.toString('base64'), contentType: 'image/png' }, {}],
    });

    const outcome = await run();

    expect(mocks.moderate).toHaveBeenCalledTimes(1);
    expect(mocks.moderate.mock.calls[0]?.[0]).toMatchObject({ media: 'image' });
    expect(Buffer.from(mocks.moderate.mock.calls[0]?.[0].bytes)).toEqual(RESOLVED_BYTES);
    expect(mocks.store).not.toHaveBeenCalled();
    expect(mocks.insertAssets).not.toHaveBeenCalled();
    expect(outcome.images).toEqual([]);
    expect(outcome.failureKind).toBe('persistence');
  });

  it('withholds a partially resolved batch whose resolved image the screen refuses', async () => {
    mocks.generate.mockResolvedValue({
      model: MODEL,
      images: [{ b64_json: RESOLVED_BYTES.toString('base64'), contentType: 'image/png' }, {}],
    });
    mocks.moderate.mockResolvedValue(refusal());

    const outcome = await run();

    expect(mocks.store).not.toHaveBeenCalled();
    expect(mocks.insertAssets).not.toHaveBeenCalled();
    expect(outcome.images).toEqual([]);
    expect(outcome.failureKind).toBe('moderation');
    expect(mocks.fail).toHaveBeenCalledWith(expect.objectContaining({ publicError: 'withheld' }));
  });

  it('delivers nothing and closes the attempt when the screen cannot run', async () => {
    mocks.generate.mockResolvedValue({
      model: MODEL,
      images: [{ b64_json: RESOLVED_BYTES.toString('base64'), contentType: 'image/png' }],
    });
    mocks.moderate.mockRejectedValue(new Error('denylist unreadable'));

    const outcome = await run();

    expect(mocks.store).not.toHaveBeenCalled();
    expect(mocks.insertAssets).not.toHaveBeenCalled();
    expect(mocks.complete).not.toHaveBeenCalled();
    expect(outcome.images).toEqual([]);
    expect(outcome.failureKind).toBe('persistence');
    expect(mocks.fail).toHaveBeenCalledWith(
      expect.objectContaining({
        publicError: expect.stringContaining('could not be checked before delivery'),
      }),
    );
  });

  it('leaves a job with attempts left to retry after a screen outage, but not after a refusal', async () => {
    mocks.generate.mockResolvedValue({
      model: MODEL,
      images: [{ b64_json: RESOLVED_BYTES.toString('base64'), contentType: 'image/png' }],
    });
    mocks.moderate.mockRejectedValueOnce(new Error('denylist unreadable'));

    await run({ maxAttempts: 2 });

    expect(mocks.defer).toHaveBeenCalledTimes(1);
    expect(mocks.fail).not.toHaveBeenCalled();
    expect(mocks.store).not.toHaveBeenCalled();

    vi.clearAllMocks();
    mocks.admit.mockResolvedValue({ status: 'admitted' });
    mocks.moderate.mockResolvedValue(refusal());
    mocks.fail.mockImplementation(async () => ({ ...claimedJob(), status: 'failed' }));

    await run({ maxAttempts: 2 });

    expect(mocks.defer).not.toHaveBeenCalled();
    expect(mocks.fail).toHaveBeenCalledTimes(1);
    expect(mocks.store).not.toHaveBeenCalled();
  });

  it('screens an image handed back by URL when no library storage is configured', async () => {
    mocks.storageConfigured.mockReturnValue(false);
    mocks.generate.mockResolvedValue({
      model: MODEL,
      images: [{ url: 'https://provider.example/generated.png' }],
    });
    mocks.moderate.mockResolvedValue(refusal());

    const outcome = await run();

    expect(mocks.fetchUrl).toHaveBeenCalledWith('https://provider.example/generated.png');
    expect(Buffer.from(mocks.moderate.mock.calls[0]?.[0].bytes)).toEqual(FETCHED_BYTES);
    expect(mocks.complete).not.toHaveBeenCalled();
    expect(outcome.images).toEqual([]);
    expect(outcome.failureKind).toBe('moderation');
  });

  it('stores a fully resolved batch the screen allows', async () => {
    mocks.generate.mockResolvedValue({
      model: MODEL,
      images: [{ b64_json: RESOLVED_BYTES.toString('base64'), contentType: 'image/png' }],
    });

    const outcome = await run();

    expect(mocks.moderate).toHaveBeenCalledTimes(1);
    expect(mocks.store).toHaveBeenCalledTimes(1);
    expect(mocks.insertAssets).toHaveBeenCalledTimes(1);
    expect(mocks.complete).toHaveBeenCalledTimes(1);
    expect(outcome.job.status).toBe('completed');
    expect(outcome.images).toHaveLength(1);
  });
});
