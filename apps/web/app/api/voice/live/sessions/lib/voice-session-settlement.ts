import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  chargeMicrousdForProviderCost,
  getModelMetadataById,
  type RateCardFeature,
} from '@agiworkforce/types';
import { logger } from '@/lib/logger';
import { finalizeManagedUsageRequest } from '@/lib/services/managed-usage-request-service';
import { ledgerCentsFromMicrousd } from '@/lib/services/credit-service';
import { recordSettledProviderCost } from '@/lib/services/cogs-ledger-service';
import { settleFreeVoiceSeconds } from '@/lib/voice/free-voice-allowance';
import { recordFreeVoiceSpend } from '@/lib/voice/free-voice-program';
import {
  LIVE_SESSION_PROVIDER_COST_SOURCE,
  LIVE_VOICE_BLOCK_SECONDS,
  LIVE_VOICE_FEATURE,
  liveSessionChargeMicrousd,
  liveSessionProviderCostMicrousd,
  liveVoiceBackendAllowanceMicrousd,
  liveVoiceBlockChargeMicrousd,
} from '@/lib/voice/live-voice-billing';
import {
  priceLiveVoiceBackend,
  recordLiveVoiceBackendCost,
  type LiveVoiceBackendUsage,
} from '@/lib/voice/live-voice-backend-cost';
import { readVoiceReservation, voiceReservationIdentity } from './voice-session-budget';
import {
  markVoiceSessionSettled,
  meteredVoiceSessionSeconds,
  type VoiceSessionRecord,
} from './voice-session-store';

/** The rate-card feature the founder economics view classes live voice spend under. */
export const LIVE_VOICE_RATE_CARD_FEATURE = 'voice_live_minute' satisfies RateCardFeature;

/**
 * What the provider reported it billed, next to the seconds AGI meters: its
 * blended usage and, from GPT-Live, the active and standby split. Recorded on
 * cost rows so the two can be compared (E2E-92); nothing is priced from it.
 */
export function providerUsageSplit(
  record: Pick<
    VoiceSessionRecord,
    'providerUsageSeconds' | 'providerActiveSeconds' | 'providerStandbySeconds'
  >,
): Record<string, number> {
  return {
    ...(record.providerUsageSeconds !== null
      ? { providerUsageSeconds: record.providerUsageSeconds }
      : {}),
    ...(record.providerActiveSeconds !== null
      ? { providerActiveSeconds: record.providerActiveSeconds }
      : {}),
    ...(record.providerStandbySeconds !== null
      ? { providerStandbySeconds: record.providerStandbySeconds }
      : {}),
  };
}

export interface VoiceSettlement {
  billedSeconds: number;
  actualCostMicrousd: number;
}

/**
 * Settles a closed session's reservation at what it used: the seconds its own
 * record spans, up to the blocks it reserved, and the backend usage its tab
 * reported, priced at the backend the server chose and never below that
 * backend's allowance for the billed seconds. Never more than was reserved, so
 * a session cannot spend past the budget it was admitted on.
 */
