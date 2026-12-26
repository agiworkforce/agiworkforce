import 'server-only';

import { liveVoiceBackendUsageEntryOf } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { getModelMetadataById } from '@agiworkforce/types';
import { logger } from '@/lib/logger';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import { isManagedProviderId } from '@/lib/server/provider-endpoints';
import { ledgerCentsFromMicrousd } from '@/lib/services/credit-service';
import {
  recordProviderCostEvent,
  resolveCogsCapability,
  resolveCogsUnits,
} from '@/lib/services/cogs-ledger-service';
import {
  LIVE_SESSION_PROVIDER_COST_SOURCE,
  LIVE_VOICE_BLOCK_SECONDS,
  LIVE_VOICE_FEATURE,
  LIVE_VOICE_LEASE_SECONDS,
  liveSessionChargeMicrousd,
  liveSessionProviderCostMicrousd,
} from '@/lib/voice/live-voice-billing';
import type { LiveVoiceBackendUsage } from '@/lib/voice/live-voice-backend-cost';
import {
  endProviderLiveSession,
  LiveSessionEndError,
  liveVoiceProviderApiKey,
  type LiveSessionEnd,
} from '@/lib/voice/live-voice-provider-session';
import {
  LIVE_VOICE_RATE_CARD_FEATURE,
  providerUsageSplit,
  settleVoiceSession,
} from './voice-session-settlement';
import {
  closeExpiredVoiceSessions,
  closeVoiceSessionsPastFunding,
  getVoiceSessionByProviderId,
  listUnfinishedVoiceSessions,
  recordVoiceBackendUsage,
  recordVoiceProviderEnd,
  recordVoiceProviderEndAttempt,
  type VoiceProviderEndResult,
  type VoiceSessionRecord,
} from './voice-session-store';

/**
 * How long past its funded time a session may run before the server ends it.
 * The tab asks for the next minute fifteen seconds before the current one runs
 * out and counts from when it received the session, which is after the row's
 * `started_at`; this covers that request's round trip and clock drift, not
 * more conversation.
 */
export const LIVE_VOICE_CUTOFF_GRACE_SECONDS = 10;

/**
 * Attempts at ending a session the server itself decided is over. A running
 * session accepts the sideband, so repeated refusals mean it has already
 * ended; past this many the row is marked unreachable and an error logged.
 */
export const LIVE_VOICE_PROVIDER_END_ATTEMPTS = 3;

/**
 * How long the invocation that ends a call stays attached for a reply its
 * backend is still writing, which the provider finishes and bills after the
 * close. With the longest wait for a funded time before it, this fits the
 * lifetime the live voice routes declare. Anything else that ends a call has no
 * such time to give and leaves an unfinished reply to a later attempt.
 */
export const LIVE_VOICE_FINAL_REPLY_WAIT_MS = 150_000;

/** How long after its close a call waits, unsettled, for a reply the server heard start. */
const OPEN_REPLY_SETTLE_LIMIT_MS = 240_000;

/** The server closed the call because its backend spent all the account could pay for. */
export const BACKEND_UNFUNDED_CLOSE_REASON = 'usage_spent';

/**
 * The reasons the server closes a row with. Any other reason came from a tab,
 * which ends its own provider session before reporting it, so a refused
 * attach there means the session is already gone; a live one accepts it.
 */
const SERVER_CLOSE_REASONS = new Set([
  'funded_time_ended',
  'expired',
  'superseded',
  'conversation_deleted',
  BACKEND_UNFUNDED_CLOSE_REASON,
]);

const RECONCILE_BATCH = 100;

export type VoiceProviderEnder = (
  record: VoiceSessionRecord,
  listen?: { onResponseEvent: (event: unknown) => void; waitMs?: number },
) => Promise<LiveSessionEnd>;

/** What the tab said when it hung up, which only fills in for what the server did not hear. */
export interface VoiceCloseReport {
  reportedSeconds: number;
  backend: LiveVoiceBackendUsage | null;
}

export interface VoiceReconcileSummary {
  cutOff: number;
  expired: number;
  providerEnded: number;
  settled: number;
  pending: number;
}

export const endVoiceSessionAtProvider: VoiceProviderEnder = async (record, listen) => {
  if (!isManagedProviderId(record.provider)) {
    throw new LiveSessionEndError(`No managed provider ${record.provider} to end the session at`);
  }
  const apiKey = liveVoiceProviderApiKey(record.provider);
  if (!apiKey) {
    throw new LiveSessionEndError(`No key is configured to end ${record.provider} live sessions`);
  }
  return endProviderLiveSession({
    provider: record.provider,
    providerSessionId: record.providerSessionId,
    apiKey,
    ...(listen ? { onResponseEvent: listen.onResponseEvent } : {}),
    ...(listen?.waitMs === undefined ? {} : { timeoutMs: listen.waitMs }),
  });
};

