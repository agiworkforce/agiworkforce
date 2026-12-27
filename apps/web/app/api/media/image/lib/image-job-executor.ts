import 'server-only';

import { randomUUID } from 'node:crypto';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { classifyError, SPENDING_CAP_PROVIDER_HINT } from '@agiworkforce/provider-runtime';
import {
  chargeMicrousdForProviderCost,
  getModelMetadataById,
  isExecutableImageModel,
} from '@agiworkforce/types';
import { logger } from '@/lib/logger';
import {
  admitManagedCloudRoute,
  fixedModelRefusalMessage,
} from '@/lib/server/managed-cloud-routing/admission';
import { recordMediaSafety, withMediaAttemptSpan } from '@/lib/observability/media-telemetry';
import { moderateGeneratedMedia, type GeneratedMediaModeration } from '@/lib/moderation';
import { recordSettledProviderCost } from '@/lib/services/cogs-ledger-service';
import { ledgerCentsFromMicrousd } from '@/lib/services/credit-service';
import { markProviderDegraded } from '@/lib/services/provider-availability-service';
import {
  finalizeManagedUsageRequest,
  markManagedUsageProviderStarted,
  type ManagedUsageRequestReservation,
} from '@/lib/services/managed-usage-request-service';
import {
  authenticatedMediaUrl,
  bytesFromBase64,
  bytesFromUrl,
  deleteStoredMedia,
  isImageStorageConfigured,
  storeMedia,
} from '@/lib/server/media-storage';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import { insertMediaAssetsAtomically } from '@/lib/server/media-assets';
import {
  claimImageGenerationJobAttempt,
  closeAbandonedImageGenerationJob,
  closeCancelledImageGenerationJob,
  closeExhaustedImageGenerationJob,
  closeUnresumedImageFailure,
  completeImageGenerationJob,
  deferImageGenerationJobFailure,
  failImageGenerationJob,
  getImageGenerationJob,
  IMAGE_JOB_CLAIM_SECONDS,
  isImageGenerationJobRetryable,
  listImageGenerationJobAssetIds,
  listUnresumedImageFailures,
  type ImageGenerationJob,
} from '@/lib/server/image-generation-jobs';
import { buildAiGeneratedProvenance, type AiGeneratedProvenance } from '@/lib/compliance/ai-act';
import { markGeneratedImage } from '@/lib/server/generated-media-provenance';
import {
  describeImageFailure,
  describeImageFailureFromProviderMessage,
  generateImages,
  imageProviderCostMicrousd,
  ImageProviderHttpError,
  isRetryableImageFailure,
  editImagesSha256,
  resolveImageRefBytes,
  sha256HexFromBytes,
  type GeneratedImage,
  type ImageEditContext,
  type ImageGenerationResult,
} from './image-generation-provider';
import { isImageGenerationJobDrivable } from './image-job-drive-queue';

export interface ImageJobInlineEdit {
  sourceBytes: Uint8Array;
  maskBytes?: Uint8Array;
  referenceBytes?: Uint8Array[];
}

export interface ImageJobAttemptOutcome {
  job: ImageGenerationJob;
  images: GeneratedImage[];
  providerModel: string | null;
  provenance: AiGeneratedProvenance[];
  retryAfterSeconds?: number;
  failureKind?: ImageAttemptFailureKind;
}

export type ImageAttemptFailureKind = 'setup' | 'provider' | 'moderation' | 'persistence';

const IMAGE_ATTEMPT_BACKOFF_SECONDS = 5;

export function reservationForImageJob(
  db: DatabaseAdapter,
  job: ImageGenerationJob,
): ManagedUsageRequestReservation {
  return {
    db,
    userId: job.userId,
    idempotencyKey: job.idempotencyKey,
    requestHash: job.requestHash,
    leaseToken: job.billingLeaseToken,
    estimatedCostMicrousd: job.estimatedCostMicrousd,
    estimatedCostCents: ledgerCentsFromMicrousd(job.estimatedCostMicrousd),
    provider: job.provider,
    model: job.model,
    // The cost row joins back to the chat the image was made in; a job made
    // outside a chat has no conversation to join to.
    ...(job.conversationId ? { attribution: { sessionId: job.conversationId } } : {}),
  };
}

function usageFor(
  job: ImageGenerationJob,
  extra: Record<string, unknown>,
): Record<string, unknown> {
  return {
    operation: 'image',
    sourceSurface: job.sourceSurface,
    provider: job.provider,
    model: job.model,
    jobId: job.id,
    attempt: job.attempts,
    ...extra,
  };
}

/** The provider charged for output the account is released from; keyed per attempt,
 * because a retry pays the provider again. */
