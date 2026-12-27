import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  getJob: vi.fn(),
  reconcileExhausted: vi.fn(),
  reconcileCancelled: vi.fn(),
  runAttempt: vi.fn(),
  drivable: true,
  finalize: vi.fn(),
  closeAbandoned: vi.fn(),
}));

vi.mock('@/lib/jobs/job-service', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule3>()),
  PermanentJobError: class PermanentJobError extends Error {},
}));

vi.mock('@/lib/server/claimed-user-scope-db', () => ({
  createClaimedUserScopedDb: (db: unknown) => db,
}));

vi.mock('@/lib/server/image-generation-jobs', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule2>()),
  getImageGenerationJob: (...args: unknown[]) => mocks.getJob(...args),
  closeAbandonedImageGenerationJob: (...args: unknown[]) => mocks.closeAbandoned(...args),
}));

vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule4>()),
  finalizeManagedUsageRequest: (...args: unknown[]) => mocks.finalize(...args),
}));

vi.mock('../../app/api/media/image/lib/image-job-drive-queue', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule1>()),
  isImageGenerationJobDrivable: () => mocks.drivable,
}));

vi.mock('../../app/api/media/image/lib/image-job-executor', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  isImageJobAttemptDue: () => true,
  isImageJobCancellationPending: () => false,
  isImageJobExhaustedAndAbandoned: (
    job: { attempts: number; maxAttempts: number; claimExpiresAt: string | null },
    now: number,
  ) =>
    job.attempts >= job.maxAttempts &&
    (job.claimExpiresAt === null || Date.parse(job.claimExpiresAt) <= now),
  reconcileCancelledImageGenerationJob: (...args: unknown[]) => mocks.reconcileCancelled(...args),
  reconcileExhaustedImageGenerationJob: (...args: unknown[]) => mocks.reconcileExhausted(...args),
  runImageGenerationJobAttempt: (...args: unknown[]) => mocks.runAttempt(...args),
}));

import { driveImageGenerationJob } from '../../app/api/media/image/lib/image-job-drain';

const JOB_ID = '55555555-5555-4555-8555-555555555555';

function exhausted(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: JOB_ID,
    userId: 'user-1',
    status: 'processing',
    attempts: 3,
    maxAttempts: 3,
    terminalAt: null,
    cancelRequestedAt: null,
    claimExpiresAt: new Date(Date.now() - 120_000).toISOString(),
    updatedAt: new Date(Date.now() - 300_000).toISOString(),
    ...overrides,
  };
}

function context() {
  return {
    job: { userId: 'user-1', organizationId: null, payload: { jobId: JOB_ID } },
    db: {},
    signal: new AbortController().signal,
    isFinalAttempt: false,
  } as never;
}

describe('durable image job drain', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.drivable = true;
    mocks.finalize.mockResolvedValue({ requestStatus: 'released', settlementStatus: 'succeeded' });
  });

  it('closes a job whose final attempt was abandoned instead of skipping it', async () => {
    const job = exhausted();
    mocks.getJob.mockResolvedValue(job);
    mocks.reconcileExhausted.mockResolvedValue({ ...job, status: 'failed', terminalAt: 'now' });

    const result = await driveImageGenerationJob(context());

    expect(mocks.reconcileExhausted).toHaveBeenCalledOnce();
    expect(result).toEqual({ jobId: JOB_ID, status: 'failed', settled: true });
    expect(mocks.runAttempt).not.toHaveBeenCalled();
  });

  it('retries the drive while the final attempt still holds its claim', async () => {
    mocks.getJob.mockResolvedValue(
      exhausted({ claimExpiresAt: new Date(Date.now() + 120_000).toISOString() }),
    );

    await expect(driveImageGenerationJob(context())).rejects.toThrow(/final attempt/);

    expect(mocks.reconcileExhausted).not.toHaveBeenCalled();
    expect(mocks.runAttempt).not.toHaveBeenCalled();
  });

  it.each([
    ['processing', { claimExpiresAt: new Date(Date.now() - 120_000).toISOString() }],
    ['queued', { claimExpiresAt: null, updatedAt: new Date(Date.now() - 600_000).toISOString() }],
  ])(
    'closes and releases an interrupted %s edit whose image was never stored',
    async (status, held) => {
      mocks.drivable = false;
      const job = exhausted({ status, attempts: 1, operation: 'edit', plan: {}, ...held });
      mocks.getJob.mockResolvedValue(job);
      mocks.closeAbandoned.mockResolvedValue({ ...job, status: 'failed', terminalAt: 'now' });

      const result = await driveImageGenerationJob(context());

      expect(result).toEqual({ jobId: JOB_ID, status: 'failed', settled: true });
      expect(mocks.finalize).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: 'failed', actualCostMicrousd: 0 }),
      );
      expect(mocks.closeAbandoned).toHaveBeenCalledWith(
        expect.objectContaining({ jobId: JOB_ID, userId: 'user-1', billingOutcome: 'released' }),
      );
      expect(mocks.runAttempt).not.toHaveBeenCalled();
    },
  );

  it('comes back later for an edit that may still be running', async () => {
    mocks.drivable = false;
    mocks.getJob.mockResolvedValue(
      exhausted({ attempts: 1, claimExpiresAt: new Date(Date.now() + 120_000).toISOString() }),
    );

    await expect(driveImageGenerationJob(context())).rejects.toThrow(/cannot be replayed/);
    expect(mocks.finalize).not.toHaveBeenCalled();
    expect(mocks.closeAbandoned).not.toHaveBeenCalled();
  });

  it('never pays for another attempt at an image the person was told had failed', async () => {
    mocks.getJob.mockResolvedValue(
      exhausted({ status: 'failed', attempts: 1, retryable: true, claimExpiresAt: null }),
    );

    await expect(driveImageGenerationJob(context())).resolves.toEqual({
      jobId: JOB_ID,
      status: 'failed',
      settled: false,
    });
    expect(mocks.runAttempt).not.toHaveBeenCalled();
  });
});

type ImportedModule4 = typeof import('@/lib/services/managed-usage-request-service');

type ImportedModule3 = typeof import('@/lib/jobs/job-service');
type ImportedModule2 = typeof import('@/lib/server/image-generation-jobs');
type ImportedModule1 = typeof import('../../app/api/media/image/lib/image-job-drive-queue');
type ImportedModule0 = typeof import('../../app/api/media/image/lib/image-job-executor');
