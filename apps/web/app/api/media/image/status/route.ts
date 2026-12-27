import 'server-only';

import { NextRequest, NextResponse, after } from 'next/server';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { getClerkAuthUser } from '@/lib/api-auth';
import { handleCorsPreflightRequest, getCorsHeaders, getSecurityHeaders } from '@/lib/cors';
import { getUserScopedDb } from '@/lib/server/rls-db';
import {
  getImageGenerationJob,
  getImageGenerationJobByIdempotencyKey,
} from '@/lib/server/image-generation-jobs';
import { markManagedUsageClientDelivered } from '@/lib/services/managed-usage-request-service';
import {
  imageJobDeliveredImages,
  isImageJobAttemptDue,
  isImageJobCancellationPending,
  isImageJobExhaustedAndAbandoned,
  publicImageJobSnapshot,
  reconcileAbandonedImageGenerationJob,
  reconcileCancelledImageGenerationJob,
  reconcileExhaustedImageGenerationJob,
  reservationForImageJob,
  runImageGenerationJobAttempt,
} from '../lib/image-job-executor';
import {
  aiGeneratedHeaders,
  buildAiGeneratedProvenance,
  type AiGeneratedProvenance,
} from '@/lib/compliance/ai-act';
import { isUuid } from '@/lib/uuid';
import { isImageGenerationJobDrivable } from '../lib/image-job-drive-queue';

/**
 * Durable image job status.
 * Endpoint: GET /api/media/image/status?job_id=xxx
 *           or GET /api/media/image/status?idempotency_key=xxx
 *
 * Poll this after submitting with `"async": true`, or after the submitting
 * request was interrupted. A caller whose request ended before it was answered
 * has no job id, only the key it sent. A job whose previous attempt was
 * abandoned is re-driven here: the response is returned first and the attempt
 * runs after it, so a status poll never waits on a provider call.
 */

export const maxDuration = 60;
export const runtime = 'nodejs';

async function handleImageStatus(request: NextRequest): Promise<NextResponse> {
  const preflightResponse = handleCorsPreflightRequest(request);
  if (preflightResponse) return preflightResponse;

  const rateLimitResponse = await withRateLimit(request, 'image-status');
  if (rateLimitResponse) return rateLimitResponse;

  const { userId } = await getClerkAuthUser(request);

  const params = new URL(request.url).searchParams;
  const jobId = params.get('job_id');
  const idempotencyKey = params.get('idempotency_key')?.trim();
  if (!jobId && !idempotencyKey) {
    throw createError.validation('Missing required parameter: job_id or idempotency_key');
  }
  if (jobId && !isUuid(jobId)) throw createError.validation('Invalid job_id');

  const scoped = await getUserScopedDb(request);
  if (scoped.userId !== userId) {
    throw createError.forbidden('You do not have permission to check this job');
  }

  const found = jobId
    ? await getImageGenerationJob(scoped.db, jobId, userId)
    : await getImageGenerationJobByIdempotencyKey(scoped.db, userId, idempotencyKey!);
  if (!found) {
    if (!jobId) throw createError.notFound('That image has not started yet.');
    logger.warn({ jobId, requestingUser: userId }, 'Durable image job ownership denied');
    throw createError.forbidden('You do not have permission to check this job');
  }

  // A cancellation whose attempt never came back leaves the job open with
  // nothing running it. This poll is one of the two places that can still see
  // that and finish it; the other is the queued drive.
  const afterCancellation = isImageJobCancellationPending(found, Date.now())
    ? ((await reconcileCancelledImageGenerationJob({ db: scoped.db, job: found })) ?? found)
    : found;
  const afterExhaustion = isImageJobExhaustedAndAbandoned(afterCancellation, Date.now())
    ? ((await reconcileExhaustedImageGenerationJob({ db: scoped.db, job: afterCancellation })) ??
      afterCancellation)
    : afterCancellation;
  const job =
    (await reconcileAbandonedImageGenerationJob({ db: scoped.db, job: afterExhaustion })) ??
    afterExhaustion;

  if (isImageGenerationJobDrivable(job) && isImageJobAttemptDue(job, Date.now())) {
    after(async () => {
      try {
        await runImageGenerationJobAttempt({ db: scoped.db, job });
      } catch (error) {
        logger.error({ error, jobId: job.id }, 'Image job re-drive failed after a status poll');
      }
    });
  }

  const images = await imageJobDeliveredImages(scoped.db, job);
  const snapshot = publicImageJobSnapshot(job, images);

  let provenance: AiGeneratedProvenance[] | undefined;
  if (job.status === 'completed' && images.length > 0) {
    provenance = images.map(() =>
      buildAiGeneratedProvenance({ kind: 'image', provider: job.provider, model: job.model }),
    );
    snapshot.provenance = provenance;
    try {
      await markManagedUsageClientDelivered(reservationForImageJob(scoped.db, job));
    } catch (error) {
      logger.warn({ error, jobId: job.id }, 'Image delivery marker could not be persisted');
    }
  }

  return NextResponse.json(snapshot, {
    headers: {
      ...getCorsHeaders(request),
      ...getSecurityHeaders(),
      ...(provenance?.[0] ? aiGeneratedHeaders(provenance[0]) : {}),
    },
  });
}

export const GET = withErrorHandler(handleImageStatus);

export function OPTIONS(request: NextRequest) {
  return (
    handleCorsPreflightRequest(request) ??
    new NextResponse(null, { status: 204, headers: getSecurityHeaders() })
  );
}