async function recordUndeliveredImageCost(
  job: ImageGenerationJob,
  generatedCount: number,
  reason: string,
  knownCostMicrousd?: number,
): Promise<void> {
  const providerCostMicrousd =
    knownCostMicrousd ??
    imageProviderCostMicrousd(
      job.provider,
      generatedCount,
      job.plan.quality,
      job.model,
      inputImageCount(job),
    );
  await recordSettledProviderCost({
    userId: job.userId,
    provider: job.provider,
    model: job.model,
    actualCostCents: ledgerCentsFromMicrousd(providerCostMicrousd),
    providerEstimatedCostMicrousd: providerCostMicrousd,
    sourceRef: `image_job:${job.id}:attempt:${job.attempts}`,
    taskOutcome: 'undelivered',
    taskRef: `image_job:${job.id}`,
    ...(job.conversationId ? { sessionId: job.conversationId } : {}),
    usage: usageFor(job, { reason, outputCount: generatedCount }),
  });
}

/** The images an edit sends: its source and each reference. A generation sends none. */
function inputImageCount(job: ImageGenerationJob): number {
  return job.operation === 'generate' ? 0 : 1 + (job.plan.referenceAssetIds?.length ?? 0);
}

async function settleFailure(
  db: DatabaseAdapter,
  job: ImageGenerationJob,
  reason: string,
): Promise<{
  billingOutcome: 'released' | null;
  billingSettlementStatus: 'succeeded' | 'pending' | 'terminal' | null;
}> {
  try {
    const settlement = await finalizeManagedUsageRequest({
      ...reservationForImageJob(db, job),
      outcome: 'failed',
      actualCostMicrousd: 0,
      usage: usageFor(job, { reason }),
    });
    return {
      billingOutcome: settlement.requestStatus === 'released' ? 'released' : null,
      billingSettlementStatus: settlement.settlementStatus,
    };
  } catch (error) {
    logger.error(
      { event: 'image_refund_settlement_unrecorded', error, jobId: job.id, userId: job.userId },
      'Image job failure settlement could not be persisted',
    );
    return { billingOutcome: null, billingSettlementStatus: null };
  }
}

async function closeAttemptAsFailed(input: {
  db: DatabaseAdapter;
  job: ImageGenerationJob;
  claimToken: string;
  publicError: string;
  reason: string;
  retryable: boolean;
  retryAfterSeconds?: number;
}): Promise<ImageGenerationJob> {
  const attemptsLeft = input.job.attempts < input.job.maxAttempts;
  if (input.retryable && attemptsLeft) {
    // Nothing is queued to run it: whoever asked is told the image was not made
    // or charged, so the next attempt waits for them to ask for it. If they never
    // do, releaseUnresumedImageFailures returns the hold.
    return deferImageGenerationJobFailure({
      db: input.db,
      jobId: input.job.id,
      claimToken: input.claimToken,
      publicError: input.publicError,
      retryAfterSeconds: input.retryAfterSeconds ?? IMAGE_ATTEMPT_BACKOFF_SECONDS,
    });
  }

  const settlement = await settleFailure(input.db, input.job, input.reason);
  return failImageGenerationJob({
    db: input.db,
    jobId: input.job.id,
    claimToken: input.claimToken,
    publicError: input.publicError,
    billingOutcome: settlement.billingOutcome,
    billingSettlementStatus: settlement.billingSettlementStatus,
  });
}

/**
 * Whether a cancelled job is this caller's to finish. The attempt that held the
 * claim when the cancellation arrived owns the close while its claim is live,
 * because it is inside a provider call it already paid for; once that claim
 * lapses without the job becoming terminal, the attempt is gone and the job
 * would otherwise sit cancelling forever.
 */
export function isImageJobCancellationPending(job: ImageGenerationJob, now: number): boolean {
  if (job.cancelRequestedAt === null || job.terminalAt !== null) return false;
  return job.claimExpiresAt === null || Date.parse(job.claimExpiresAt) <= now;
}

/**
 * Release the reservation a cancelled job was holding and close it. Safe to
 * call from anywhere that has just read the job: the close itself requires the
 * cancellation and a lapsed claim, so two callers racing settle once.
 */
export async function reconcileCancelledImageGenerationJob(input: {
  db: DatabaseAdapter;
  job: ImageGenerationJob;
  now?: number;
}): Promise<ImageGenerationJob | null> {
  if (!isImageJobCancellationPending(input.job, input.now ?? Date.now())) return null;
  const settlement = await settleFailure(input.db, input.job, 'canceled_by_user');
  return closeCancelledImageGenerationJob({
    db: input.db,
    jobId: input.job.id,
    userId: input.job.userId,
    billingOutcome: settlement.billingOutcome,
    billingSettlementStatus: settlement.billingSettlementStatus,
  });
}

const EXHAUSTED_ATTEMPTS_PUBLIC_ERROR =
  'This image did not finish after every allowed attempt. Start a new generation.';

