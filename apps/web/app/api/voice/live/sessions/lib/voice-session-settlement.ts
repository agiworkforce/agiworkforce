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
import { meteredVoiceBackendMicrousd } from './voice-session-meter';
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

interface VoiceBackendSpend {
  /** What the server read from the provider while the call ran. */
  meteredMicrousd: number;
  /** That, and what only the tab's own report covers, by the model it is priced at. */
  usage: Map<string, LiveVoiceBackendUsage[]>;
  totalMicrousd: number;
}

/**
 * What the tab reports above what the server heard, for a call the server lost.
 * A tab that saw the same replies adds nothing.
 */
function unheardBackendUsage(
  reported: LiveVoiceBackendUsage | null | undefined,
  metered: readonly LiveVoiceBackendUsage[],
): LiveVoiceBackendUsage | null {
  if (!reported || metered.length === 0) return reported ?? null;
  const above = (field: keyof LiveVoiceBackendUsage): number =>
    Math.max(
      0,
      (reported[field] ?? 0) - metered.reduce((sum, usage) => sum + (usage[field] ?? 0), 0),
    );
  const unheard = {
    inputTokens: above('inputTokens'),
    outputTokens: above('outputTokens'),
    cachedTokens: above('cachedTokens'),
    webSearchCalls: above('webSearchCalls'),
  };
  return Object.values(unheard).some((count) => count > 0) ? unheard : null;
}

function voiceBackendSpend(input: {
  record: VoiceSessionRecord;
  backendModelId: string;
  backend?: LiveVoiceBackendUsage | null;
}): VoiceBackendSpend {
  const { record, backendModelId } = input;
  const usage = new Map<string, LiveVoiceBackendUsage[]>();
  const add = (model: string, spent: LiveVoiceBackendUsage): void => {
    usage.set(model, [...(usage.get(model) ?? []), spent]);
  };
  for (const { backendModelId: ranOn, ...spent } of record.meteredBackendUsage) {
    add(ranOn ?? backendModelId, spent);
  }
  const unheard = unheardBackendUsage(input.backend, record.meteredBackendUsage);
  if (unheard) add(backendModelId, unheard);
  const meteredMicrousd = meteredVoiceBackendMicrousd(record, backendModelId);
  const unheardMicrousd = unheard
    ? priceLiveVoiceBackend({
        provider: record.provider,
        backendModel: backendModelId,
        reported: unheard,
      }).totalMicrousd
    : 0;
  return { meteredMicrousd, usage, totalMicrousd: meteredMicrousd + unheardMicrousd };
}

/** One cost row per model the call delegated to; the ledger keys each on the session. */
async function recordVoiceBackendSpend(
  record: VoiceSessionRecord,
  backendModelId: string,
  spend: VoiceBackendSpend,
): Promise<void> {
  for (const [backendModel, reported] of spend.usage) {
    await recordLiveVoiceBackendCost({
      userId: record.userId,
      organizationId: record.organizationId,
      provider: record.provider,
      sessionId: record.providerSessionId,
      surface: record.surface,
      backendModel,
      reported,
      secondaryModel: backendModel !== backendModelId,
    });
  }
}

/**
 * Settles a closed session's reservation at what it used: the seconds its own
 * record spans, up to the time it was funded for, and its backend, each reply
 * priced at the model that ran it and never below the allowance of the costliest
 * one for the billed seconds. Backend use the server read from the provider is charged in
 * full, as a chat turn that cost more than its hold is; the tab's report is
 * untrusted and never charges past what was reserved.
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
  // A hold that grew for the backend is not more minutes, so the funded time bounds it too.
  const reservedBlocks =
    blockCharge > 0 ? Math.max(1, Math.floor(reservedMicrousd / blockCharge)) : 1;
  const paidSeconds = Math.min(
    reservedBlocks * LIVE_VOICE_BLOCK_SECONDS,
    record.fundedSeconds ?? Number.POSITIVE_INFINITY,
  );
  const billedSeconds = Math.min(span, paidSeconds);
  const backendSpend = voiceBackendSpend(input);
  const backendAllowanceMicrousd = liveVoiceBackendAllowanceMicrousd(
    billedSeconds,
    input.backendModelId,
  );
  const chargeWithBackend = (backendMicrousd: number): number =>
    (liveSessionChargeMicrousd(billedSeconds, model) ?? 0) +
    chargeMicrousdForProviderCost(backendMicrousd);
  const actualCostMicrousd = Math.max(
    Math.min(
      chargeWithBackend(Math.max(backendSpend.totalMicrousd, backendAllowanceMicrousd)),
      reservedMicrousd,
    ),
    backendSpend.meteredMicrousd > backendAllowanceMicrousd
      ? chargeWithBackend(backendSpend.meteredMicrousd)
      : 0,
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
      ...(backendSpend.usage.size > 0 ? { backendCostMicrousd: backendSpend.totalMicrousd } : {}),
      backendAllowanceMicrousd,
      ...(providerCostMicrousd === null
        ? {}
        : { providerCostMicrousd, costSource: LIVE_SESSION_PROVIDER_COST_SOURCE }),
    },
  });
  await recordVoiceBackendSpend(record, input.backendModelId, backendSpend);
  await markVoiceSessionSettled({ db, record, billedSeconds });
  return { billedSeconds, actualCostMicrousd };
}

/**
 * A session the monthly allowance paid for charges its owner nothing, and what
 * the provider billed for it still has to reach the cost ledger and the Free
 * budget. The budget counts the backend too, at no less than its allowance; in
 * the ledger the backend has its own row.
 */
async function recordFreeAllowanceSessionCost(
  input: Parameters<typeof settleVoiceSession>[0],
  sessionSeconds: number,
  billedSeconds: number,
): Promise<void> {
  const { record } = input;
  const model = record.modelId;
  const providerCostMicrousd = liveSessionProviderCostMicrousd(billedSeconds, model);
  const backendSpend = voiceBackendSpend(input);
  if (providerCostMicrousd !== null && billedSeconds > 0) {
    const sourceRef = `free_voice_allowance:${record.userId}:${record.id}`;
    const fundingClass = await recordFreeVoiceSpend({
      userId: record.userId,
      provider: record.provider,
      providerCostMicrousd:
        providerCostMicrousd +
        Math.max(
          backendSpend.totalMicrousd,
          liveVoiceBackendAllowanceMicrousd(billedSeconds, input.backendModelId),
        ),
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
  await recordVoiceBackendSpend(record, input.backendModelId, backendSpend);
}
