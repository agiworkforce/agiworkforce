import 'server-only';

import { setTimeout as delay } from 'node:timers/promises';
import { after } from 'next/server';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { JobHandlerContext } from '@/lib/jobs/job-drain';
import { enqueueJob, PermanentJobError } from '@/lib/jobs/job-service';
import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import { LIVE_VOICE_BLOCK_SECONDS } from '@/lib/voice/live-voice-billing';
import {
  BACKEND_UNFUNDED_CLOSE_REASON,
  LIVE_VOICE_CUTOFF_GRACE_SECONDS,
  LIVE_VOICE_FINAL_REPLY_WAIT_MS,
  reconcileVoiceSessions,
  type VoiceCloseReport,
  type VoiceReconcileSummary,
} from './voice-session-reconcile';
import { voiceSessionSettlementBackend } from './voice-session-backend';
import { startVoiceBackendMeter } from './voice-session-meter';
import {
  closeVoiceSession,
  readVoiceSessionFundingClock,
  type VoiceSessionDb,
  type VoiceSessionFundingClock,
  type VoiceSessionRecord,
} from './voice-session-store';

export const VOICE_FUNDING_CHECK_JOB = 'voice.funding-check' as const;

/**
 * The longest this invocation keeps itself alive to end a session at its
 * funded time, counted in the time it has waited. A block is a minute, the tab
 * extends fifteen seconds early and the grace is ten, so a deadline is never
 * further than this; one that is falls to the queued check alone.
 */
const IN_PROCESS_CHECK_LIMIT_MS = 100_000;

/**
 * How many times one invocation checks a session it armed for. A check that
 * lands before the database's deadline closes nothing, so the invocation waits
 * the time the database still reports and checks again, this many times at most.
 */
const IN_PROCESS_CHECKS = 4;

/** What a check is armed for: enough to end the session and to listen to it until then. */
type ScheduledVoiceSession = Pick<
  VoiceSessionRecord,
  'id' | 'userId' | 'organizationId' | 'provider' | 'providerSessionId'
>;

/** Ends and settles one session if it is past its funded time or closed and unfinished. */
export function checkVoiceSessionFunding(input: {
  db: DatabaseAdapter;
  userId: string;
  voiceSessionId: string;
  finalReplyWaitMs?: number;
  report?: VoiceCloseReport;
}): Promise<VoiceReconcileSummary> {
  return reconcileVoiceSessions({
    db: input.db,
    userId: input.userId,
    voiceSessionId: input.voiceSessionId,
    claimOwner: true,
    backendModelFor: (record) => voiceSessionSettlementBackend(input.db, record),
    ...(input.finalReplyWaitMs === undefined ? {} : { finalReplyWaitMs: input.finalReplyWaitMs }),
    ...(input.report ? { report: input.report } : {}),
  });
}

/**
 * Whether funding a call through `fundedSeconds` now would leave it running
 * past the time any invocation listens to it. An extension is what keeps the
 * server listening, so one that comes long before the time it adds has to wait:
 * otherwise a client could fund the whole call at once and spend unheard.
 */
export async function voiceExtensionIsEarly(
  db: VoiceSessionDb,
  record: Pick<VoiceSessionRecord, 'id' | 'userId'>,
  fundedSeconds: number,
): Promise<boolean> {
  const clock = await readFundingClock(
    db,
    { userId: record.userId, voiceSessionId: record.id },
    fundedSeconds,
  );
  return clock !== null && clock.remainingMs > IN_PROCESS_CHECK_LIMIT_MS;
}

function readFundingClock(
  db: VoiceSessionDb,
  session: { userId: string; voiceSessionId: string },
  fundedSeconds: number,
): Promise<VoiceSessionFundingClock | null> {
  return readVoiceSessionFundingClock({
    db,
    userId: session.userId,
    voiceSessionId: session.voiceSessionId,
    fundedSeconds,
    blockSeconds: LIVE_VOICE_BLOCK_SECONDS,
    graceSeconds: LIVE_VOICE_CUTOFF_GRACE_SECONDS,
  });
}