/**
 * Whether a job used its last attempt and nothing holds it any more: no claim
 * can run another attempt, so only a close can end it.
 */
export function isImageJobExhaustedAndAbandoned(job: ImageGenerationJob, now: number): boolean {
  if (job.terminalAt !== null || job.cancelRequestedAt !== null) return false;
  if (job.attempts < job.maxAttempts) return false;
  return job.claimExpiresAt === null || Date.parse(job.claimExpiresAt) <= now;
}

/**
 * Release the reservation of a job whose final attempt was abandoned and close
 * it. Starts no provider call. The close requires the exhausted counters and a
 * lapsed claim, so two callers racing settle once.
 */
export async function reconcileExhaustedImageGenerationJob(input: {
  db: DatabaseAdapter;
  job: ImageGenerationJob;
  now?: number;
}): Promise<ImageGenerationJob | null> {
  if (!isImageJobExhaustedAndAbandoned(input.job, input.now ?? Date.now())) return null;
  const settlement = await settleFailure(input.db, input.job, 'attempts_exhausted');
  return closeExhaustedImageGenerationJob({
    db: input.db,
    jobId: input.job.id,
    userId: input.job.userId,
    publicError: EXHAUSTED_ATTEMPTS_PUBLIC_ERROR,
    billingOutcome: settlement.billingOutcome,
    billingSettlementStatus: settlement.billingSettlementStatus,
  });
}

const ABANDONED_ATTEMPT_PUBLIC_ERROR =
  'This image was interrupted before it was finished, so it was not charged. Start it again.';
/** For a job whose charge was already recorded, or could not be read. */
const ABANDONED_SETTLED_PUBLIC_ERROR =
  'This image was interrupted before it was finished. Check your Library before you start it again.';

/** Whether an open job has no attempt left that could finish it. */
export function isImageJobAbandoned(job: ImageGenerationJob, now: number): boolean {
  if (job.terminalAt !== null || job.cancelRequestedAt !== null) return false;
  if (job.status !== 'queued' && job.status !== 'processing') return false;
  const heldUntil =
    job.claimExpiresAt === null
      ? Date.parse(job.updatedAt) + IMAGE_JOB_CLAIM_SECONDS * 1_000
      : Date.parse(job.claimExpiresAt);
  return heldUntil <= now;
}

/**
 * Release the reservation of an interrupted job that cannot be replayed and
 * close it. Starts no provider call.
 */
export async function reconcileAbandonedImageGenerationJob(input: {
  db: DatabaseAdapter;
  job: ImageGenerationJob;
  now?: number;
}): Promise<ImageGenerationJob | null> {
  if (isImageGenerationJobDrivable(input.job)) return null;
  if (!isImageJobAbandoned(input.job, input.now ?? Date.now())) return null;
  const settlement = await settleFailure(input.db, input.job, 'attempt_abandoned');
  return closeAbandonedImageGenerationJob({
    db: input.db,
    jobId: input.job.id,
    userId: input.job.userId,
    publicError:
      settlement.billingOutcome === 'released'
        ? ABANDONED_ATTEMPT_PUBLIC_ERROR
        : ABANDONED_SETTLED_PUBLIC_ERROR,
    billingOutcome: settlement.billingOutcome,
    billingSettlementStatus: settlement.billingSettlementStatus,
  });
}

/**
 * Release the reservations of failed jobs nobody tried again and close them.
 * Runs before lease recovery, which would otherwise take a failure the person
 * was told about for a lost process and book its whole hold as provider cost.
 * Never throws: recovery has to run whatever happens here.
 */
export async function releaseUnresumedImageFailures(
  db: DatabaseAdapter,
  limit: number,
): Promise<number> {
  const report = (error: unknown, jobId?: string) =>
    logger.error(
      { event: 'image_failure_release_incomplete', error, jobId },
      'A failed image nobody tried again could not be released',
    );
  const failures = await listUnresumedImageFailures(db, limit).catch((error: unknown) => {
    report(error);
    return [];
  });
  let released = 0;
  for (const job of failures) {
    try {
      const owned = createClaimedUserScopedDb(db, {
        userId: job.userId,
        organizationId: job.organizationId,
      });
      const settlement = await settleFailure(owned, job, 'failure_not_resumed');
      const closed = await closeUnresumedImageFailure({
        db: owned,
        jobId: job.id,
        userId: job.userId,
        billingOutcome: settlement.billingOutcome,
        billingSettlementStatus: settlement.billingSettlementStatus,
      });
      if (closed?.billingOutcome === 'released') released += 1;
    } catch (error) {
      report(error, job.id);
    }
  }
  return released;
}