/**
 * What the provider billed past what the account was: the seconds the server
 * could not stop sooner (a tab that kept talking past its funded time, the
 * grace above, the provider counting from before our record existed). The
 * company pays it and no customer is charged for it, so it is its own cost
 * row at a zero bill, keyed per session so a retry cannot count it twice.
 */
async function recordProviderOverrun(db: DatabaseAdapter, record: VoiceSessionRecord) {
  const providerSeconds = record.providerUsageSeconds;
  const billedSeconds = record.billedSeconds;
  if (providerSeconds === null || billedSeconds === null) return;
  const overrunSeconds = providerSeconds - billedSeconds;
  if (overrunSeconds <= 0) return;
  const providerCostMicrousd = liveSessionProviderCostMicrousd(overrunSeconds, record.modelId);
  if (providerCostMicrousd === null || providerCostMicrousd <= 0) return;
  const usage = {
    operation: 'voice_live_session',
    quotaFeature: LIVE_VOICE_FEATURE,
    provider: record.provider,
    model: record.modelId,
    providerSku: getModelMetadataById(record.modelId)?.apiModelId ?? record.modelId,
    sessionId: record.providerSessionId,
    providerUsageSeconds: providerSeconds,
    ...providerUsageSplit(record),
    billedSeconds,
    overrunSeconds,
    funding: 'company_absorbed',
    reason: 'provider_overrun',
    closeReason: record.closeReason,
    providerCostMicrousd,
    // What those seconds would have charged the account: the shortfall the
    // cost-of-goods summary reports as uncollected.
    uncollectedMicrousd: liveSessionChargeMicrousd(overrunSeconds, record.modelId) ?? 0,
    costSource: LIVE_SESSION_PROVIDER_COST_SOURCE,
  };
  const capability = resolveCogsCapability(usage);
  const { unitBasis, units } = resolveCogsUnits(capability, usage);
  await recordProviderCostEvent(
    {
      userId: record.userId,
      organizationId: record.organizationId,
      capability,
      provider: record.provider,
      model: record.modelId,
      unitBasis,
      units,
      providerCostCents: ledgerCentsFromMicrousd(providerCostMicrousd),
      providerEstimatedCostMicrousd: providerCostMicrousd,
      customerCanonicalMicrousd: 0,
      billedCents: 0,
      sourceRef: `voice_provider_overrun:${record.userId}:${record.id}`,
      taskOutcome: 'delivered',
      taskRef: record.id,
      surface: record.surface,
      feature: LIVE_VOICE_RATE_CARD_FEATURE,
      metadata: usage,
    },
    db,
  );
  logger.warn(
    {
      event: 'live_voice_provider_overrun',
      userId: record.userId,
      voiceSessionId: record.id,
      providerSeconds,
      billedSeconds,
      providerCostMicrousd,
      closeReason: record.closeReason,
    },
    'The provider billed a live voice session past what its account was charged',
  );
}

/** Whether the server heard a reply of a just-closed call start and has yet to hear it end. */
async function heldForOpenReply(db: DatabaseAdapter, record: VoiceSessionRecord): Promise<boolean> {
  const current = await getVoiceSessionByProviderId(db, record.userId, record.providerSessionId);
  if (!current?.backendReplyOpen || current.closedAt === null) return false;
  return Date.now() - Date.parse(current.closedAt) < OPEN_REPLY_SETTLE_LIMIT_MS;
}

/**
 * Ends the session at the provider, stores what its last reply used, and
 * records the end. `null` leaves the end to a later attempt; `replying` also
 * leaves the settlement, because what the call used is not known yet.
 */
