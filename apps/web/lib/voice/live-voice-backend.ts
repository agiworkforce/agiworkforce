import 'server-only';

import {
  CHAT_MODEL_TYPES,
  getModelMetadataById,
  getVoiceLiveBackendModel,
  isAutoModeModelId,
  isModelLive,
  resolveMaxOutputTokens,
  resolveTurnOutputTokens,
  type Effort,
  type ModelMetadata,
} from '@agiworkforce/types';
import { canAccessModel } from '@/lib/model-tiers';
import { liveVoiceBackendAllowanceMicrousd, LIVE_VOICE_BLOCK_SECONDS } from './live-voice-billing';

export interface LiveVoiceBackendChoice {
  model: ModelMetadata;
  /** False when the picked model cannot be the delegate and the plan's backend serves instead. */
  honoured: boolean;
}

const CHAT_TYPES = new Set<string>(CHAT_MODEL_TYPES);

/**
 * The Responses model a live voice session delegates searches, tools and
 * thinking to. The voice composer's model picker chooses it; the pick is used
 * only when chat would let this plan use it (the same entitlement check the
 * chat route runs), it is a live chat model that calls tools, and the live
 * model's own provider serves it, since GPT-Live delegates to that provider's
 * Responses API with the session's key. Anything else, Auto included, gets
 * the plan's voice backend slot, so the browser never widens what the plan
 * allows.
 */
export function resolveLiveVoiceBackend(input: {
  requested: string | null | undefined;
  planTier: string;
  liveProvider: string;
}): LiveVoiceBackendChoice {
  const fallback = getModelMetadataById(getVoiceLiveBackendModel(input.planTier));
  if (!fallback || !isModelLive(fallback)) {
    throw new Error(`The live voice backend for plan ${input.planTier} is not a live model`);
  }
  const requested = input.requested?.trim();
  if (!requested || requested === fallback.id) return { model: fallback, honoured: true };
  if (isAutoModeModelId(requested)) return { model: fallback, honoured: true };
  const model = getModelMetadataById(requested);
  const eligible =
    model !== null &&
    isModelLive(model) &&
    CHAT_TYPES.has(model.modelType) &&
    String(model.provider) === input.liveProvider &&
    model.capabilities.tools &&
    canAccessModel(model.id, input.planTier);
  return eligible ? { model, honoured: true } : { model: fallback, honoured: false };
}

/**
 * The backend a stored session's minutes are held at, and any reply whose model
 * is not known: the costliest one it delegated to, or for a row written before
 * 0447 the plan's voice backend slot.
 */
export function liveVoiceSessionPriceModel(
  record: { backendPriceModelId: string | null },
  planTier: string | null | undefined,
): string {
  return record.backendPriceModelId ?? getVoiceLiveBackendModel(planTier);
}

/**
 * The most one delegated reply may write, the length a chat answer is given.
 * Without it a single reply may run to the model's own limit before anything
 * on our side has seen what it cost.
 */
export function liveVoiceBackendOutputTokens(
  backendModelId: string,
  effort: Effort | null,
): number {
  return resolveTurnOutputTokens(
    backendModelId,
    resolveMaxOutputTokens(backendModelId),
    effort ? { effort } : {},
  );
}

/** Of two backends, the one a block of conversation costs more on. */
export function costlierLiveVoiceBackend(current: string, next: string): string {
  const rate = (id: string) => liveVoiceBackendAllowanceMicrousd(LIVE_VOICE_BLOCK_SECONDS, id);
  return rate(next) > rate(current) ? next : current;
}
