import {
  getDefaultModel as getCatalogDefaultModel,
  getShippableModels as getCatalogShippableModels,
} from '@agiworkforce/local-llm';
import { formatAttachmentSize } from '@/src/features/chat/utils/attachmentSize';
import { isSelectableLocalCatalogModel } from './catalogSelectability';
import type { OnDeviceModel, PickerModelTier } from '@agiworkforce/types';
import {
  evaluateModelEnvironment,
  getDefaultModelFor,
  getModelMetadataById,
  getMinimumRequiredTier,
  getProviderOffering,
  isFreeBillingPlanTier,
  normalizeModelId,
  type EnvironmentAvailability,
  type ModelEnvironment,
} from '@agiworkforce/types';
import {
  AUTO_MODES as MOBILE_AUTO_MODES,
  DEFAULT_AUTO_MODE_ID as MOBILE_DEFAULT_AUTO_MODE_ID,
  MODEL_LIST as CLOUD_MODEL_LIST,
  getCloudModelsForTier,
  getProviderById as getCloudProviderById,
  type AutoModeDef as MobileAutoModeDef,
  type ModelDef as CloudModelDef,
} from '@/lib/models';
import {
  getFreeQuotaChatOffering,
  getReadyFreeQuotaChatOffering,
  useFreeQuotaCatalogueStore,
} from './freeQuotaCatalogue';
import type { FreeQuotaCatalogue, FreeQuotaModel } from '@agiworkforce/cloud-contracts';
import { isCloudAccountEpochCurrent } from '@/src/features/auth/services/cloudAccountSession';
import { NATIVE_PURCHASES_AVAILABLE } from '@/src/features/billing/nativePurchaseAvailability';

export type ModelTier = PickerModelTier;
export type ModelSurface = 'local' | 'cloud_managed';
export type ModelAvailability = 'ready' | 'download_required' | 'locked';

export interface ModelDef {
  id: string;
  name: string;
  provider: string;
  providerLabel: string;
  contextWindow: number;
  maxOutput: number;
  supportsVision: boolean;
  supportsThinking: boolean;
  tier: ModelTier;
  surface: ModelSurface;
  availability: ModelAvailability;
  runtimeLabel: string;
  detailLabel: string;
  description?: string;
  lockReason?: string;
  fileSizeBytes?: number;
  executorchPreset?: OnDeviceModel['executorchPreset'];
  license?: string;
  isNew?: boolean;
}

export type AutoModeDef = MobileAutoModeDef;

const LOCAL_PROVIDER_ID = 'local';
export const CLOUD_LOCK_REASON = 'Sign in to use AGI Cloud chat.';

function tierUpgradeLockReason(modelId: string): string {
  if (!NATIVE_PURCHASES_AVAILABLE) return "This model isn't included in your plan.";
  const required = getMinimumRequiredTier(modelId);
  return required === 'max'
    ? 'Upgrade to Max to use this model.'
    : 'Upgrade your plan to use this model.';
}

export function canAccessCloudModelForTier(modelId: string, subscriptionTier: string): boolean {
  const canonicalModelId = normalizeModelId(modelId) ?? modelId;
  return getCloudModelsForTier(subscriptionTier).some((model) => model.id === canonicalModelId);
}

export function environmentAvailability(_env: ModelEnvironment): EnvironmentAvailability {
  return { configured: false };
}

export function applyEnvironmentGate(
  def: ModelDef,
  requiresEnvironment: ModelEnvironment | undefined,
): ModelDef {
  if (!requiresEnvironment) return def;
  const verdict = evaluateModelEnvironment(
    requiresEnvironment,
    environmentAvailability(requiresEnvironment),
  );
  if (verdict.selectable) return def;
  return { ...def, availability: 'locked', lockReason: verdict.reason };
}

export { isSelectableLocalCatalogModel } from './catalogSelectability';

const SHIPPABLE_LOCAL_MODELS = getCatalogShippableModels().filter(isSelectableLocalCatalogModel);
if (SHIPPABLE_LOCAL_MODELS.length === 0) {
  throw new Error('The local model catalog has no shippable model for Mobile');
}