async function endAtProvider(
  db: DatabaseAdapter,
  record: VoiceSessionRecord,
  endProvider: VoiceProviderEnder,
  waitMs: number | undefined,
): Promise<VoiceSessionRecord | 'replying' | null> {
  let result: VoiceProviderEndResult;
  let usageSeconds: number | null = null;
  let activeSeconds: number | null = null;
  let standbySeconds: number | null = null;
  let attemptCounted = false;
  let stored: Promise<unknown> = Promise.resolve();
  const onResponseEvent = (event: unknown): void => {
    const entry = liveVoiceBackendUsageEntryOf(event);
    if (!entry) return;
    stored = stored
      .then(() =>
        recordVoiceBackendUsage({ db, userId: record.userId, voiceSessionId: record.id, entry }),
      )
      .catch((error: unknown) => {
        logger.error(
          {
            event: 'live_voice_backend_unmetered',
            error,
            userId: record.userId,
            voiceSessionId: record.id,
          },
          'What the last reply of a live voice call used could not be stored',
        );
      });
  };
  try {
    const ended = await endProvider(record, {
      onResponseEvent,
      ...(waitMs === undefined ? {} : { waitMs }),
    });
    await stored;
    if (ended.result === 'unconfirmed' && (await heldForOpenReply(db, record))) return 'replying';
    result = ended.result;
    if (ended.result === 'closed') {
      usageSeconds = ended.usageSeconds;
      activeSeconds = ended.activeSeconds ?? null;
      standbySeconds = ended.standbySeconds ?? null;
    }
  } catch (error) {
    if (!(error instanceof LiveSessionEndError)) throw error;
    if (await heldForOpenReply(db, record)) return 'replying';
    const attempts =
      (await recordVoiceProviderEndAttempt({ db, record })) ?? record.providerEndAttempts + 1;
    attemptCounted = true;
    const tabClosedIt = !SERVER_CLOSE_REASONS.has(record.closeReason ?? 'expired');
    if (tabClosedIt) {
      result = 'not_found';
    } else if (attempts >= LIVE_VOICE_PROVIDER_END_ATTEMPTS) {
      logger.error(
        {
          event: 'live_voice_provider_end_unreachable',
          error,
          userId: record.userId,
          voiceSessionId: record.id,
          attempts,
          closeReason: record.closeReason,
        },
        'A live voice session could not be ended at the provider; it runs until the provider ends it',
      );
      result = 'unreachable';
    } else {
      logger.warn(
        {
          event: 'live_voice_provider_end_retry',
          error,
          userId: record.userId,
          voiceSessionId: record.id,
          attempts,
        },
        'A live voice session could not be ended at the provider yet; it is retried',
      );
      return null;
    }
  }
  const ended = await recordVoiceProviderEnd({
    db,
    record,
    result,
    usageSeconds,
    activeSeconds,
    standbySeconds,
    countAttempt: !attemptCounted,
  });
  // Another invocation recorded the end first, so the row holds more than was read here.
  return ended ?? getVoiceSessionByProviderId(db, record.userId, record.providerSessionId);
}

/**
 * Finishes one closed session: ends it at the provider, settles it, and
 * records what the provider billed past the settlement. Each step is retried
 * on its own by the next reconcile while its mark is missing.
 */
async function finishVoiceSession(input: {
  db: DatabaseAdapter;
  record: VoiceSessionRecord;
  backendModelFor: (record: VoiceSessionRecord) => Promise<string>;
  endProvider: VoiceProviderEnder;
  finalReplyWaitMs?: number;
  report?: VoiceCloseReport;
}): Promise<{ providerEnded: boolean; settled: boolean; pending: boolean }> {
  let record = input.record;
  let pending = false;
  let providerEnded = false;
  let settled = false;
  if (record.providerEndedAt === null) {
    try {
      const ended = await endAtProvider(
        input.db,
        record,
        input.endProvider,
        input.finalReplyWaitMs,
      );
      if (ended === 'replying') return { providerEnded, settled, pending: true };
      if (ended) {
        record = ended;
        providerEnded = true;
      } else {
        pending = true;
      }
    } catch (error) {
      pending = true;
      logger.error(
        {
          event: 'live_voice_provider_end_failed',
          error,
          userId: record.userId,
          voiceSessionId: record.id,
        },
        'A live voice session provider end could not be recorded',
      );
    }
  }
  if (record.settledAt === null) {
    try {
      const settlement = await settleVoiceSession({
        db: input.db,
        record,
        // A session records the backend it was priced at (0447); only a row
        // from before that falls back to what the caller derives from the plan.
        backendModelId: record.backendPriceModelId ?? (await input.backendModelFor(record)),
        reason: record.closeReason ?? 'expired',
        ...input.report,
      });
      logger.info(
        {
          userId: record.userId,
          sessionId: record.providerSessionId,
          billedSeconds: settlement.billedSeconds,
          actualCostMicrousd: settlement.actualCostMicrousd,
          reason: record.closeReason,
          // True when a reply's usage never reached the server, so it is not in the charge.
          backendReplyUnheard: record.backendReplyOpen,
        },
        'Live voice session settled',
      );
      record = {
        ...record,
        billedSeconds: settlement.billedSeconds,
        settledAt: new Date().toISOString(),
      };
      settled = true;
    } catch (error) {
      pending = true;
      logger.error(
        {
          event: 'voice_session_settlement_failed',
          error,
          userId: record.userId,
          voiceSessionId: record.id,
        },
        'A closed voice session could not be settled; it is retried',
      );
    }
  }
  if (record.settledAt !== null && record.providerUsageSeconds !== null) {
    try {
      await recordProviderOverrun(input.db, record);
    } catch (error) {
      pending = true;
      logger.error(
        {
          event: 'live_voice_provider_overrun_unrecorded',
          error,
          userId: record.userId,
          voiceSessionId: record.id,
        },
        'What the provider billed past a voice settlement could not be recorded',
      );
    }
  }
  return { providerEnded, settled, pending };
}

