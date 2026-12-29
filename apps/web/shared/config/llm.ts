/**
 * LLM constants for web: consumes the generated compatibility catalog.
 *
 * Canonical authoring lives in packages/ai/model-registry/catalog. Its compiler
 * emits packages/contracts/types/src/models.json, re-exported as `modelsCatalogJson` from
 * @agiworkforce/types.
 * This file imports it and re-exports with the same API as the desktop shim.
 */

import { FREE_TRIAL_MODEL } from '@/lib/free-trial-config';
import {
  canAccessModelForSubscriptionTier,
  getModelMetadataById,
  normalizeSubscriptionAccessTier,
  getModelReasoning as getCatalogModelReasoning,
  splitEffortsByEntitlement as splitCatalogEffortsByEntitlement,
  type EffortEntitlement,
  getDefaultAutoRoutingProfile,
  getDisplayModels as getCatalogDisplayModels,
  getSelectableModels as getCatalogSelectableModels,
  isAutoModeModelId as isCatalogAutoModeModelId,
  isFreeBillingPlanTier,
  normalizeModelId as normalizeCatalogModelId,
  providerLabels,
  type ModelReasoning,
  type ModelAvailability,
  type ModelCapabilities,
} from '@agiworkforce/types';

export interface ModelMetadata {
  id: string;
  apiModelId?: string;
  maxOutputTokens?: number;
  name: string;
  provider: string;
  modelType: string;
  contextWindow?: number;
  inputCost: number;
  outputCost: number;
  capabilities: ModelCapabilities;
  benchmarks?: Record<string, number>;
  speed: string;
  quality: string;
  qualityTier: string;
  bestFor: string[];
  released?: string;
  requiresEnvironment?: 'e2b' | 'local-runtime';
  reasoning?: ModelReasoning;
  availability?: ModelAvailability;
  unavailableReason?: string;
  expectedLiveDate?: string;
}

export function normalizeModelId(modelId: string | null | undefined): string | null {
  return normalizeCatalogModelId(modelId);
}

export function isAutoModeModelId(modelId: string | null | undefined): boolean {
  return isCatalogAutoModeModelId(modelId);
}

export const PROVIDER_LABELS: Record<string, string> = providerLabels;

export function getModelMetadata(modelId: string): ModelMetadata | null {
  return (getModelMetadataById(modelId) as ModelMetadata | null) ?? null;
}

export function getModelReasoning(modelId: string | null | undefined): ModelReasoning {
  return getCatalogModelReasoning(modelId);
}

export function splitEffortsByEntitlement(
  reasoning: ModelReasoning,
  tier: string | null | undefined,
): EffortEntitlement {
  return splitCatalogEffortsByEntitlement(reasoning, tier);
}

export function getDisplayModels(): ModelMetadata[] {
  return getCatalogDisplayModels() as unknown as ModelMetadata[];
}

export function getSelectableModels(): ModelMetadata[] {
  return getCatalogSelectableModels() as unknown as ModelMetadata[];
}

export function isModelAllowedForTier(modelId: string, tier: string): boolean {
  return canAccessModelForSubscriptionTier(modelId, tier);
}

function normalizeSubscriptionTier(tier: string | null | undefined): string {
  return normalizeSubscriptionAccessTier(tier ?? 'free');
}

export function getAllowedAutoModesForTier(_tier: string | null | undefined): string[] {
  return [getDefaultAutoRoutingProfile().id];
}

/**
 * What a send and a corrected selection name when the app, not the person,
 * chooses: Auto on every plan. The plan's own model by its id would be a pick,
 * and the server never moves a picked model past a provider outage.
 */
export function getBestAutoModeForTier(_tier: string | null | undefined): string {
  return getDefaultAutoRoutingProfile().id;
}

/** The model whose name says what Auto answers with: on Free, Free's own model. */
export function getAutoAnswerModelForTier(tier: string | null | undefined): string {
  return isFreeBillingPlanTier(normalizeSubscriptionTier(tier))
    ? FREE_TRIAL_MODEL
    : getDefaultAutoRoutingProfile().id;
}
