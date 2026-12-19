'use client';

import { freeQuotaSelection } from '@features/chat/lib/free-quota-selection';
import { noteModelChoice, noteRoutingChoice } from '@features/chat/lib/last-picked-model';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import {
  isRoutingProfileChoice,
  providerOfferingDisplayName,
  type ModelAvailability,
  type ModelEnvironment,
  type RoutingProfileChoice,
  type RoutingTaskType,
} from '@agiworkforce/types';
import {
  PROVIDER_LABELS,
  getDisplayModels,
  getModelMetadata,
  isAutoModeModelId,
  normalizeModelId,
  type ModelMetadata,
} from '@shared/config/llm';
import {
  getAutoRoutingProfiles,
  getModelsForTierAndSurface,
  canAccessModelForSubscriptionTier,
  describeRetiredModel,
  listManagedRoutesForModel,
} from '@agiworkforce/types';

export interface AIModel {
  id: string;
  name: string;
  provider: string;
  providerKey: string;
  description: string;
  /**
   * Mirrors ModelMetadata.requiresEnvironment. Absent on all current models.
   * Populated in buildAvailableModels() so pickers can gate without a separate
   * catalog lookup at render time. Phase A: no model sets this, so all pickers
   * behave identically to before.
   */
  requiresEnvironment?: ModelEnvironment;
  /**
   * Selectability axis (absent ⇒ "live"). `coming_soon` rows are DISPLAY-ONLY:
   * shown grayed in the picker, never selectable/routable. Sourced from the
   * catalog (NOT modelPresets) so announced-but-unprovisioned models can appear
   * without being routable.
   */
  availability?: ModelAvailability;
  /** Reason shown on the coming_soon/unavailable row tooltip. */
  unavailableReason?: string;
  /**
   * ISO date this model is scheduled to retire. Only ever set when the date
   * is still in the future, `isCurrentModel()` already drops the model
   * entirely once its `deprecation_date` has passed, so a defined value here
   * always describes a still-selectable model with a scheduled end date.
   * Consumers (ComposerFooter's ModelRow) use this to render an advance
   * "Leaving on <date>" warning.
   */
  deprecationDate?: string;
}

export type { RoutingTaskType };

type PersistedModelState = {
  selectedModelId: string;
  selectedProvider: string | null;
  selectedRouteId: string | null;
  routingProfile: RoutingProfileChoice;
};

/** Extended thinking is owned by `useThinkingStore`, not this store. */
interface ModelState extends PersistedModelState {
  selectedModel: string;
  availableModels: AIModel[];
  loading: boolean;
  setSelectedModelId: (id: string, routeId?: string | null) => void;
  setSelectedModel: (id: string, provider?: string | null) => void;
  selectModel: (id: string, provider?: string | null) => Promise<void>;
  setSelectedProvider: (provider: string | null) => void;
  setRoutingProfile: (profile: RoutingProfileChoice) => void;
  getSelectedModel: () => AIModel;
  getAvailableModels: () => Promise<AIModel[]>;
}

const CHAT_MODEL_TYPES = new Set(['chat', 'code', 'reasoning', 'multimodal', 'search']);
function describeModel(metadata: ModelMetadata): string {
  const bestFor = metadata.bestFor?.slice(0, 2).join(' · ');
  if (bestFor) {
    return bestFor;
  }
  if (metadata.qualityTier === 'best') {
    return 'Highest capability';
  }
  if (metadata.qualityTier === 'balanced') {
    return 'Balanced quality and speed';
  }
  return 'Fast and cost-efficient';
}

/**
 * Whether a model is CURRENT (safe to show in the primary picker). Excludes any
 * model the catalog marks deprecated, explicitly (`deprecated: true` /
 * `status: 'deprecated'`) or by a `deprecation_date` already in the past. The
 * picker must show only the latest models (claude.ai parity); a superseded/old
 * version must never appear in the list. Future-dated `deprecation_date`s are
 * still current (the model is scheduled but not yet retired).
 */
/**
 * These lifecycle fields exist in the canonical models.json but are not part
 * of the web's narrower local ModelMetadata interface, read them
 * defensively for `futureDeprecationDate` (the advance-warning label).
 */