const catalogDefaultLocalModel = getCatalogDefaultModel();
const DEFAULT_LOCAL_MODEL =
  SHIPPABLE_LOCAL_MODELS.find((model) => model.id === catalogDefaultLocalModel.id) ??
  SHIPPABLE_LOCAL_MODELS.find((model) => model.role === 'default') ??
  SHIPPABLE_LOCAL_MODELS[0]!;
const MOBILE_CLOUD_PROVIDER_IDS = Array.from(
  new Set(CLOUD_MODEL_LIST.map((model) => model.provider)),
);
const cloudModelSourceMap = new Map<string, CloudModelDef>(
  CLOUD_MODEL_LIST.map((model) => [model.id, model]),
);

export const DEFAULT_LOCAL_MODEL_ID = DEFAULT_LOCAL_MODEL.id;

export const AUTO_MODES: AutoModeDef[] = MOBILE_AUTO_MODES;
export const DEFAULT_AUTO_MODE_ID = MOBILE_DEFAULT_AUTO_MODE_ID;

function tierForLocalModel(model: OnDeviceModel): ModelTier {
  switch (model.role) {
    case 'lite-mode':
      return 'economy';
    case 'premium-vision-pack':
    case 'premium-multimodal-alt':
      return 'premium';
    default:
      return 'balanced';
  }
}

function runtimeLabel(model: OnDeviceModel): string {
  if (model.supportedRuntimes.includes('apple-foundation-models')) return 'Apple on-device';
  if (model.supportedRuntimes.includes('aicore')) return 'Android AICore';
  if (model.supportedRuntimes.includes('executorch')) return 'ExecuTorch';
  return 'llama.rn';
}

export function formatModelFileSize(bytes: number): string {
  if (bytes <= 0) return 'Built in';
  return formatAttachmentSize(bytes);
}

function detailForLocalModel(model: OnDeviceModel): string {
  const parts = [runtimeLabel(model), formatModelFileSize(model.fileSizeBytes)];
  if (model.capabilities.visionIn) parts.push('Vision');
  if (model.capabilities.structuredOutput) parts.push('Structured');
  return parts.join(' - ');
}

function maxOutputForContext(contextWindow: number): number {
  return Math.min(8192, Math.max(1024, Math.floor(contextWindow / 4)));
}

function toLocalModelDef(model: OnDeviceModel): ModelDef {
  return {
    id: model.id,
    name: model.displayName,
    provider: LOCAL_PROVIDER_ID,
    providerLabel: 'On device',
    contextWindow: model.contextWindow,
    maxOutput: maxOutputForContext(model.contextWindow),
    supportsVision: model.capabilities.visionIn,
    supportsThinking: false,
    tier: tierForLocalModel(model),
    surface: 'local',
    availability: model.fileSizeBytes === 0 ? 'ready' : 'download_required',
    runtimeLabel: runtimeLabel(model),
    detailLabel: detailForLocalModel(model),
    description: `${model.displayName} runs on this device`,
    fileSizeBytes: model.fileSizeBytes,
    executorchPreset: model.executorchPreset,
    license: model.license,
  };
}

function toCloudModelDef(
  model: CloudModelDef,
  cloudUnlocked: boolean,
  subscriptionTier?: string,
): ModelDef {
  const providerLabel = getCloudProviderById(model.provider)?.name ?? model.provider;

  const tierAccessOk =
    !cloudUnlocked || !subscriptionTier || canAccessCloudModelForTier(model.id, subscriptionTier);
  const availability: ModelAvailability = !cloudUnlocked || !tierAccessOk ? 'locked' : 'ready';
  const lockReason = !cloudUnlocked
    ? CLOUD_LOCK_REASON
    : !tierAccessOk
      ? tierUpgradeLockReason(model.id)
      : undefined;
  const planLockedDetail = NATIVE_PURCHASES_AVAILABLE ? 'Upgrade required' : 'Not included in plan';

  const metadata = getModelMetadataById(model.id);
  const bestFor = metadata?.bestFor?.slice(0, 2).join(', ');

  const def: ModelDef = {
    id: model.id,
    name: model.name,
    provider: model.provider,
    providerLabel,
    contextWindow: model.contextWindow,
    maxOutput: model.maxOutput,
    supportsVision: model.supportsVision,
    supportsThinking: model.supportsThinking,
    tier: model.tier,
    surface: 'cloud_managed',
    availability,
    runtimeLabel: 'AGI Cloud',
    detailLabel: !cloudUnlocked
      ? 'Sign in required'
      : !tierAccessOk
        ? planLockedDetail
        : `${providerLabel} provider`,
    description: bestFor ? `Best for ${bestFor}` : `${model.name} via ${providerLabel}`,
    lockReason,
  };

  return applyEnvironmentGate(def, metadata?.requiresEnvironment);
}

