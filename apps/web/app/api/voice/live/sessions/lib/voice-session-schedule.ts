import 'server-only';

import { setTimeout as delay } from 'node:timers/promises';
import { after } from 'next/server';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { getVoiceLiveBackendModel } from '@agiworkforce/types';
import type { JobHandlerContext } from '@/lib/jobs/job-drain';
import { enqueueJob, PermanentJobError } from '@/lib/jobs/job-service';
import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import {
  reconcileVoiceSessions,
  voiceSessionFundedDeadlineMs,
  type VoiceReconcileSummary,
} from './voice-session-reconcile';
import type { VoiceSessionRecord } from './voice-session-store';

export const VOICE_FUNDING_CHECK_JOB = 'voice.funding-check' as const;

/**
 * The longest this invocation keeps itself alive to end a session at its
 * funded time. A block is a minute, the tab extends fifteen seconds early and
 * the grace is ten, so a deadline is never further than this; one that is
 * falls to the queued check alone.
 */
const IN_PROCESS_CHECK_LIMIT_MS = 100_000;

async function backendModelFor(db: DatabaseAdapter, record: VoiceSessionRecord): Promise<string> {
  try {
    return getVoiceLiveBackendModel((await resolveEntitlementBundle(db, record.userId)).plan);
  } catch (error) {
    logger.error(
      { error, userId: record.userId, voiceSessionId: record.id },
      'Live voice plan could not be read while finishing a session; the backend is priced at the free-tier model',
    );
    return getVoiceLiveBackendModel(null);
  }
}

/** Ends and settles one session if it is past its funded time or closed and unfinished. */
export function checkVoiceSessionFunding(input: {
  db: DatabaseAdapter;
  userId: string;
  voiceSessionId: string;
}): Promise<VoiceReconcileSummary> {
  return reconcileVoiceSessions({
    db: input.db,
    userId: input.userId,
    voiceSessionId: input.voiceSessionId,
    claimOwner: true,
    backendModelFor: (record) => backendModelFor(input.db, record),
  });
}

/**
 * Arranges for the server to end a session when the time it is now funded
 * for runs out, whatever its tab does. Two ways, because either alone can
 * fail: this invocation waits for the deadline after it answers, which ends a
 * session within the grace of its funded time, and a queued check at the
 * same deadline catches the case where the platform stops the invocation
 * first. The reservation sweep remains the last backstop.
 */
export async function scheduleVoiceFundingCheck(input: {
  db: DatabaseAdapter;
  record: Pick<VoiceSessionRecord, 'id' | 'userId' | 'organizationId' | 'startedAt'>;
  fundedSeconds: number;
}): Promise<void> {
  const { record } = input;
  const deadlineMs = voiceSessionFundedDeadlineMs({
    startedAt: record.startedAt,
    fundedSeconds: input.fundedSeconds,
  });
  if (!Number.isFinite(deadlineMs)) return;
  try {
    await enqueueJob(input.db, {
      kind: VOICE_FUNDING_CHECK_JOB,
      userId: record.userId,
      organizationId: record.organizationId,
      payload: { voiceSessionId: record.id },
      runAfter: new Date(deadlineMs),
      idempotencyKey: `voice-funding:${record.id}:${Math.trunc(input.fundedSeconds)}`,
    });
  } catch (error) {
    logger.error(
      { event: 'live_voice_funding_check_unqueued', error, voiceSessionId: record.id },
      'The funded-time check for a voice session could not be queued; the in-process check and the sweep remain',
    );
  }
  const waitMs = deadlineMs - Date.now();
  if (waitMs > IN_PROCESS_CHECK_LIMIT_MS) return;
  after(async () => {
    if (waitMs > 0) await delay(waitMs);
    try {
      await checkVoiceSessionFunding({
        db: getNeonDb(),
        userId: record.userId,
        voiceSessionId: record.id,
      });
    } catch (error) {
      logger.error(
        { event: 'live_voice_funding_check_failed', error, voiceSessionId: record.id },
        'The in-process funded-time check failed; the queued check retries it',
      );
    }
  });
}

/** Finishes a session the server just closed: ends it at the provider and retries its settlement. */
export async function scheduleVoiceSessionFinish(input: {
  db: DatabaseAdapter;
  record: Pick<VoiceSessionRecord, 'id' | 'userId' | 'organizationId'>;
}): Promise<void> {
  const { record } = input;
  try {
    await enqueueJob(input.db, {
      kind: VOICE_FUNDING_CHECK_JOB,
      userId: record.userId,
      organizationId: record.organizationId,
      payload: { voiceSessionId: record.id },
      idempotencyKey: `voice-finish:${record.id}`,
    });
  } catch (error) {
    logger.error(
      { event: 'live_voice_finish_unqueued', error, voiceSessionId: record.id },
      'Finishing a closed voice session could not be queued; the in-process attempt and the sweep remain',
    );
  }
  after(async () => {
    try {
      await checkVoiceSessionFunding({
        db: getNeonDb(),
        userId: record.userId,
        voiceSessionId: record.id,
      });
    } catch (error) {
      logger.error(
        { event: 'live_voice_finish_failed', error, voiceSessionId: record.id },
        'Finishing a closed voice session failed; the queued job retries it',
      );
    }
  });
}

/** The queued funded-time check: throws while anything is left, so the queue retries it. */
export async function runVoiceFundingCheckJob(
  context: JobHandlerContext,
): Promise<Record<string, unknown>> {
  const userId = context.job.userId;
  const voiceSessionId = context.job.payload['voiceSessionId'];
  if (!userId || typeof voiceSessionId !== 'string' || voiceSessionId.length === 0) {
    throw new PermanentJobError('The voice funding check names no session');
  }
  const summary = await checkVoiceSessionFunding({ db: context.db, userId, voiceSessionId });
  if (summary.pending > 0) {
    throw new Error('The voice session is not finished yet; retrying');
  }
  return { voiceSessionId, ...summary };
}