function lifecycleFields(metadata: ModelMetadata): {
  deprecated?: boolean;
  status?: string;
  deprecation_date?: string | null;
} {
  return metadata as unknown as {
    deprecated?: boolean;
    status?: string;
    deprecation_date?: string | null;
  };
}

/**
 * The model's scheduled retirement date, IFF it is still in the future.
 * Callers only ever reach this after `isCurrentModel()` has already admitted
 * the model, so in practice this always returns either undefined (nothing
 * scheduled) or a future date, never a date that has already passed, so the
 * picker can render an advance "Leaving on <date>" warning.
 */
function futureDeprecationDate(metadata: ModelMetadata): string | undefined {
  const { deprecation_date } = lifecycleFields(metadata);
  if (!deprecation_date) return undefined;
  const retiresAt = Date.parse(deprecation_date);
  if (Number.isNaN(retiresAt) || retiresAt <= Date.now()) return undefined;
  return deprecation_date;
}

function buildAvailableModels(): AIModel[] {
  const seen = new Set<string>();
  const autoModeEntries = getAutoRoutingProfiles().map((profile) => ({
    id: profile.id,
    name: profile.label,
    provider: PROVIDER_LABELS['managed_cloud'] ?? 'Cloud',
    providerKey: 'managed_cloud',
    description: profile.description,
  }));
  const manualEntries = getModelsForTierAndSurface('max', 'web/cloud-chat', {
    modelTypes: ['chat', 'code', 'reasoning', 'multimodal', 'search'],
  })
    .map((model) => model.id)
    .filter((modelId) => {
      if (seen.has(modelId)) {
        return false;
      }
      seen.add(modelId);
      return true;
    })
    .map((modelId) => getModelMetadata(modelId))
    .filter(
      (metadata): metadata is ModelMetadata =>
        !!metadata &&
        CHAT_MODEL_TYPES.has(metadata.modelType) &&
        metadata.availability !== 'coming_soon',
    )
    .map((metadata) => {
      const deprecationDate = futureDeprecationDate(metadata);
      return {
        id: metadata.id,
        name: metadata.name,
        provider: PROVIDER_LABELS[metadata.provider] ?? metadata.provider,
        providerKey: metadata.provider,
        description: describeModel(metadata),
        // Propagate env requirement so pickers can gate without extra catalog lookup.
        // All current models have this absent; Phase B will surface models that set it.
        ...(metadata.requiresEnvironment !== undefined
          ? { requiresEnvironment: metadata.requiresEnvironment }
          : {}),
        ...(deprecationDate ? { deprecationDate } : {}),
      };
    });

  // Coming-soon (announced-but-unprovisioned) chat models. These are DELIBERATELY
  // absent from every routable/tier set by the availability invariant, so they
  // are sourced directly from the catalog and
  // rendered as grayed, NON-selectable rows. `getDisplayModels()` includes them;
  // `getSelectableModels()` (live-only) drives what can actually be picked/sent.
  const comingSoonEntries = getDisplayModels()
    .filter(
      (metadata) =>
        metadata.availability === 'coming_soon' &&
        CHAT_MODEL_TYPES.has(metadata.modelType) &&
        !seen.has(metadata.id),
    )
    .map((metadata) => {
      seen.add(metadata.id);
      return {
        id: metadata.id,
        name: metadata.name,
        provider: PROVIDER_LABELS[metadata.provider] ?? metadata.provider,
        providerKey: metadata.provider,
        description: describeModel(metadata),
        availability: 'coming_soon' as ModelAvailability,
        ...(metadata.unavailableReason ? { unavailableReason: metadata.unavailableReason } : {}),
      };
    });

  return [...autoModeEntries, ...manualEntries, ...comingSoonEntries];
}

export const AVAILABLE_MODELS: AIModel[] = buildAvailableModels();

const DEFAULT_MODEL_ID =
  AVAILABLE_MODELS.find((model) => model.id === getAutoRoutingProfiles()[0]?.id)?.id ??
  AVAILABLE_MODELS[0]?.id ??
  'auto';