async function resolveEditContext(input: {
  db: DatabaseAdapter;
  job: ImageGenerationJob;
  inlineEdit?: ImageJobInlineEdit | undefined;
}): Promise<ImageEditContext | undefined> {
  const { job } = input;
  if (job.operation === 'generate') return undefined;

  if (input.inlineEdit) {
    if (
      job.sourceImageSha256 &&
      editImagesSha256(input.inlineEdit.sourceBytes, input.inlineEdit.referenceBytes) !==
        job.sourceImageSha256
    ) {
      throw new Error('The source image supplied for this retry is not the one that was charged.');
    }
    if (
      job.maskImageSha256 &&
      (!input.inlineEdit.maskBytes ||
        sha256HexFromBytes(input.inlineEdit.maskBytes) !== job.maskImageSha256)
    ) {
      throw new Error('The mask supplied for this retry is not the one that was charged.');
    }
    return {
      operation: job.operation,
      sourceBytes: input.inlineEdit.sourceBytes,
      ...(input.inlineEdit.maskBytes ? { maskBytes: input.inlineEdit.maskBytes } : {}),
      ...(input.inlineEdit.referenceBytes?.length
        ? { referenceBytes: input.inlineEdit.referenceBytes }
        : {}),
      transparentBackground: job.plan.transparentBackground,
    };
  }

  if (!job.plan.sourceAssetId || !isImageGenerationJobDrivable(job)) {
    throw new Error(
      'This edit uses uploaded images, so a retry has to include those original images again.',
    );
  }
  const sourceBytes = await resolveImageRefBytes(
    { asset_id: job.plan.sourceAssetId },
    job.userId,
    input.db,
    job.organizationId,
  );
  const maskBytes = job.plan.maskAssetId
    ? await resolveImageRefBytes(
        { asset_id: job.plan.maskAssetId },
        job.userId,
        input.db,
        job.organizationId,
      )
    : undefined;
  const referenceBytes = await Promise.all(
    (job.plan.referenceAssetIds ?? []).map((assetId) =>
      resolveImageRefBytes({ asset_id: assetId }, job.userId, input.db, job.organizationId),
    ),
  );
  return {
    operation: job.operation,
    sourceBytes,
    ...(maskBytes ? { maskBytes } : {}),
    ...(referenceBytes.length > 0 ? { referenceBytes } : {}),
    transparentBackground: job.plan.transparentBackground,
  };
}

interface PersistedImages {
  assetIds: string[];
  images: GeneratedImage[];
  failures: string[];
}

interface ResolvedImage {
  idx: number;
  bytes: Buffer;
  contentType: string;
}

/**
 * Provider output as bytes. A URL is fetched whether or not the library stores
 * it, because the output screen reads bytes and an image handed back by URL is
 * delivered as surely as one that is stored.
 */
async function resolveGeneratedImageBytes(
  images: readonly GeneratedImage[],
): Promise<{ resolved: ResolvedImage[]; failures: string[] }> {
  const outcomes = await Promise.all(
    images.map(
      async (img, idx): Promise<{ idx: number; resolved?: ResolvedImage; error?: string }> => {
        try {
          if (img.b64_json) {
            return {
              idx,
              resolved: {
                idx,
                bytes: bytesFromBase64(img.b64_json),
                contentType: img.contentType ?? 'image/png',
              },
            };
          }
          if (!img.url) return { idx, error: 'provider returned neither image bytes nor a URL' };
          const fetched = await bytesFromUrl(img.url);
          return { idx, resolved: { idx, bytes: fetched.data, contentType: fetched.contentType } };
        } catch (err) {
          return { idx, error: err instanceof Error ? err.message : String(err) };
        }
      },
    ),
  );

  const resolved: ResolvedImage[] = [];
  const failures: string[] = [];
  for (const outcome of outcomes) {
    if (outcome.resolved) resolved.push(outcome.resolved);
    else failures.push(`image ${outcome.idx}: ${outcome.error ?? 'no bytes were resolved'}`);
  }
  return { resolved, failures };
}

