import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { enqueueJob } from '@/lib/jobs/job-service';
import { logger } from '@/lib/logger';
import type { ImageGenerationJob } from '@/lib/server/image-generation-jobs';

export const IMAGE_JOB_DRIVE_KIND = 'media-generation.image-attempt';

/**
 * An edit started from uploaded bytes has nothing stored to replay, so only the
 * sender can retry it and an unattended drive would burn the attempt.
 */
export function isImageGenerationJobDrivable(job: ImageGenerationJob): boolean {
  return (
    job.operation === 'generate' ||
    (Boolean(job.plan.sourceAssetId) &&
      !job.plan.referencesInline &&
      (!job.maskImageSha256 || Boolean(job.plan.maskAssetId)))
  );
}

/**
 * Queue what finishes this attempt if the process running it dies: the drain
 * runs the attempt again, or closes the job when nothing was stored to replay.
 * The key carries the attempt count, so a repeated call collapses onto one drive.
 */
export async function scheduleImageGenerationJobDrive(input: {
  db: DatabaseAdapter;
  job: ImageGenerationJob;
  delaySeconds: number;
  now?: () => number;
}): Promise<boolean> {
  if (input.job.terminalAt !== null || input.job.cancelRequestedAt !== null) return false;
  if (input.job.attempts >= input.job.maxAttempts) return false;

  const at = (input.now ?? Date.now)() + Math.max(0, input.delaySeconds) * 1_000;
  try {
    await enqueueJob(input.db, {
      kind: IMAGE_JOB_DRIVE_KIND,
      userId: input.job.userId,
      organizationId: input.job.organizationId,
      idempotencyKey: `image-job:${input.job.id}:${input.job.attempts}`,
      runAfter: new Date(at),
      payload: { jobId: input.job.id },
    });
    return true;
  } catch (error) {
    // The client-driven status poll still re-drives the job, so a queue that
    // refuses the handoff must not fail the attempt that is already running.
    logger.error({ error, jobId: input.job.id }, 'Image job drive could not be queued');
    return false;
  }
}