/**
 * Whether the session still runs on the funding a check was armed for. One an
 * extension has raised is the extension's own check to end; one that is closed
 * needs no funded-time check.
 */
function stillOnFunding(clock: VoiceSessionFundingClock, fundedSeconds: number): boolean {
  if (clock.status !== 'active') return false;
  return clock.fundedSeconds === null || clock.fundedSeconds <= fundedSeconds;
}

/** Ends a running session now because its backend spent what the account can pay for. */
async function endUnfundedSession(record: VoiceSessionRecord): Promise<void> {
  const db = getNeonDb();
  await closeVoiceSession({
    db,
    userId: record.userId,
    providerSessionId: record.providerSessionId,
    reason: BACKEND_UNFUNDED_CLOSE_REASON,
  });
  await checkVoiceSessionFunding({
    db,
    userId: record.userId,
    voiceSessionId: record.id,
    finalReplyWaitMs: LIVE_VOICE_FINAL_REPLY_WAIT_MS,
  });
}

/**
 * The in-process half of {@link scheduleVoiceFundingCheck}: while it waits for
 * the funded time it meters the session's backend, so the server listens to a
 * call for as long as it funds it. Every wait is a duration the database
 * reported, so neither the application clock nor how a timestamp survives the
 * driver decides when the check runs.
 */
async function endAtFundedTime(
  input: Parameters<typeof waitAndEndAtFundedTime>[0] & { record: ScheduledVoiceSession },
): Promise<void> {
  const meter = startVoiceBackendMeter({ record: input.record, endSession: endUnfundedSession });
  try {
    await waitAndEndAtFundedTime(input, () => meter.stop());
  } finally {
    await meter.stop();
  }
}

async function waitAndEndAtFundedTime(
  input: {
    record: Pick<VoiceSessionRecord, 'id' | 'userId'>;
    fundedSeconds: number;
    /** Null when scheduling could not read the deadline; it is read here first. */
    firstWaitMs: number | null;
  },
  /** Runs before each check, so a session it ends is settled with everything heard of it. */
  beforeCheck: () => Promise<void>,
): Promise<void> {
  const session = { userId: input.record.userId, voiceSessionId: input.record.id };
  let waitMs = input.firstWaitMs;
  let waitedMs = 0;
  for (let check = 1; check <= IN_PROCESS_CHECKS; check += 1) {
    let clock: VoiceSessionFundingClock | null = null;
    try {
      const db = getNeonDb();
      if (waitMs === null) {
        clock = await readFundingClock(db, session, input.fundedSeconds);
        if (!clock || clock.remainingMs > IN_PROCESS_CHECK_LIMIT_MS) return;
        waitMs = Math.max(0, clock.remainingMs);
      }
      if (waitMs > 0) {
        await delay(waitMs);
        waitedMs += waitMs;
      }
      await beforeCheck();
      const summary = await checkVoiceSessionFunding({
        db,
        ...session,
        finalReplyWaitMs: LIVE_VOICE_FINAL_REPLY_WAIT_MS,
      });
      if (summary.cutOff > 0) return;
      clock = await readFundingClock(db, session, input.fundedSeconds);
    } catch (error) {
      logger.error(
        { event: 'live_voice_funding_check_failed', error, voiceSessionId: session.voiceSessionId },
        'The in-process funded-time check failed; the queued check retries it',
      );
      return;
    }
    if (!clock || !stillOnFunding(clock, input.fundedSeconds)) return;
    waitMs = Math.max(0, clock.remainingMs);
    if (waitedMs + waitMs > IN_PROCESS_CHECK_LIMIT_MS) return;
  }
  logger.warn(
    {
      event: 'live_voice_funding_check_unfinished',
      voiceSessionId: session.voiceSessionId,
      checks: IN_PROCESS_CHECKS,
    },
    'The in-process funded-time check found the session not yet due after every check; the queued check remains',
  );
}