function markResolvedImages(
  resolved: readonly ResolvedImage[],
  provenance: readonly AiGeneratedProvenance[],
): { marked: ResolvedImage[]; failures: string[] } {
  const marked: ResolvedImage[] = [];
  const failures: string[] = [];
  for (const image of resolved) {
    const claim = provenance[image.idx];
    try {
      if (!claim) throw new Error('no provenance claim was built');
      marked.push({ ...image, bytes: markGeneratedImage(image.bytes, claim) });
    } catch (err) {
      failures.push(`image ${image.idx}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return { marked, failures };
}

type OutputScreenStop =
  | { kind: 'refused'; verdict: Extract<GeneratedMediaModeration, { allowed: false }> }
  | { kind: 'unavailable'; error: string };

/**
 * The output half of the safety floor, ahead of the library and of settlement:
 * a refused candidate is never stored, never delivered and never charged for.
 * A screen that cannot run stops the attempt the same way, so nothing reaches
 * the library or the caller unscreened.
 */
async function screenGeneratedImages(
  job: ImageGenerationJob,
  resolved: readonly ResolvedImage[],
): Promise<OutputScreenStop | null> {
  for (const image of resolved) {
    const verdict: GeneratedMediaModeration | { unavailable: string } =
      await moderateGeneratedMedia({
        userId: job.userId,
        organizationId: job.organizationId,
        media: 'image',
        operation: job.operation,
        bytes: image.bytes,
        mimeType: image.contentType,
        prompt: job.prompt,
      }).catch((err: unknown) => ({
        unavailable: err instanceof Error ? err.message : String(err),
      }));
    if ('unavailable' in verdict) return { kind: 'unavailable', error: verdict.unavailable };
    if (!verdict.allowed) return { kind: 'refused', verdict };
  }
  return null;
}

async function persistGeneratedImages(input: {
  db: DatabaseAdapter;
  job: ImageGenerationJob;
  images: GeneratedImage[];
  resolved: readonly ResolvedImage[];
  provenance: AiGeneratedProvenance[];
  generatedAt: string;
}): Promise<PersistedImages> {
  const { job } = input;
  const failures: string[] = [];
  if (!isImageStorageConfigured()) {
    const delivered = input.images.map((image, idx) => {
      const marked = input.resolved.find((candidate) => candidate.idx === idx);
      return image.b64_json && marked
        ? { ...image, b64_json: marked.bytes.toString('base64') }
        : image;
    });
    return { assetIds: [], images: delivered, failures };
  }

  type StagedImage = { idx: number; pathname: string; byteSize: number; contentType: string };
  const stagedOutcomes = await Promise.all(
    input.resolved.map(
      async (image): Promise<{ staged?: StagedImage; idx: number; error?: string }> => {
        const idx = image.idx;
        let storedPathname: string | null = null;
        try {
          const stored = await storeMedia({
            userId: job.userId,
            kind: 'image',
            data: image.bytes,
            contentType: image.contentType,
          });
          storedPathname = stored.pathname;
          return {
            idx,
            staged: {
              idx,
              pathname: stored.pathname,
              byteSize: stored.byteSize,
              contentType: image.contentType,
            },
          };
        } catch (err) {
          if (storedPathname) await deleteStoredMedia(storedPathname).catch(() => undefined);
          return { idx, error: err instanceof Error ? err.message : String(err) };
        }
      },
    ),
  );

  const stagedImages: StagedImage[] = [];
  for (const outcome of stagedOutcomes) {
    if (outcome.staged) stagedImages.push(outcome.staged);
    else failures.push(`image ${outcome.idx}: ${outcome.error ?? 'unknown error'}`);
  }

  const images = [...input.images];
  const assetIds: string[] = [];
  if (failures.length === 0) {
    try {
      const inserted = await insertMediaAssetsAtomically(
        stagedImages.map((staged) => ({
          userId: job.userId,
          organizationId: job.organizationId,
          kind: 'image' as const,
          mimeType: staged.contentType,
          byteSize: staged.byteSize,
          storageUrl: staged.pathname,
          storagePathname: staged.pathname,
          prompt: job.prompt,
          provider: job.provider,
          model: job.model,
          sourceSurface: job.sourceSurface,
          conversationId: job.conversationId ?? undefined,
          metadata: { aiAct: input.provenance[staged.idx] },
        })),
        input.db,
      );
      if (inserted.length !== stagedImages.length) {
        failures.push('media catalog is unavailable for the generated image batch');
      } else {
        stagedImages.forEach((staged, position) => {
          const assetId = inserted[position]!;
          assetIds.push(assetId);
          images[staged.idx] = { url: authenticatedMediaUrl(assetId) };
        });
      }
    } catch (error) {
      failures.push(
        error instanceof Error ? error.message : 'generated image catalog transaction failed',
      );
    }
  }

  if (failures.length > 0) {
    const cleanupResults = await Promise.allSettled(
      stagedImages.map((staged) => deleteStoredMedia(staged.pathname)),
    );
    cleanupResults.forEach((cleanup, index) => {
      if (cleanup.status === 'rejected') {
        logger.error(
          {
            err: cleanup.reason,
            userId: job.userId,
            pathname: stagedImages[index]?.pathname,
            event: 'generated_image_batch_object_cleanup_failed',
          },
          'Generated image batch object cleanup failed after catalog rollback',
        );
      }
    });
    return { assetIds: [], images: input.images, failures };
  }

  return { assetIds, images, failures };
}

/**
 * Run one attempt of a durable image job.
 *
 * The claim is what makes this safe to call from anywhere: the submitting
 * request, a later status poll that finds the previous attempt abandoned, or an
 * explicit retry. Whoever wins the claim runs the provider call; everyone else
 * gets the current snapshot back.
 */
export function runImageGenerationJobAttempt(input: {
  db: DatabaseAdapter;
  job: ImageGenerationJob;
  inlineEdit?: ImageJobInlineEdit | undefined;
}): Promise<ImageJobAttemptOutcome> {
  return withMediaAttemptSpan(
    {
      media: 'image',
      provider: input.job.provider,
      model: input.job.model,
      surface: input.job.sourceSurface,
      jobId: input.job.id,
      attempt: input.job.attempts + 1,
    },
    () => executeImageGenerationJobAttempt(input),
  );
}

async function executeImageGenerationJobAttempt(input: {
  db: DatabaseAdapter;
  job: ImageGenerationJob;
  inlineEdit?: ImageJobInlineEdit | undefined;
}): Promise<ImageJobAttemptOutcome> {
  const claimToken = randomUUID();
  const claimed = await claimImageGenerationJobAttempt({
    db: input.db,
    jobId: input.job.id,
    userId: input.job.userId,
    claimToken,
  });
  if (!claimed) {
    const current =
      (await getImageGenerationJob(input.db, input.job.id, input.job.userId)) ?? input.job;
    return { job: current, images: [], providerModel: null, provenance: [] };
  }

  const job = claimed;
  const catalogModel = getModelMetadataById(job.model);
  if (!isExecutableImageModel(catalogModel)) {
    const failed = await closeAttemptAsFailed({
      db: input.db,
      job,
      claimToken,
      publicError: 'The requested image model is no longer available for this provider.',
      reason: 'model_unavailable',
      retryable: false,
    });
    return { job: failed, images: [], providerModel: null, provenance: [], failureKind: 'setup' };
  }

  // Every attempt, the first and each retry, is admitted again on the job's
  // route: a switch an operator closed or a rule the workspace wrote after the
  // job was queued binds the next attempt, and nothing reaches the provider.
  const admission = await admitManagedCloudRoute({
    kind: 'fixed_model',
    account: {
      db: null,
      userId: job.userId,
      organizationId: job.organizationId,
      conversationId: job.conversationId,
    },
    need: { modelKey: catalogModel.id, provider: job.provider },
  });
  if (admission.status === 'refused') {
    const failed = await closeAttemptAsFailed({
      db: input.db,
      job,
      claimToken,
      publicError: fixedModelRefusalMessage(admission, catalogModel.id),
      reason: 'route_not_admitted',
      retryable: admission.reason === 'policy_unreadable',
    });
    return { job: failed, images: [], providerModel: null, provenance: [], failureKind: 'setup' };
  }

  let edit: ImageEditContext | undefined;
  try {
    edit = await resolveEditContext({ db: input.db, job, inlineEdit: input.inlineEdit });
  } catch (error) {
    const failed = await closeAttemptAsFailed({
      db: input.db,
      job,
      claimToken,
      publicError:
        error instanceof Error
          ? error.message
          : 'The source image for this edit could not be read.',
      reason: 'edit_source_unavailable',
      retryable: false,
    });
    return { job: failed, images: [], providerModel: null, provenance: [], failureKind: 'setup' };
  }

  try {
    await markManagedUsageProviderStarted(reservationForImageJob(input.db, job));
  } catch (error) {
    logger.error({ error, jobId: job.id }, 'Image job billing lifecycle rejected the attempt');
    const failed = await closeAttemptAsFailed({
      db: input.db,
      job,
      claimToken,
      publicError:
        'The billing reservation for this image is no longer active. Start a new generation.',
      reason: 'billing_state_conflict',
      retryable: false,
    });
    return { job: failed, images: [], providerModel: null, provenance: [], failureKind: 'setup' };
  }

  let result: ImageGenerationResult;
  try {
    result = await generateImages({
      provider: job.provider,
      prompt: job.prompt,
      aspectRatio: job.plan.aspectRatio,
      quality: job.plan.quality,
      ...(job.plan.complexity ? { complexity: job.plan.complexity } : {}),
      style: job.plan.style,
      negativePrompt: job.plan.negativePrompt,
      n: job.imageCount,
      catalogModel,
      edit,
      transparentBackground: job.plan.transparentBackground,
    });
    if (result.images.length === 0) {
      throw new Error(`${job.provider} image provider returned no usable image output`);
    }
  } catch (error) {
    const providerHttpError = error instanceof ImageProviderHttpError ? error : null;
    const errorMessage = error instanceof Error ? error.message : 'Image generation failed';
    const classified = error instanceof Error ? classifyError(error) : undefined;
    const providerLabel = job.provider === 'google' ? 'Google' : job.provider;

    let publicError = describeImageFailure(classified, providerLabel);
    let retryable = isRetryableImageFailure(classified);
    if (classified?.category === 'quota_exhausted') {
      markProviderDegraded(job.provider, classified.category);
      publicError =
        classified.providerHint === SPENDING_CAP_PROVIDER_HINT
          ? `${providerLabel}'s spending cap for this project is exceeded, so image generation is unavailable right now. Choose a different image model.`
          : `${providerLabel} has exhausted its image generation quota for now. Choose a different image model, or try again later.`;
    } else if (classified?.category === 'billing_exhausted') {
      markProviderDegraded(job.provider, classified.category);
    } else if (
      classified?.category === 'server_overload' ||
      classified?.category === 'capacity_off_switch'
    ) {
      markProviderDegraded(job.provider, classified.category);
      publicError = `${providerLabel} image generation is overloaded right now. Try again in a moment, or choose a different image model.`;
    } else if (providerHttpError?.status === 429) {
      publicError =
        'The image generation service is temporarily busy. Use Try again after the wait shown below.';
    } else {
      const fromMessage = describeImageFailureFromProviderMessage(errorMessage);
      if (fromMessage) {
        publicError = fromMessage.message;
        retryable = fromMessage.retryable;
      }
    }

    // An exhausted provider quota is not a wait this account can sit out, so a
    // Retry-After copied from that response would promise a recovery the model
    // choice has to make instead.
    const retryAfterSeconds =
      classified?.category === 'quota_exhausted' ? undefined : providerHttpError?.retryAfterSeconds;
    logger.error(
      {
        error: error instanceof Error ? error.message : String(error),
        userId: job.userId,
        provider: job.provider,
        jobId: job.id,
        attempt: job.attempts,
        retryable,
      },
      'Image generation attempt failed',
    );

    const failed = await closeAttemptAsFailed({
      db: input.db,
      job,
      claimToken,
      publicError,
      reason: 'provider_failed',
      retryable,
      ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
    });
    return {
      job: failed,
      images: [],
      providerModel: null,
      provenance: [],
      failureKind: 'provider',
      ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
    };
  }

  const generatedAt = new Date().toISOString();
  const { resolved, failures: resolveFailures } = await resolveGeneratedImageBytes(result.images);

  // Screened before anything else reads the bytes, including when another image
  // of the batch failed to resolve: every image that resolved is one the library
  // or the caller could otherwise receive.
  const screenStop = await screenGeneratedImages(job, resolved);
  if (screenStop) {
    const refused = screenStop.kind === 'refused' ? screenStop.verdict : null;
    recordMediaSafety({
      media: 'image',
      decision: 'blocked',
      reason: refused ? refused.reason : 'output_screen_unavailable',
    });
    if (!refused) {
      logger.error(
        {
          userId: job.userId,
          jobId: job.id,
          error: screenStop.kind === 'unavailable' ? screenStop.error : null,
        },
        'Generated image output screen could not run; nothing from this attempt is delivered',
      );
    }
    await recordUndeliveredImageCost(
      job,
      result.images.length,
      refused ? 'output_moderation' : 'output_screen_unavailable',
      result.cost?.providerCostMicrousd,
    );
    const failed = await closeAttemptAsFailed({
      db: input.db,
      job,
      claimToken,
      publicError: refused
        ? refused.refusal
        : 'The image was generated but could not be checked before delivery, so it was not saved or charged. Try again.',
      reason: refused ? 'output_moderation' : 'output_screen_unavailable',
      retryable: !refused,
    });
    return {
      job: failed,
      images: [],
      providerModel: result.model,
      provenance: [],
      failureKind: refused ? 'moderation' : 'persistence',
    };
  }

  const contentHashes = new Map(
    resolved.map((image) => [image.idx, sha256HexFromBytes(image.bytes)]),
  );
  const provenance: AiGeneratedProvenance[] = result.images.map((_img, idx) => {
    const hash = contentHashes.get(idx);
    return buildAiGeneratedProvenance({
      kind: 'image',
      provider: job.provider,
      model: job.model,
      generatedAt,
      ...(hash ? { contentHashSha256: hash } : {}),
    });
  });

  const { marked, failures: markFailures } = markResolvedImages(resolved, provenance);
  // A batch with an image that did not resolve closes as failed below, so its
  // other images are not stored: the library would keep rows for an attempt
  // that reports nothing saved, and a retry would store them again.
  const persisted: PersistedImages =
    resolveFailures.length > 0 || markFailures.length > 0
      ? { assetIds: [], images: result.images, failures: [] }
      : await persistGeneratedImages({
          db: input.db,
          job,
          images: result.images,
          resolved: marked,
          provenance,
          generatedAt,
        });

  const persistenceFailures = [...resolveFailures, ...markFailures, ...persisted.failures];
  if (persistenceFailures.length > 0) {
    logger.error(
      { userId: job.userId, jobId: job.id, failures: persistenceFailures },
      'Generated image persistence failed; the reservation is not settled against this attempt',
    );
    await recordUndeliveredImageCost(
      job,
      result.images.length,
      'image_persistence_failed',
      result.cost?.providerCostMicrousd,
    );
    const failed = await closeAttemptAsFailed({
      db: input.db,
      job,
      claimToken,
      publicError:
        'The image was generated but could not be saved to your library, so it was not charged. Try again; if this keeps happening, contact support.',
      reason: 'image_persistence_failed',
      retryable: true,
    });
    return {
      job: failed,
      images: [],
      providerModel: result.model,
      provenance,
      failureKind: 'persistence',
    };
  }

  // Settled at what this call cost, not at the hold: the hold priced the
  // dearest size the model offers, the settlement prices what was made.
  const providerCostMicrousd =
    result.cost?.providerCostMicrousd ??
    imageProviderCostMicrousd(
      job.provider,
      persisted.images.length,
      job.plan.quality,
      job.model,
      inputImageCount(job),
    );
  const actualCostMicrousd = chargeMicrousdForProviderCost(providerCostMicrousd);
  let billingSettlementStatus: 'succeeded' | 'pending' | 'terminal' | null = null;
  try {
    const settlement = await finalizeManagedUsageRequest({
      ...reservationForImageJob(input.db, job),
      outcome: 'completed',
      actualCostMicrousd,
      providerCostMicrousd,
      ...(result.cost?.basis === 'usage'
        ? { providerReportedCostMicrousd: result.cost.providerCostMicrousd }
        : {}),
      usage: usageFor(job, {
        outputCount: persisted.images.length,
        costBasis: result.cost?.basis ?? 'estimate',
        ...(result.cost?.usage
          ? {
              inputTokens: result.cost.usage.inputTextTokens + result.cost.usage.inputImageTokens,
              inputImageTokens: result.cost.usage.inputImageTokens,
              outputTokens: result.cost.usage.outputTokens,
            }
          : {}),
      }),
    });
    billingSettlementStatus = settlement.settlementStatus;
  } catch (error) {
    logger.error(
      { event: 'image_completion_settlement_unrecorded', error, jobId: job.id },
      'Image job completion settlement could not be persisted',
    );
  }

  const completed = await completeImageGenerationJob({
    db: input.db,
    jobId: job.id,
    claimToken,
    assetIds: persisted.assetIds,
    actualCostMicrousd,
    billingSettlementStatus,
  });

  logger.info(
    {
      userId: job.userId,
      jobId: job.id,
      provider: job.provider,
      model: result.model,
      attempt: job.attempts,
      actualCostMicrousd,
    },
    'Durable image job delivered',
  );

  return {
    job: completed,
    images: persisted.images,
    providerModel: result.model,
    provenance,
  };
}

export type PublicImageJobStatus = 'queued' | 'processing' | 'completed' | 'failed' | 'canceled';

export interface PublicImageJobSnapshot {
  success: boolean;
  job_id: string;
  status: PublicImageJobStatus;
  provider: string;
  model: string;
  attempts: number;
  max_attempts: number;
  retryable: boolean;
  image_count: number;
  images: GeneratedImage[];
  error?: string;
  provenance?: AiGeneratedProvenance[];
}

export function publicImageJobSnapshot(
  job: ImageGenerationJob,
  images: GeneratedImage[],
): PublicImageJobSnapshot {
  return {
    success: job.status !== 'failed' && job.status !== 'canceled',
    job_id: job.id,
    status: job.status,
    provider: job.provider,
    model: job.model,
    attempts: job.attempts,
    max_attempts: job.maxAttempts,
    retryable: isImageGenerationJobRetryable(job),
    image_count: job.imageCount,
    images,
    ...(job.publicError ? { error: job.publicError } : {}),
  };
}

/**
 * Whether another attempt is owed: nothing holds the claim, the backoff has
 * elapsed, and the job is neither terminal nor out of attempts. This is what a
 * status poll uses to decide it has found work an interrupted request left. A
 * failed attempt was reported, so it owes nothing until the person asks again.
 */
export function isImageJobAttemptDue(job: ImageGenerationJob, now: number): boolean {
  if (job.terminalAt !== null || job.cancelRequestedAt !== null) return false;
  if (job.status === 'failed') return false;
  if (job.attempts >= job.maxAttempts) return false;
  if (Date.parse(job.nextAttemptAt) > now) return false;
  return job.claimExpiresAt === null || Date.parse(job.claimExpiresAt) <= now;
}

/** The delivered candidates as authenticated library URLs. */
export async function imageJobDeliveredImages(
  db: DatabaseAdapter,
  job: ImageGenerationJob,
): Promise<GeneratedImage[]> {
  if (job.status !== 'completed') return [];
  const assetIds = await listImageGenerationJobAssetIds(db, job.id);
  return assetIds.map((assetId) => ({ url: authenticatedMediaUrl(assetId) }));
}