function resolveProvider(modelId: string, explicitProvider?: string | null): string | null {
  const canonicalModelId = normalizeModelId(modelId) ?? modelId;
  const catalogProvider = isAutoModeModelId(canonicalModelId)
    ? 'managed_cloud'
    : (freeQuotaSelection(canonicalModelId)?.provider ??
      getModelMetadata(canonicalModelId)?.provider ??
      null);
  return explicitProvider === catalogProvider ? explicitProvider : catalogProvider;
}

function isSelectableModel(model: AIModel): boolean {
  return model.availability !== 'coming_soon';
}

/**
 * The one answer to "can this store hold that selection". A picker row that
 * offers a model this rejects is a control that does nothing, so the row's
 * enabled state and the setter are both read from here.
 */
export function findSelectableModel(modelId: string | null | undefined): AIModel | null {
  if (!modelId) return null;
  const free = freeQuotaSelection(modelId);
  if (free)
    return {
      id: modelId,
      name: providerOfferingDisplayName(modelId) ?? free.displayName,
      provider: PROVIDER_LABELS[free.provider] ?? free.provider,
      providerKey: free.provider,
      description: `Free quota · ${PROVIDER_LABELS[free.provider] ?? free.provider}`,
    };
  const canonicalModelId = normalizeModelId(modelId) ?? modelId;
  return (
    AVAILABLE_MODELS.find((model) => model.id === canonicalModelId && isSelectableModel(model)) ??
    null
  );
}

export function isSelectableModelId(modelId: string | null | undefined): boolean {
  return findSelectableModel(modelId) !== null;
}

/**
 * Resolve any persisted, URL-derived, or caller-supplied value to a model the
 * current catalog actually admits. This runs independently of Zustand's
 * storage version so deleting a model from the catalog cannot leave a
 * same-version browser silently sending its retired ID while the picker shows
 * the visual fallback.
 */
export function resolveSelectableModelId(modelId: string | null | undefined): string {
  // Best and Economy are Auto with a routing profile, so a chat saved on their
  // tier alias opens on Auto, and its profile is restored by the caller.
  if (isAutoModeModelId(modelId)) return DEFAULT_MODEL_ID;
  const canonicalModelId = modelId ? (normalizeModelId(modelId) ?? modelId) : DEFAULT_MODEL_ID;
  return isSelectableModelId(canonicalModelId) ? canonicalModelId : DEFAULT_MODEL_ID;
}

export interface ModelSubstitution {
  requestedId: string;
  resolvedId: string;
  /** One line telling the person what happened, from the shared retirement notice when there is one. */
  text: string;
  /** The retired model's live successor, when this person's plan can pick it here. */
  successorId: string | null;
  successorName: string | null;
}

function selectableModelName(modelId: string): string | null {
  return findSelectableModel(modelId)?.name ?? null;
}

/**
 * Non-null exactly when `resolveSelectableModelId` would swap the given id for
 * something else: the conversation's saved model was retired, dropped from the
 * catalog, or is display-only. Callers use it to tell the user the swap
 * happened instead of letting the model change under them.
 */
export function describeModelSubstitution(
  modelId: string | null | undefined,
  subscriptionTier: string,
): ModelSubstitution | null {
  if (!modelId || isAutoModeModelId(modelId)) return null;
  const requestedId = normalizeModelId(modelId) ?? modelId;
  const resolvedId = resolveSelectableModelId(requestedId);
  if (resolvedId === requestedId) return null;
  const retired = describeRetiredModel(
    requestedId,
    (successorId) =>
      isSelectableModelId(successorId) &&
      canAccessModelForSubscriptionTier(successorId, subscriptionTier),
  );
  if (retired) {
    return {
      requestedId,
      resolvedId,
      text: retired.text,
      successorId: retired.successorId,
      successorName: retired.successorName,
    };
  }
  const requestedLabel = getModelMetadata(requestedId)?.name ?? requestedId;
  const resolvedLabel = selectableModelName(resolvedId) ?? resolvedId;
  return {
    requestedId,
    resolvedId,
    text: `${requestedLabel} is no longer available, so this chat now uses ${resolvedLabel}.`,
    successorId: null,
    successorName: null,
  };
}