/**
 * The one place a live voice session is brought to its end on the server:
 * a running session past its funded time is closed, one silent for a lease is
 * closed at its last check-in, and every closed session still missing its
 * provider end or its settlement is finished. One user's sessions from a
 * request or a job, or every user's from the sweep, each finished as its owner.
 */
export async function reconcileVoiceSessions(input: {
  db: DatabaseAdapter;
  userId: string | null;
  voiceSessionId?: string | null;
  claimOwner?: boolean;
  backendModelFor: (record: VoiceSessionRecord) => Promise<string>;
  endProvider?: VoiceProviderEnder;
  /** Given by an invocation that can stay for the reply a call was closed in the middle of. */
  finalReplyWaitMs?: number;
  /** The tab's own report of the one session named by `voiceSessionId`. */
  report?: VoiceCloseReport;
  limit?: number;
}): Promise<VoiceReconcileSummary> {
  const limit = input.limit ?? RECONCILE_BATCH;
  const scope = {
    db: input.db,
    userId: input.userId,
    voiceSessionId: input.voiceSessionId ?? null,
  };
  const cutOff = await closeVoiceSessionsPastFunding({
    ...scope,
    blockSeconds: LIVE_VOICE_BLOCK_SECONDS,
    graceSeconds: LIVE_VOICE_CUTOFF_GRACE_SECONDS,
    limit,
  });
  for (const record of cutOff) {
    logger.warn(
      {
        event: 'live_voice_funded_cutoff',
        userId: record.userId,
        voiceSessionId: record.id,
        fundedSeconds: record.fundedSeconds,
      },
      'A live voice session ran past its funded time; the server is ending it',
    );
  }
  const expired = input.voiceSessionId
    ? []
    : await closeExpiredVoiceSessions({
        db: input.db,
        userId: input.userId,
        maxOpenSeconds: LIVE_VOICE_LEASE_SECONDS,
        limit,
      });
  const unfinished = await listUnfinishedVoiceSessions({ ...scope, limit });
  const summary: VoiceReconcileSummary = {
    cutOff: cutOff.length,
    expired: expired.length,
    providerEnded: 0,
    settled: 0,
    pending: 0,
  };
  for (const record of unfinished) {
    const db = input.claimOwner
      ? createClaimedUserScopedDb(input.db, {
          userId: record.userId,
          organizationId: record.organizationId,
        })
      : input.db;
    const outcome = await finishVoiceSession({
      db,
      record,
      backendModelFor: input.backendModelFor,
      endProvider: input.endProvider ?? endVoiceSessionAtProvider,
      ...(input.finalReplyWaitMs === undefined ? {} : { finalReplyWaitMs: input.finalReplyWaitMs }),
      ...(input.report ? { report: input.report } : {}),
    });
    if (outcome.providerEnded) summary.providerEnded += 1;
    if (outcome.settled) summary.settled += 1;
    if (outcome.pending) summary.pending += 1;
  }
  return summary;
}

/**
 * Brings one user's sessions, or every user's from the sweep, to their end:
 * past their funded time or silent for a lease, then ended at the provider
 * and settled. Returns how many sessions it settled.
 */
export async function settleAbandonedVoiceSessions(input: {
  db: DatabaseAdapter;
  userId: string | null;
  backendModelFor: (record: VoiceSessionRecord) => Promise<string>;
  limit?: number;
  claimOwner?: boolean;
}): Promise<number> {
  const summary = await reconcileVoiceSessions({
    db: input.db,
    userId: input.userId,
    backendModelFor: input.backendModelFor,
    ...(input.claimOwner === undefined ? {} : { claimOwner: input.claimOwner }),
    ...(input.limit === undefined ? {} : { limit: input.limit }),
  });
  return summary.settled;
}
