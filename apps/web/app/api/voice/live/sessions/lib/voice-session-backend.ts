import 'server-only';

import { getVoiceLiveBackendModel } from '@agiworkforce/types';
import { logger } from '@/lib/logger';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import type { VoiceSessionRecord } from './voice-session-store';

/**
 * The backend a session is settled at: the costliest one it delegated to
 * (0447). Only a row from before that falls back to the plan's voice backend
 * slot, and an unreadable plan to the free tier's.
 */
export async function voiceSessionSettlementBackend(
  db: Parameters<typeof resolveEntitlementBundle>[0],
  record: Pick<VoiceSessionRecord, 'id' | 'userId' | 'backendPriceModelId'>,
): Promise<string> {
  if (record.backendPriceModelId) return record.backendPriceModelId;
  try {
    return getVoiceLiveBackendModel((await resolveEntitlementBundle(db, record.userId)).plan);
  } catch (error) {
    logger.error(
      { error, userId: record.userId, voiceSessionId: record.id },
      'Live voice plan could not be read while settling a session; the backend is priced at the free-tier model',
    );
    return getVoiceLiveBackendModel(null);
  }
}