export async function settleVoiceSession(input: {
  db: DatabaseAdapter;
  record: VoiceSessionRecord;
  backendModelId: string;
  reason: string;
  reportedSeconds?: number;
  backend?: LiveVoiceBackendUsage | null;
  nowMs?: number;
}): Promise<VoiceSettlement> {
  const { db, record } = input;
  const identity = voiceReservationIdentity(record.id);
  const model = record.modelId;
  const span = meteredVoiceSessionSeconds(record, 0, input.nowMs ?? Date.now());
  const allowanceSeconds = await settleFreeVoiceSeconds({
    db,
    userId: record.userId,
    sessionId: record.id,
    usedSeconds: span,
  });
  if (allowanceSeconds !== null) {
    await recordFreeAllowanceSessionCost(input, span, allowanceSeconds);
    await markVoiceSessionSettled({ db, record, billedSeconds: allowanceSeconds });
    return { billedSeconds: allowanceSeconds, actualCostMicrousd: 0 };
  }
  const blockCharge = liveVoiceBlockChargeMicrousd(model, input.backendModelId) ?? 0;
  let reservedMicrousd = blockCharge;
  try {
    reservedMicrousd =
      (
        await readVoiceReservation({
          db,
          userId: record.userId,
          idempotencyKey: identity.idempotencyKey,
          requestHash: identity.requestHash,
        })
      )?.reservedMicrousd ?? blockCharge;
  } catch (error) {
    logger.error(
      { error, userId: record.userId, voiceSessionId: record.id },
      'Live voice reservation could not be read; settling against one block',
    );
  }
  const reservedBlocks =
    blockCharge > 0 ? Math.max(1, Math.floor(reservedMicrousd / blockCharge)) : 1;
  const billedSeconds = Math.min(span, reservedBlocks * LIVE_VOICE_BLOCK_SECONDS);
  const backendCost = input.backend
    ? priceLiveVoiceBackend({
        provider: record.provider,
        backendModel: input.backendModelId,
        reported: input.backend,
      })
    : null;
  // The tab's backend report is untrusted, and the sweep has none, so the
  // backend is never billed below the allowance each reserved block carries.
  const backendAllowanceMicrousd = liveVoiceBackendAllowanceMicrousd(
    billedSeconds,
    input.backendModelId,
  );
  const backendProviderMicrousd = Math.max(
    backendCost?.totalMicrousd ?? 0,
    backendAllowanceMicrousd,
  );
  const actualCostMicrousd = Math.min(
    (liveSessionChargeMicrousd(billedSeconds, model) ?? 0) +
      chargeMicrousdForProviderCost(backendProviderMicrousd),
    reservedMicrousd,
  );
  const providerCostMicrousd = liveSessionProviderCostMicrousd(billedSeconds, model);
  await finalizeManagedUsageRequest({
    db,
    userId: record.userId,
    idempotencyKey: identity.idempotencyKey,
    leaseToken: identity.leaseToken,
    requestHash: identity.requestHash,
    estimatedCostMicrousd: reservedMicrousd,
    estimatedCostCents: ledgerCentsFromMicrousd(reservedMicrousd),
    quotaFeature: LIVE_VOICE_FEATURE,
    provider: record.provider,
    model,
    outcome: 'completed',
    actualCostMicrousd,
    ...(providerCostMicrousd === null ? {} : { providerCostMicrousd }),
    usage: {
      operation: 'voice_live_session',
      provider: record.provider,
      model,
      providerSku: getModelMetadataById(model)?.apiModelId ?? model,
      sessionId: record.providerSessionId,
      sessionSeconds: span,
      reportedSeconds: input.reportedSeconds ?? 0,
      billedSeconds,
      ...providerUsageSplit(record),
      reason: input.reason,
      ...(backendCost ? { backendCostMicrousd: backendCost.totalMicrousd } : {}),
      backendAllowanceMicrousd,
      ...(providerCostMicrousd === null
        ? {}
        : { providerCostMicrousd, costSource: LIVE_SESSION_PROVIDER_COST_SOURCE }),
    },
  });
  if (input.backend) {
    await recordLiveVoiceBackendCost({
      userId: record.userId,
      organizationId: record.organizationId,
      provider: record.provider,
      sessionId: record.providerSessionId,
      surface: record.surface,
      backendModel: input.backendModelId,
      reported: input.backend,
    });
  }
  await markVoiceSessionSettled({ db, record, billedSeconds });
  return { billedSeconds, actualCostMicrousd };
}

/**
 * A session the monthly allowance paid for charges its owner nothing, and what
 * the provider billed for it still has to reach the cost ledger.
 */
async function recordFreeAllowanceSessionCost(
  input: Parameters<typeof settleVoiceSession>[0],
  sessionSeconds: number,
  billedSeconds: number,
): Promise<void> {
  const { record } = input;
  const model = record.modelId;
  const providerCostMicrousd = liveSessionProviderCostMicrousd(billedSeconds, model);
  if (providerCostMicrousd !== null && billedSeconds > 0) {
    const sourceRef = `free_voice_allowance:${record.userId}:${record.id}`;
    const fundingClass = await recordFreeVoiceSpend({
      userId: record.userId,
      provider: record.provider,
      providerCostMicrousd,
      sourceRef,
    });
    await recordSettledProviderCost({
      db: input.db,
      userId: record.userId,
      organizationId: record.organizationId,
      provider: record.provider,
      model,
      actualCostCents: ledgerCentsFromMicrousd(providerCostMicrousd),
      providerEstimatedCostMicrousd: providerCostMicrousd,
      customerCanonicalMicrousd: 0,
      billedCents: 0,
      fundingClass,
      sourceRef,
      feature: LIVE_VOICE_RATE_CARD_FEATURE,
      taskOutcome: 'delivered',
      taskRef: record.id,
      usage: {
        operation: 'voice_live_session',
        quotaFeature: LIVE_VOICE_FEATURE,
        provider: record.provider,
        model,
        providerSku: getModelMetadataById(model)?.apiModelId ?? model,
        sessionId: record.providerSessionId,
        sessionSeconds,
        reportedSeconds: input.reportedSeconds ?? 0,
        billedSeconds,
        ...providerUsageSplit(record),
        reason: input.reason,
        funding: 'free_voice_allowance',
        providerCostMicrousd,
        costSource: LIVE_SESSION_PROVIDER_COST_SOURCE,
      },
    });
  }
  if (input.backend) {
    await recordLiveVoiceBackendCost({
      userId: record.userId,
      organizationId: record.organizationId,
      provider: record.provider,
      sessionId: record.providerSessionId,
      surface: record.surface,
      backendModel: input.backendModelId,
      reported: input.backend,
    });
  }
}