/**
 * Arranges for the server to end a session when the time it is now funded
 * for runs out, whatever its tab does. Two ways, because either alone can
 * fail: this invocation waits for the deadline after it answers, which ends a
 * session within the grace of its funded time, and a queued check at the
 * same deadline catches the case where the platform stops the invocation
 * first. The reservation sweep remains the last backstop. The deadline is the
 * database's, the clock the close itself is decided on.
 */
export async function scheduleVoiceFundingCheck(input: {
  db: DatabaseAdapter;
  record: ScheduledVoiceSession;
  fundedSeconds: number;
}): Promise<void> {
  const { record } = input;
  const fundedSeconds = Math.max(1, Math.trunc(input.fundedSeconds));
  let clock: VoiceSessionFundingClock | null = null;
  try {
    clock = await readFundingClock(
      input.db,
      { userId: record.userId, voiceSessionId: record.id },
      fundedSeconds,
    );
  } catch (error) {
    logger.error(
      { event: 'live_voice_funding_deadline_unread', error, voiceSessionId: record.id },
      'The funded deadline of a voice session could not be read; both checks read it again later',
    );
  }
  try {
    await enqueueJob(input.db, {
      kind: VOICE_FUNDING_CHECK_JOB,
      userId: record.userId,
      organizationId: record.organizationId,
      payload: { voiceSessionId: record.id, fundedSeconds },
      // Unread, the job runs at the next drain and, while the database says the
      // session is not yet due, fails so the queue retries it.
      runAfter: clock ? new Date(clock.deadlineMs) : null,
      idempotencyKey: `voice-funding:${record.id}:${fundedSeconds}`,
    });
  } catch (error) {
    logger.error(
      { event: 'live_voice_funding_check_unqueued', error, voiceSessionId: record.id },
      'The funded-time check for a voice session could not be queued; the in-process check and the sweep remain',
    );
  }
  if (clock && clock.remainingMs > IN_PROCESS_CHECK_LIMIT_MS) return;
  const firstWaitMs = clock ? clock.remainingMs : null;
  after(() => endAtFundedTime({ record, fundedSeconds, firstWaitMs }));
}

/**
 * Finishes a session that was just closed: ends it at the provider, hears what
 * its last reply used, and settles it. The queued attempt runs once this
 * invocation's own has had its time.
 */
export async function scheduleVoiceSessionFinish(input: {
  db: DatabaseAdapter;
  record: Pick<VoiceSessionRecord, 'id' | 'userId' | 'organizationId'>;
  report?: VoiceCloseReport;
}): Promise<void> {
  const { record } = input;
  try {
    await enqueueJob(input.db, {
      kind: VOICE_FUNDING_CHECK_JOB,
      userId: record.userId,
      organizationId: record.organizationId,
      payload: { voiceSessionId: record.id },
      runAfter: new Date(Date.now() + LIVE_VOICE_FINAL_REPLY_WAIT_MS),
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
        finalReplyWaitMs: LIVE_VOICE_FINAL_REPLY_WAIT_MS,
        ...(input.report ? { report: input.report } : {}),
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
  // A funded-time check names the funding it was queued for; a finishing job
  // does not. One claimed while the session still runs on that funding, before
  // the database's deadline or racing it, retries rather than succeeding over
  // a session nothing else will end. One an extension superseded ends here.
  const fundedSeconds = context.job.payload['fundedSeconds'];
  if (summary.cutOff === 0 && typeof fundedSeconds === 'number') {
    const clock = await readFundingClock(context.db, { userId, voiceSessionId }, fundedSeconds);
    if (clock && stillOnFunding(clock, fundedSeconds)) {
      throw new Error(
        'The voice session is not yet past the funded time this check is for; retrying',
      );
    }
  }
  return { voiceSessionId, ...summary };
}
