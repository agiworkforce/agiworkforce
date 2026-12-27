import 'server-only';

import {
  liveVoiceBackendUsageEntryOf,
  type LiveVoiceBackendUsageEntry,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { chargeMicrousdForProviderCost, isFlagshipModel } from '@agiworkforce/types';
import { logger } from '@/lib/logger';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import { getNeonDb } from '@/lib/server/neon-db';
import { isManagedProviderId } from '@/lib/server/provider-endpoints';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import {
  coverManagedUsageStep,
  ManagedUsageRequestError,
} from '@/lib/services/managed-usage-request-service';
import {
  FREE_VOICE_SESSION_ALLOWANCE_SECONDS,
  readFreeVoiceSession,
} from '@/lib/voice/free-voice-allowance';
import { liveVoiceSessionPriceModel } from '@/lib/voice/live-voice-backend';
import { priceLiveVoiceBackend } from '@/lib/voice/live-voice-backend-cost';
import {
  LIVE_VOICE_BLOCK_SECONDS,
  LIVE_VOICE_FEATURE,
  liveSessionProviderCostMicrousd,
  liveVoiceBackendAllowanceMicrousd,
  liveVoiceBlockChargeMicrousd,
} from '@/lib/voice/live-voice-billing';
import {
  liveVoiceProviderApiKey,
  watchProviderLiveSession,
} from '@/lib/voice/live-voice-provider-session';
import {
  VOICE_INITIAL_BLOCK,
  voiceBlockOperationKey,
  voiceReservationIdentity,
} from './voice-session-budget';
import { recordVoiceBackendUsage, type VoiceSessionRecord } from './voice-session-store';

/**
 * What the server metered of a session's backend, each reply at the model that
 * ran it, or at the backend that prices the session where none is known.
 */
export function meteredVoiceBackendMicrousd(
  record: Pick<VoiceSessionRecord, 'provider' | 'meteredBackendUsage'>,
  backendModelId: string,
): number {
  return record.meteredBackendUsage.reduce(
    (sum, usage) =>
      sum +
      priceLiveVoiceBackend({
        provider: record.provider,
        backendModel: usage.backendModelId ?? backendModelId,
        reported: usage,
      }).totalMicrousd,
    0,
  );
}

/**
 * What a session has to hold for the time it is funded for: its blocks, and
 * whatever its backend spent above the allowance those blocks carry.
 */
export function voiceFundedSpendMicrousd(
  record: Pick<
    VoiceSessionRecord,
    'provider' | 'meteredBackendUsage' | 'fundedSeconds' | 'modelId'
  >,
  backendModelId: string,
): { neededMicrousd: number; overrunMicrousd: number; blockMicrousd: number } {
  const fundedSeconds = record.fundedSeconds ?? LIVE_VOICE_BLOCK_SECONDS;
  const blocks = Math.max(1, Math.floor(fundedSeconds / LIVE_VOICE_BLOCK_SECONDS));
  const blockMicrousd = liveVoiceBlockChargeMicrousd(record.modelId, backendModelId) ?? 0;
  const overrunMicrousd = chargeMicrousdForProviderCost(
    Math.max(
      0,
      meteredVoiceBackendMicrousd(record, backendModelId) -
        liveVoiceBackendAllowanceMicrousd(blocks * LIVE_VOICE_BLOCK_SECONDS, backendModelId),
    ),
  );
  return {
    neededMicrousd: blocks * blockMicrousd + overrunMicrousd,
    overrunMicrousd,
    blockMicrousd,
  };
}

/**
 * Keeps the money behind a running session level with what its backend spent.
 * On the usage budget the hold grows by the overrun, under the same windows and
 * balance chat draws on. On the Free allowance there is no budget to draw on,
 * so one call's backend may cost at most what the month's voice minutes do.
 * Returns false once nothing more can pay for it and the call has to end.
 */
export async function coverVoiceBackendSpend(
  db: DatabaseAdapter,
  record: VoiceSessionRecord,
): Promise<boolean> {
  if (record.status !== 'active' || record.meteredBackendUsage.length === 0) return true;
  const planTier = (await resolveEntitlementBundle(db, record.userId)).plan;
  const backendModelId = liveVoiceSessionPriceModel(record, planTier);
  const { neededMicrousd, overrunMicrousd, blockMicrousd } = voiceFundedSpendMicrousd(
    record,
    backendModelId,
  );
  if (overrunMicrousd <= 0) return true;
  if (await readFreeVoiceSession(db, record.userId, record.id)) {
    const monthMicrousd =
      liveSessionProviderCostMicrousd(FREE_VOICE_SESSION_ALLOWANCE_SECONDS, record.modelId) ?? 0;
    return meteredVoiceBackendMicrousd(record, backendModelId) <= monthMicrousd;
  }
  try {
    await coverManagedUsageStep({
      reservation: {
        db,
        userId: record.userId,
        ...voiceReservationIdentity(record.id),
        estimatedCostMicrousd: 0,
        estimatedCostCents: 0,
        quotaFeature: LIVE_VOICE_FEATURE,
        provider: record.provider,
        model: record.modelId,
      },
      operationKey: voiceBlockOperationKey(VOICE_INITIAL_BLOCK),
      spentMicrousd: neededMicrousd - blockMicrousd,
      expectedMicrousd: blockMicrousd,
      minimumMicrousd: blockMicrousd,
      hasToFinish: false,
      planTier,
      isFlagship: isFlagshipModel(record.modelId) || isFlagshipModel(backendModelId),
    });
    return true;
  } catch (error) {
    if (error instanceof ManagedUsageRequestError && error.status < 500 && error.status !== 409) {
      return false;
    }
    throw error;
  }
}

export interface VoiceBackendMeter {
  /** Detaches from the provider and waits for what was already heard to be stored. */
  stop(): Promise<void>;
}

/**
 * Listens to one running session from the server, stores what its backend
 * spends as the provider reports it, and ends the session through `endSession`
 * when that can no longer be paid for. The tab drives the backend directly, so
 * its own report cannot be what the spend is known from.
 */
export function startVoiceBackendMeter(input: {
  record: Pick<
    VoiceSessionRecord,
    'id' | 'userId' | 'organizationId' | 'provider' | 'providerSessionId'
  >;
  endSession: (record: VoiceSessionRecord) => Promise<void>;
}): VoiceBackendMeter {
  const { record } = input;
  const context = { userId: record.userId, voiceSessionId: record.id };
  const provider = record.provider;
  const apiKey = isManagedProviderId(provider) ? liveVoiceProviderApiKey(provider) : null;
  if (!isManagedProviderId(provider) || !apiKey) return { stop: async () => {} };
  const db = createClaimedUserScopedDb(getNeonDb(), {
    userId: record.userId,
    organizationId: record.organizationId,
  });
  let ended = false;
  let pending: Promise<void> = Promise.resolve();

  const count = async (entry: LiveVoiceBackendUsageEntry): Promise<void> => {
    const current = await recordVoiceBackendUsage({ db, ...context, entry });
    if (current?.settledAt && entry.kind !== 'started') {
      logger.error(
        { event: 'live_voice_backend_late', responseId: entry.id, ...context },
        'A live voice backend reply reported its usage after the call was settled; it is not charged',
      );
    }
    if (!current || ended || entry.kind === 'started') return;
    if (await coverVoiceBackendSpend(db, current)) return;
    ended = true;
    watch.stop();
    logger.warn(
      { event: 'live_voice_backend_unfunded', ...context },
      'A live voice session spent more on its backend than its account can pay for; the server is ending it',
    );
    await input.endSession(current);
  };

  const watch = watchProviderLiveSession({
    provider,
    providerSessionId: record.providerSessionId,
    apiKey,
    onResponseEvent: (event) => {
      const entry = liveVoiceBackendUsageEntryOf(event);
      if (!entry) return;
      pending = pending
        .then(() => count(entry))
        .catch((error: unknown) => {
          logger.error(
            { event: 'live_voice_backend_unmetered', error, ...context },
            'What a live voice backend spent could not be stored or covered; the next event tries again',
          );
        });
    },
    onLost: () => {
      logger.warn(
        { event: 'live_voice_backend_watch_lost', ...context },
        'The server could no longer listen to a live voice session; the tab report stands in for its backend use',
      );
    },
  });
  return {
    stop: () => {
      watch.stop();
      return pending;
    },
  };
}