/**
 * Selecting a model changes only the model. Extended
 * thinking is the user's choice and lives in `useThinkingStore`; the composer
 * already clears it when the newly selected model cannot reason
 * (`ChatComposerNew`'s capability effect), which is the one direction a model
 * switch is allowed to move it.
 */
function applyModelSelection(
  modelId: string,
  explicitProvider?: string | null,
  routeId?: string | null,
): Pick<ModelState, 'selectedModelId' | 'selectedModel' | 'selectedProvider' | 'selectedRouteId'> {
  const canonicalModelId = resolveSelectableModelId(modelId);
  const route = routeId
    ? listManagedRoutesForModel(canonicalModelId).find((entry) => entry.routeId === routeId)
    : null;
  const provider = route?.provider ?? resolveProvider(canonicalModelId, explicitProvider);

  return {
    selectedModelId: canonicalModelId,
    selectedModel: canonicalModelId,
    selectedProvider: provider,
    selectedRouteId: route?.routeId ?? null,
  };
}

const DEFAULT_ROUTING_PROFILE: RoutingProfileChoice = 'auto';

function persistedRoutingProfile(value: unknown): RoutingProfileChoice {
  return isRoutingProfileChoice(value) ? value : DEFAULT_ROUTING_PROFILE;
}

export const useModelStore = create<ModelState>()(
  persist(
    (set, get) => {
      // A model chosen by id is the person's pick; Auto by its id is plain Auto.
      const pickedModel = () => {
        const id = get().selectedModelId;
        if (noteModelChoice(id) && isAutoModeModelId(id)) set({ routingProfile: 'auto' });
      };
      return {
        ...applyModelSelection(DEFAULT_MODEL_ID),
        routingProfile: DEFAULT_ROUTING_PROFILE,
        availableModels: AVAILABLE_MODELS,
        loading: false,

        setSelectedModelId: (id, routeId) => {
          set((state) => ({
            ...state,
            ...applyModelSelection(id, null, routeId),
          }));
          pickedModel();
        },

        setSelectedModel: (id, provider) => {
          set((state) => ({
            ...state,
            ...applyModelSelection(id, provider),
          }));
          pickedModel();
        },

        selectModel: async (id, provider) => {
          set((state) => ({
            ...state,
            ...applyModelSelection(id, provider),
          }));
          pickedModel();
        },

        setSelectedProvider: (provider) => {
          set({ selectedProvider: provider, selectedRouteId: null });
        },

        setRoutingProfile: (profile) => {
          set({ routingProfile: profile });
          noteRoutingChoice(profile);
        },

        getSelectedModel: () => {
          const { selectedModelId } = get();
          return findSelectableModel(selectedModelId) ?? AVAILABLE_MODELS[0]!;
        },

        getAvailableModels: async () => AVAILABLE_MODELS,
      };
    },
    {
      name: 'agi-model-store',
      version: 6,
      storage: createJSONStorage(() => localStorage),
      partialize: (state): PersistedModelState => ({
        selectedModelId: state.selectedModelId,
        selectedProvider: state.selectedProvider,
        selectedRouteId: state.selectedRouteId,
        routingProfile: state.routingProfile,
      }),
      migrate: (persistedState: unknown) => {
        const state = (persistedState as Partial<PersistedModelState>) ?? {};
        return {
          ...applyModelSelection(
            state.selectedModelId ?? DEFAULT_MODEL_ID,
            state.selectedProvider,
            state.selectedRouteId,
          ),
          routingProfile: persistedRoutingProfile(state.routingProfile),
        };
      },
      // Zustand only calls `migrate` when a stored version differs. Validate in
      // `merge` as well so same-version stale IDs are repaired on every hydrate.
      merge: (persistedState, currentState) => {
        const state = (persistedState as Partial<PersistedModelState>) ?? {};
        return {
          ...currentState,
          ...applyModelSelection(
            state.selectedModelId ?? DEFAULT_MODEL_ID,
            state.selectedProvider,
            state.selectedRouteId,
          ),
          routingProfile: persistedRoutingProfile(state.routingProfile),
        };
      },
    },
  ),
);