function cloudPreviewModelByProvider(providerId: string): CloudModelDef | undefined {
  return CLOUD_MODEL_LIST.find((model) => model.provider === providerId);
}

export const LOCAL_MODEL_LIST: ModelDef[] = SHIPPABLE_LOCAL_MODELS.map(toLocalModelDef);

export const LOCKED_CLOUD_MODELS: ModelDef[] = MOBILE_CLOUD_PROVIDER_IDS.map(
  cloudPreviewModelByProvider,
)
  .filter((model): model is CloudModelDef => Boolean(model))
  .map((model) => toCloudModelDef(model, false));

export const MODEL_LIST: ModelDef[] = [...LOCAL_MODEL_LIST, ...LOCKED_CLOUD_MODELS];
export const DEFAULT_CLOUD_MODEL_ID = getDefaultModelFor(undefined, 'chat');

/**
 * The Cloud selection a plan starts on. Free starts on Auto, which moves to
 * another provider when one is down; a named model would end its turns there.
 */
export function getDefaultCloudModelIdForTier(subscriptionTier?: string): string | undefined {
  if (isFreeBillingPlanTier(subscriptionTier)) return DEFAULT_AUTO_MODE_ID;
  const modelId = getDefaultModelFor(subscriptionTier, 'chat');
  return cloudModelSourceMap.has(modelId) ? modelId : DEFAULT_CLOUD_MODEL_ID;
}

const localModelMap = new Map<string, ModelDef>(LOCAL_MODEL_LIST.map((model) => [model.id, model]));
const allModelMap = new Map<string, ModelDef>(MODEL_LIST.map((model) => [model.id, model]));
const autoModeMap = new Map<string, AutoModeDef>(AUTO_MODES.map((mode) => [mode.id, mode]));

export function getModelById(id: string): ModelDef | undefined {
  return allModelMap.get(id);
}

export function getSelectableModelById(id: string): ModelDef | undefined {
  return localModelMap.get(id);
}

export function isFreeQuotaTurnModelId(id: string): boolean {
  const offering = getProviderOffering(id);
  if (!offering?.quotaProbeProtocol) return false;
  if (offering.category === 'chat') return offering.quotaProbeProtocol === 'chat';
  if (offering.category === 'image') {
    return (
      offering.quotaProbeProtocol === 'image-sync' || offering.quotaProbeProtocol === 'image-async'
    );
  }
  return offering.category === 'video' && offering.quotaProbeProtocol === 'video-async';
}

export function isCloudManagedModelId(id: string): boolean {
  return cloudModelSourceMap.has(id) || isFreeQuotaTurnModelId(id);
}

export function isSelectableModelId(id: string): boolean {
  return autoModeMap.has(id) || localModelMap.has(id);
}

export function isSelectableModelIdForCloudAccess(id: string, cloudUnlocked: boolean): boolean {
  if (isSelectableModelId(id)) return true;
  if (!cloudUnlocked) return false;
  if (getProviderOffering(id)) return getReadyFreeQuotaChatOffering(id) !== null;
  return isCloudManagedModelId(id);
}

export function isSelectableModelIdForAccess(
  id: string,
  cloudUnlocked: boolean,
  subscriptionTier: string,
): boolean {
  if (isSelectableModelId(id)) return true;
  if (getProviderOffering(id)) return cloudUnlocked && getReadyFreeQuotaChatOffering(id) !== null;
  return (
    cloudUnlocked && isCloudManagedModelId(id) && canAccessCloudModelForTier(id, subscriptionTier)
  );
}

export function getAutoModeById(id: string): AutoModeDef | undefined {
  return autoModeMap.get(id);
}

export function getModelByIdForCloudAccess(
  id: string,
  cloudUnlocked: boolean,
  subscriptionTier?: string,
): ModelDef | undefined {
  const freeOffering = cloudUnlocked ? getReadyFreeQuotaChatOffering(id) : null;
  if (freeOffering) return toFreeQuotaModelDef(freeOffering);
  const cloudModel = cloudModelSourceMap.get(id);
  if (cloudModel) return toCloudModelDef(cloudModel, cloudUnlocked, subscriptionTier);
  return getModelById(id);
}

function toFreeQuotaModelDef(model: FreeQuotaModel): ModelDef | undefined {
  const offering = getProviderOffering(model.key);
  if (!offering || offering.category !== 'chat' || offering.quotaProbeProtocol !== 'chat')
    return undefined;
  const providerLabel = getCloudProviderById(offering.provider)?.name ?? offering.provider;
  const metadata = getModelMetadataById(offering.providerModelId);
  return {
    id: model.key,
    name: model.displayName,
    provider: offering.provider,
    providerLabel,
    contextWindow: metadata?.contextWindow ?? 0,
    maxOutput: metadata?.maxOutputTokens ?? 0,
    supportsVision: offering.quotaChatImageInput === true,
    supportsThinking: false,
    tier: 'economy',
    surface: 'cloud_managed',
    availability: 'ready',
    runtimeLabel: 'Provider-funded Free',
    detailLabel: `${providerLabel} promotional quota`,
    description: 'Available while the provider-funded quota lasts.',
  };
}

function withoutPlanLockedModels(models: ModelDef[]): ModelDef[] {
  if (NATIVE_PURCHASES_AVAILABLE) return models;
  return models.filter(
    (model) => model.availability !== 'locked' || model.lockReason === CLOUD_LOCK_REASON,
  );
}

export function getModelListForCloudAccess(
  cloudUnlocked: boolean,
  subscriptionTier?: string,
  freeQuotaCatalogue: FreeQuotaCatalogue | null = useFreeQuotaCatalogueStore.getState().catalogue,
): ModelDef[] {
  if (!cloudUnlocked) return withoutPlanLockedModels(MODEL_LIST);
  const cloudDefs = Array.from(cloudModelSourceMap.values()).map((model) =>
    toCloudModelDef(model, true, subscriptionTier),
  );
  const state = useFreeQuotaCatalogueStore.getState();
  const currentCatalogue =
    freeQuotaCatalogue === state.catalogue && isCloudAccountEpochCurrent(state.account)
      ? freeQuotaCatalogue
      : null;
  const freeOfferings =
    currentCatalogue?.models
      .filter((model) => model.category === 'chat' && model.status === 'ready')
      .map(toFreeQuotaModelDef)
      .filter((model): model is ModelDef => model !== undefined) ?? [];
  return withoutPlanLockedModels([...LOCAL_MODEL_LIST, ...freeOfferings, ...cloudDefs]);
}

export function isAutoMode(id: string): boolean {
  return autoModeMap.has(id);
}

export function getDisplayName(id: string): string {
  const freeOffering = getFreeQuotaChatOffering(id);
  if (freeOffering) return freeOffering.displayName;
  const autoMode = autoModeMap.get(id);
  if (autoMode) return autoMode.name;
  return cloudModelSourceMap.get(id)?.name ?? getModelById(id)?.name ?? id;
}

export function getManagedDisplayName(id: string | null | undefined): string {
  const normalizedId = id?.trim() ?? '';
  if (!normalizedId) return 'Unavailable model';
  const freeOffering = getFreeQuotaChatOffering(normalizedId);
  if (freeOffering) return freeOffering.displayName;
  const autoMode = autoModeMap.get(normalizedId);
  if (autoMode) return autoMode.name;
  return cloudModelSourceMap.get(normalizedId)?.name ?? 'Unavailable model';
}

export const UNKNOWN_MODEL_LABEL = 'Not set';

export function getShortDisplayName(id: string, subscriptionTier?: string): string {
  const autoMode = autoModeMap.get(id);
  if (autoMode) return autoMode.name;
  const model = getModelByIdForCloudAccess(id, true, subscriptionTier);
  return model?.name ?? UNKNOWN_MODEL_LABEL;
}

export function getDefaultSelectableModelId(id?: string | null): string {
  if (id && isSelectableModelId(id)) return id;
  return DEFAULT_LOCAL_MODEL_ID;
}
