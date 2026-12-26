'use client';

import { priorTurnsHoldCache } from '@agiworkforce/routing';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type ButtonHTMLAttributes,
} from 'react';
import {
  Brain,
  ChevronDown,
  ChevronRight,
  Check,
  Code,
  Globe,
  Image as ImageIcon,
  ImagePlus,
  Lock,
  Monitor,
  Plug,
  Settings,
  Video,
  Zap,
  type Icon,
} from '@agiworkforce/icons';
import { cn } from '@shared/lib/utils';
import { toast } from 'sonner';
import {
  Drawer,
  DrawerContent,
  DrawerTitle,
  Popover,
  PopoverTrigger,
  PopoverContent,
  Slider,
  Spinner,
  useMenuKeyboard,
  useUiTranslation,
} from '@agiworkforce/ui';
import { useSettingsModal } from '@features/settings/components/SettingsModalProvider';
import { LOCAL_MODELS_SETTINGS_SECTION } from '@features/settings/lib/web-settings-sections';
import { formatLocalModelSize, type LocalModel } from '@agiworkforce/local-runtime-contract';
import { useLocalModelSelection, useLocalModels } from '@features/desktop-host';
import { useLeaveLocalModel } from '@features/chat/hooks/useLeaveLocalModel';
import {
  useModelStore,
  AVAILABLE_MODELS,
  findSelectableModel,
  isSelectableModelId,
  type AIModel,
} from '@shared/stores/model-store';
import { FreeQuotaModelSection } from './FreeQuotaModelSection';
import { freeQuotaSelection } from '@features/chat/lib/free-quota-selection';
import { useFreeModelSources } from '@features/chat/hooks/use-free-model-sources';
import { FREE_TRIAL_MODEL } from '@/lib/free-trial-config';
import { ModelCompatibilityNotice } from './ModelCompatibilityNotice';
import {
  evaluateModelCompatibility,
  type ContextSizedMessage,
  type ModelCompatibilityFinding,
} from './model-compatibility';
import { describeFallbackReason } from '@/lib/chat-fallback-reason';
import { Switch } from '@agiworkforce/ui';
import { useTranslation } from 'react-i18next';
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from '@agiworkforce/ui';
import { PENDING_CONVERSATION_KEY, useChatStore } from '@shared/stores/web-chat-store';
import {
  EFFORT_LABEL,
  type Effort,
  EFFORT_DESCRIPTION,
  describeEffortStop,
  effortDescriptionKey,
  effortLadderFor,
  requestedThinkingFor,
  isFlagshipPickerModel,
  evaluateModelEnvironment,
  featureDefinition,
  featureMaturityLabel,
  getMinimumRequiredTier,
  getModelMetadataById,
  getNextUpgradeTier,
  isModelNew,
  resolveReasoningSettings,
  type ModelEnvironment,
} from '@agiworkforce/types';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { getBestAutoModeForTier, getModelReasoning, isAutoModeModelId } from '@shared/config/llm';
import {
  environmentAvailability,
  modelLock,
  planLockRowLabel,
} from '@features/chat/lib/model-plan-admission';
import { useModelPlanAdmission } from '@features/chat/lib/use-model-plan-admission';
import { FREE_MODEL_PROMOTION_PICKER_LABEL } from '@features/chat/lib/free-model-promotion-copy';
import {
  ROUTING_PROFILE_CHOICE_OPTIONS,
  conversationModelForRoutingChoice,
  modelMatchesPickerFilters,
  type ModelPickerFilterId,
  type ModelReasoning,
  type RoutingProfileChoice,
} from '@agiworkforce/types';
import { useThinkingStore } from '@shared/stores/thinking-store';
import { useFastModeAvailability } from '@/features/chat/hooks/use-fast-mode-availability';
import {
  resolveFreeLaneUiBuildEnabled,
  resolveFreeLaneUiEnabled,
} from '@features/chat/lib/free-lane-ui-gate';
import { MODEL_SELECTOR_TRIGGER_ID } from '@features/chat/lib/model-picker-trigger';
import { focusFollowUpComposer } from '@features/chat/hooks/use-focus-follow-up';
import { ProviderLogo } from './ProviderLogo';
import { ModelCatalogue } from './ModelCatalogue';
import {
  ModelLineDisclosure,
  ModelPickerFilters,
  ModelPickerHeader,
  ModelPickerSearch,
  MODEL_PICKER_QUICK_LABEL,
} from './ModelPickerChrome';
import { MODEL_MENU_WIDTH_CLASS } from './composer-menu';
import { useModelCatalogue } from '@features/chat/lib/use-model-catalogue';
import { openUpgrade } from '@shared/lib/app-commands';
import { effectiveRoutingProfile } from '@features/chat/lib/effective-routing-profile';
import { applyRoutingChoice } from '@features/chat/lib/routing-choice';
import { recordPickedModel, selectWithoutPicking } from '@features/chat/lib/last-picked-model';
import { useOverlayLayout } from '@features/chat/hooks/use-overlay-dialog';
import { useModelFavourites } from '@features/chat/lib/use-model-favourites';
import { useChatModelStore } from '@agiworkforce/unified-chat';
import {
  MODEL_PICKER_RELEASE_STAGE_LABEL,
  buildModelPickerShortList,
  resolveModelReleaseStage,
  resolvePlanLockLabel,
  type ModelPickerAutoRow,
  type ModelPickerCapabilityKey,
  type ModelPickerLock,
  type ModelPickerPriceBand,
  type ModelPickerRowModel,
} from '@agiworkforce/unified-chat/model-picker';

const FREE_LANE_SLOT_TEXT = 'Auto (free) · community models, capacity varies';
const TRIAL_SLOT_SUFFIX = 'is selected for the free web trial';
const MODEL_CATALOG_ENDPOINT = '/api/models';

/** Locked slot (upgrade prompt): a bordered pill signals it is not a live picker. */
const MODEL_LOCKED_TRIGGER_CLASS =
  'flex items-center gap-1.5 rounded-md border border-border/50 bg-muted/35 px-2 py-0.5 text-xs sm:px-2.5 sm:py-1 sm:text-sm text-muted-foreground transition-colors hover:bg-muted/55 hover:text-foreground pointer-coarse:min-h-11';
/** Live model trigger: plain text plus a chevron, no border or fill. */
const EFFORT_TRIGGER_CLASS =
  'flex min-h-7 shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground sm:min-h-8 sm:gap-1.5 sm:px-2.5 sm:py-1 sm:text-sm pointer-coarse:min-h-11';
const EFFORT_THUMB_INSET = '0.875rem';
const EFFORT_TRACK_CLASS = 'h-7 rounded-full bg-muted';
const EFFORT_RANGE_CLASS = 'bg-info';
const EFFORT_THUMB_CLASS = 'h-7 w-7 border-0 bg-[var(--chat-accent-on-secondary)] shadow-e2';
const LADDER_FULL_PERCENT = 100;
function ladderOffset(index: number, length: number): string {
  return `${(index / Math.max(length - 1, 1)) * LADDER_FULL_PERCENT}%`;
}
const EFFORT_OFF_LABEL = 'Off';
const THINKING_ON_LABEL = 'Thinking';
const TOP_PLAN_BADGE_TIER = 'max';
const FAST_MODE_LABEL = 'Fast mode';
const FAST_PILL_CLASS =
  'flex min-h-7 shrink-0 items-center rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-8 sm:text-sm pointer-coarse:min-h-11 @max-[32rem]:gap-0 @max-[32rem]:px-2 @max-[32rem]:pointer-coarse:min-w-11 @max-[32rem]:pointer-coarse:justify-center';
const FAST_PILL_OFF_CLASS =
  'border-[var(--chat-border)] text-muted-foreground hover:bg-muted/60 hover:text-foreground';
const FAST_PILL_ON_CLASS = 'border-transparent bg-muted text-foreground hover:bg-muted/80';
const MODEL_TRIGGER_CLASS =
  'flex min-h-7 min-w-0 max-w-full items-center gap-1 overflow-hidden rounded-md px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground sm:min-h-8 sm:gap-1.5 sm:px-2.5 sm:py-1 sm:text-sm pointer-coarse:min-h-11 max-md:pointer-coarse:min-w-11 max-md:pointer-coarse:justify-center';

const CACHE_RESET_HINT_TEXT = 'Switching models here starts a new prompt cache';

const PICKER_VIEWPORT_INSET_PX = 16;
const PICKER_ANCHOR_OFFSET_PX = 6;
const PICKER_ROW_ATTR = 'data-picker-row';
const PICKER_ITEM_SELECTOR = `[${PICKER_ROW_ATTR}]`;
const PICKER_FOCUSABLE_SELECTOR = 'button:not([disabled]), input, a[href], [tabindex="0"]';
const PICKER_ROW_CLASS =
  'flex h-12 w-full shrink-0 items-center gap-2.5 rounded-md px-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--chat-focus-ring)]';
const PICKER_ROW_NAME_CLASS = 'block truncate text-sm leading-5';
const PICKER_ROW_GUIDANCE_CLASS = 'block truncate text-xs leading-4 text-muted-foreground';
const PICKER_ROW_WRAPPED_GUIDANCE_CLASS = 'block text-xs leading-4 text-muted-foreground';
const PICKER_BADGE_CLASS = 'shrink-0 rounded-full px-1.5 py-px text-xs font-semibold';
const PICKER_ICON_SIZE = 16;
const NEW_MODEL_LABEL = 'New';
const PLAN_LOADING_LABEL = "Loading your plan's models…";
const PLAN_RETRY_LABEL = "Could not load your plan's models. Try again";
const PICKER_TRIGGER_ICON_SIZE = 12;
const PICKER_CATALOGUE_WIDTH_CLASS =
  'w-[min(max(var(--picker-catalogue-width),36rem),48rem,calc(100vw-1rem))]';
const PICKER_SHEET_CLASS = 'max-h-[85dvh] border-[var(--chat-border)] bg-background';
const PICKER_SHEET_BODY_CLASS = 'flex min-h-0 flex-1 flex-col overflow-y-hidden';
const PICKER_SECTION_LABEL_CLASS = 'px-3 pb-1 pt-2 text-xs font-medium text-muted-foreground';

const CAPABILITY_GLYPHS: Readonly<
  Record<ModelPickerCapabilityKey, { label: string; Glyph: Icon }>
> = {
  vision: { label: 'Vision', Glyph: ImageIcon },
  thinking: { label: 'Reasoning', Glyph: Brain },
  tools: { label: 'Tools', Glyph: Plug },
  search: { label: 'Search', Glyph: Globe },
  codeExecution: { label: 'Code', Glyph: Code },
  imageGen: { label: 'Image output', Glyph: ImagePlus },
  videoGen: { label: 'Video output', Glyph: Video },
};

const LOCAL_SECTION_LABEL = 'On this device';
const LOCAL_BADGE_LABEL = 'Local';
const LOCAL_BADGE_TONE_CLASS = 'bg-[var(--chat-info)]/15 text-[var(--chat-info-text)]';
const LOCAL_GROUP_LABEL_CLASS = 'px-3 pb-0.5 pt-1.5 text-xs font-medium text-muted-foreground';
const FREE_QUOTA_BADGE_LABEL = 'Free';
const LOCAL_GRANT_LABEL = 'Use models on this device';
const LOCAL_GRANT_GUIDANCE = 'Asks once, then lists what Ollama and LM Studio have loaded';
const LOCAL_EMPTY_TEXT = 'No models loaded on this device yet.';

const PLAN_PAGE_LINK_TEXT = 'What each plan includes';
const AUTO_GUIDANCE = 'Picks a model for each message';
const PICKER_TITLE = 'Models';
const PICKER_QUERY_LABEL = 'Matching';
const PICKER_COMPOSER_CARD_ID = 'chat-composer';
const PICKER_COMPOSER_CARD_GAP_PX = 8;
const PICKER_MAX_HEIGHT_PX = 544;
/** The heading, search, filters and footer rows, and four model rows under them. */
const PICKER_MIN_HEIGHT_PX = 456;
const PICKER_UNMEASURED_MAX_HEIGHT = `min(34rem,var(--radix-popover-content-available-height))`;

type PickerPlacement = {
  side: 'top' | 'bottom' | 'left' | 'right';
  shiftPx: number;
  maxHeightPx: number | null;
  maxWidthPx: number | null;
};

const PICKER_UNMEASURED_PLACEMENT: PickerPlacement = {
  side: 'top',
  shiftPx: 0,
  maxHeightPx: null,
  maxWidthPx: null,
};

function pickerPlacementFor(
  trigger: Pick<DOMRect, 'top' | 'bottom' | 'left' | 'right'>,
  card: Pick<DOMRect, 'top' | 'bottom' | 'width'>,
  viewport: { height: number; width: number },
): PickerPlacement {
  if (card.width === 0) return PICKER_UNMEASURED_PLACEMENT;
  const clear = PICKER_COMPOSER_CARD_GAP_PX - PICKER_ANCHOR_OFFSET_PX;
  const roomAbove = Math.max(0, card.top - PICKER_COMPOSER_CARD_GAP_PX - PICKER_VIEWPORT_INSET_PX);
  const roomBelow = Math.max(
    0,
    viewport.height - card.bottom - PICKER_COMPOSER_CARD_GAP_PX - PICKER_VIEWPORT_INSET_PX,
  );
  // A composer in the middle of the page leaves too little on either side of it for a list, so the
  // menu opens beside its trigger, over the message box, and has the height of the page.
  if (Math.max(roomAbove, roomBelow) < PICKER_MIN_HEIGHT_PX) {
    const roomLeft = trigger.left;
    const roomRight = viewport.width - trigger.right;
    return {
      side: roomLeft >= roomRight ? 'left' : 'right',
      shiftPx: 0,
      maxHeightPx: Math.min(PICKER_MAX_HEIGHT_PX, viewport.height - 2 * PICKER_VIEWPORT_INSET_PX),
      maxWidthPx:
        Math.max(roomLeft, roomRight) - PICKER_ANCHOR_OFFSET_PX - PICKER_VIEWPORT_INSET_PX,
    };
  }
  if (roomAbove >= PICKER_MAX_HEIGHT_PX || roomAbove >= roomBelow) {
    return {
      side: 'top',
      shiftPx: -Math.max(0, trigger.top - card.top + clear),
      maxHeightPx: Math.min(PICKER_MAX_HEIGHT_PX, roomAbove),
      maxWidthPx: null,
    };
  }
  return {
    side: 'bottom',
    shiftPx: Math.max(0, card.bottom - trigger.bottom + clear),
    maxHeightPx: Math.min(PICKER_MAX_HEIGHT_PX, roomBelow),
    maxWidthPx: null,
  };
}
const MANAGED_CLOUD_PROVIDER_KEY = 'managed_cloud';
const COMING_SOON_LOCK_LABEL = 'Coming soon';
const ENVIRONMENT_LOCK_LABEL = 'Beta';
const autoContinuityGuidance = (displayName: string) => `Stays on ${displayName} for this chat`;

type ProviderAvailability = { state: 'degraded'; reason: string; until: string };

interface ModelCatalogEntry {
  provider: string;
  availability: { state: 'available' } | ProviderAvailability;
}

async function fetchProviderAvailability(
  signal: AbortSignal,
): Promise<Record<string, ProviderAvailability>> {
  const response = await fetch(MODEL_CATALOG_ENDPOINT, { signal });
  if (!response.ok) return {};
  const body = (await response.json()) as { models?: ModelCatalogEntry[] };
  const byProvider: Record<string, ProviderAvailability> = {};
  for (const entry of body.models ?? []) {
    if (entry.availability.state === 'degraded') byProvider[entry.provider] = entry.availability;
  }
  return byProvider;
}

/**
 * The gate's two overrides are client-only, so a server render that honoured
 * them would label this slot differently from the markup the browser hydrates
 * against. `getServerSnapshot` pins the first client render to the build
 * default, and React re-renders once hydration is done.
 */
const subscribeToFreeLaneUiMode = () => () => {};

function useFreeLaneUiEnabled(): boolean {
  return useSyncExternalStore(
    subscribeToFreeLaneUiMode,
    resolveFreeLaneUiEnabled,
    resolveFreeLaneUiBuildEnabled,
  );
}

const subscribeToHydration = () => () => {};
const hydratedSnapshot = () => true;
const serverSnapshot = () => false;

function useHydrated(): boolean {
  return useSyncExternalStore(subscribeToHydration, hydratedSnapshot, serverSnapshot);
}

function initialSelectedModel(): AIModel {
  const { selectedModelId } = useModelStore.getInitialState();
  return AVAILABLE_MODELS.find((model) => model.id === selectedModelId) ?? AVAILABLE_MODELS[0]!;
}

// ---------------------------------------------------------------------------
// Reasoning / effort capability (per-model, driven by models.json `reasoning`).
//
// The flyout is rendered off `model.reasoning.control` + `supportedEfforts` so
// each model shows ONLY the effort marks it actually accepts, fixing the prior
// "xhigh/max shown (and disabled) for every model" behaviour. See
// docs/research/reasoning-effort-capability-matrix-2026-07-10.md (UI adaptation).
// ---------------------------------------------------------------------------

/** The per-model reasoning block (absent ⇒ non-reasoning `none`). */
function reasoningFor(model: AIModel): ModelReasoning {
  return getModelReasoning(model.id);
}

/** Whether this model exposes any reasoning/effort control at all. */
function modelSupportsThinking(model: AIModel): boolean {
  const r = reasoningFor(model);
  return r.capable && r.control !== 'none';
}

/** Whether the flyout should show a separate on/off switch (vs a `none` mark). */
function showsThinkingSwitch(r: ModelReasoning): boolean {
  if (r.control === 'none' || r.control === 'always_on') return false;
  // effort_levels with a `none` mark encodes off in the slider itself.
  if (r.control === 'effort_levels' && (r.supportedEfforts ?? []).includes('none')) return false;
  return r.canDisableThinking ?? true;
}

/**
 * Drives the plan usage warning for the catalog's premium models.
 * Uses the catalog tier the picker's Premium badge uses, so the two cannot disagree.
 */
function isHighUsageRateModel(model: AIModel): boolean {
  return isFlagshipPickerModel(model.id);
}

// ---------------------------------------------------------------------------
// Deprecation advance-warning. `model.deprecationDate` (model-store.ts) is only
// ever set to a date still in the future, because the picker drops a model
// outright once its deprecation_date has passed (isCurrentModel). This renders
// the advance notice for the window leading up to that deadline, matching
// ChatGPT's in-picker "Leaving on <date>" countdown.
// ---------------------------------------------------------------------------

/** How many days ahead of the scheduled retirement the picker starts warning. */
const DEPRECATION_WARNING_WINDOW_DAYS = 30;

/** Inline "Leaving on <date>" label for a model within its warning window. */
function deprecationWarningFor(model: AIModel): { shortLabel: string; fullLabel: string } | null {
  if (!model.deprecationDate) return null;
  const retiresAt = Date.parse(model.deprecationDate);
  if (Number.isNaN(retiresAt)) return null;
  const daysUntil = (retiresAt - Date.now()) / (1000 * 60 * 60 * 24);
  if (daysUntil <= 0 || daysUntil > DEPRECATION_WARNING_WINDOW_DAYS) return null;
  const date = new Date(retiresAt);
  return {
    shortLabel: date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    fullLabel: date.toLocaleDateString(undefined, {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }),
  };
}

type CapabilityMark = { key: ModelPickerCapabilityKey; label: string; Glyph: Icon };

function capabilityMarks(keys: readonly ModelPickerCapabilityKey[]): CapabilityMark[] {
  return keys.map((key) => ({ key, ...CAPABILITY_GLYPHS[key] }));
}

function rowGuidance(
  model: AIModel,
  row: ModelPickerRowModel | undefined,
  degraded: ProviderAvailability | undefined,
  deprecation: { shortLabel: string } | null,
): string {
  if (degraded) return 'Unavailable right now';
  if (deprecation) return `Leaving ${deprecation.shortLabel}`;
  return row?.guidance ?? model.provider;
}

function PriceBand({ band }: { band: ModelPickerPriceBand }) {
  return (
    <span
      role="img"
      aria-label={`Price band ${band.filled} of ${band.scale}`}
      title={`Price band ${band.filled} of ${band.scale}`}
      className="flex shrink-0 items-end gap-px"
    >
      {Array.from({ length: band.scale }, (_, index) => (
        <span
          key={index}
          aria-hidden="true"
          className={[
            'w-0.5 rounded-sm',
            index < band.filled ? 'bg-foreground/45' : 'bg-muted-foreground/25',
          ].join(' ')}
          style={{ height: `${(index + 1) * 2 + 2}px` }}
        />
      ))}
    </span>
  );
}

/**
 * Partition models into "recommended" (top ~4 for the user's tier) and
 * "more" (the rest). Flagship (locked) models always appear in recommended
 * with an isLocked flag so free users see them with an inline Upgrade link.
 *
 * When a search query is present we skip partitioning so the user sees all
 * matching results in a flat list.
 *
 * Uses modelLock() for all lock decisions so tier gating and env gating are
 * always applied together, no partial-update leak.
 */

function AutoRow({
  auto,
  isSelected,
  onSelect,
}: {
  auto: ModelPickerAutoRow;
  isSelected: boolean;
  onSelect?: () => void;
}) {
  return (
    <button
      type="button"
      {...{ [PICKER_ROW_ATTR]: '' }}
      className={[
        PICKER_ROW_CLASS,
        'h-auto min-h-12 py-2',
        'cursor-pointer hover:bg-muted/60 focus-visible:bg-muted/60',
      ].join(' ')}
      onClick={onSelect}
      aria-pressed={isSelected}
      aria-label={auto.label}
    >
      <ProviderLogo providerKey={MANAGED_CLOUD_PROVIDER_KEY} size={PICKER_ICON_SIZE} />
      <span className="min-w-0 flex-1">
        <span
          className={[
            PICKER_ROW_NAME_CLASS,
            isSelected ? 'font-medium text-foreground' : 'text-foreground',
          ].join(' ')}
        >
          {auto.label}
        </span>
        <span className={PICKER_ROW_WRAPPED_GUIDANCE_CLASS}>{auto.guidance}</span>
        {auto.continuity && (
          <span className={PICKER_ROW_WRAPPED_GUIDANCE_CLASS}>{auto.continuity}</span>
        )}
      </span>
      {isSelected && <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />}
    </button>
  );
}

function UnresolvedPlanRow({
  failed,
  reading,
  onRetry,
}: {
  failed: boolean;
  reading: boolean;
  onRetry: () => void;
}) {
  if (failed) {
    return (
      <button
        type="button"
        {...{ [PICKER_ROW_ATTR]: '' }}
        className={`${PICKER_ROW_CLASS} cursor-pointer text-sm text-foreground hover:bg-muted/60 focus-visible:bg-muted/60`}
        aria-busy={reading || undefined}
        aria-disabled={reading || undefined}
        onClick={() => {
          if (!reading) onRetry();
        }}
      >
        {reading && <Spinner size="sm" aria-hidden="true" />}
        {PLAN_RETRY_LABEL}
      </button>
    );
  }
  return (
    <div role="status" className="flex items-center gap-2 px-3 py-2 text-sm text-muted-foreground">
      <Spinner size="sm" />
      <span>{PLAN_LOADING_LABEL}</span>
    </div>
  );
}

function LocalHiddenModels({ reasons }: { reasons: string[] }) {
  return (
    <div role="status" className="px-3 py-1.5">
      {reasons.map((reason) => (
        <p key={reason} className="text-xs leading-5 text-muted-foreground">
          {reason}
        </p>
      ))}
    </div>
  );
}

interface LocalModelGroup {
  serverId: LocalModel['serverId'];
  serverLabel: string;
  models: LocalModel[];
}

function groupLocalModelsByServer(models: readonly LocalModel[]): LocalModelGroup[] {
  const groups = new Map<LocalModel['serverId'], LocalModelGroup>();
  for (const model of models) {
    const group = groups.get(model.serverId);
    if (group) group.models.push(model);
    else
      groups.set(model.serverId, {
        serverId: model.serverId,
        serverLabel: model.serverLabel,
        models: [model],
      });
  }
  return [...groups.values()];
}

function LocalModelSection({
  state,
  selectedId,
  onSelect,
}: {
  state: ReturnType<typeof useLocalModels>;
  selectedId: string | null;
  onSelect: (model: LocalModel) => void;
}) {
  if (!state.available) return null;

  return (
    <>
      <p className={`${PICKER_SECTION_LABEL_CLASS} flex items-center gap-1.5`}>
        <span>{LOCAL_SECTION_LABEL}</span>
        <span className={`${PICKER_BADGE_CLASS} ${LOCAL_BADGE_TONE_CLASS}`}>
          {LOCAL_BADGE_LABEL}
        </span>
      </p>
      {!state.granted ? (
        <button
          type="button"
          {...{ [PICKER_ROW_ATTR]: '' }}
          className={`${PICKER_ROW_CLASS} hover:bg-muted/60 focus-visible:bg-muted/60`}
          onClick={() => void state.grant()}
        >
          <Monitor className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className={`${PICKER_ROW_NAME_CLASS} text-foreground`}>{LOCAL_GRANT_LABEL}</span>
            <span className={PICKER_ROW_GUIDANCE_CLASS}>{LOCAL_GRANT_GUIDANCE}</span>
          </span>
        </button>
      ) : state.models.length === 0 ? (
        state.hiddenReasons.length > 0 ? (
          <LocalHiddenModels reasons={state.hiddenReasons} />
        ) : (
          <p className="px-3 py-2 text-xs text-muted-foreground">{LOCAL_EMPTY_TEXT}</p>
        )
      ) : (
        groupLocalModelsByServer(state.models).map((group) => (
          <div key={group.serverId} role="group" aria-label={group.serverLabel}>
            <p className={LOCAL_GROUP_LABEL_CLASS} aria-hidden="true">
              {group.serverLabel}
            </p>
            {group.models.map((model) => {
              const isSelected = model.id === selectedId;
              return (
                <button
                  key={model.id}
                  type="button"
                  {...{ [PICKER_ROW_ATTR]: '' }}
                  className={`${PICKER_ROW_CLASS} hover:bg-muted/60 focus-visible:bg-muted/60`}
                  onClick={() => onSelect(model)}
                  aria-pressed={isSelected}
                  aria-label={`${model.name} - ${model.serverLabel}, runs on this device`}
                >
                  <Monitor className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span
                        className={[
                          PICKER_ROW_NAME_CLASS,
                          isSelected
                            ? 'font-medium text-foreground'
                            : 'font-normal text-foreground',
                        ].join(' ')}
                      >
                        {model.name}
                      </span>
                      <span className={`${PICKER_BADGE_CLASS} ${LOCAL_BADGE_TONE_CLASS}`}>
                        {LOCAL_BADGE_LABEL}
                      </span>
                    </span>
                    {model.sizeBillion !== undefined && (
                      <span className={PICKER_ROW_GUIDANCE_CLASS}>
                        {formatLocalModelSize(model.sizeBillion)}
                      </span>
                    )}
                  </span>
                  {isSelected && (
                    <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        ))
      )}
      {state.granted && state.models.length > 0 && state.hiddenReasons.length > 0 ? (
        <LocalHiddenModels reasons={state.hiddenReasons} />
      ) : null}
      {state.error ? (
        <p role="alert" className="px-3 py-1 text-xs text-danger">
          {state.error}
        </p>
      ) : null}
    </>
  );
}

function ModelRow({
  model,
  row,
  isSelected,
  isLocked,
  lockKind = 'tier',
  lockReason,
  onSelect,
  onUpgradeRequest,
  degraded,
  promotionLabel,
  compact = false,
  nested = false,
}: {
  model: AIModel;
  row?: ModelPickerRowModel;
  /** The name alone, as AGI Mobile lists models; guidance stays in the accessible description. */
  compact?: boolean;
  /** One of a provider's other models, opened under its lead row. */
  nested?: boolean;
  isSelected: boolean;
  isLocked: boolean;
  lockKind?: 'tier' | 'env' | 'coming_soon';
  lockReason?: string;
  onSelect?: () => void;
  onUpgradeRequest?: () => void;
  degraded?: ProviderAvailability;
  promotionLabel?: string;
}) {
  const fallbackPlanLabel = isLocked && lockKind === 'tier' ? resolvePlanLockLabel(model.id) : null;
  const planLockLabel = row?.lock
    ? row.lock.kind === 'plan'
      ? planLockRowLabel(row.lock.label)
      : row.lock.label
    : fallbackPlanLabel
      ? planLockRowLabel(fallbackPlanLabel)
      : null;
  const isEnvLocked = isLocked && lockKind === 'env';
  const isComingSoon = isLocked && lockKind === 'coming_soon';
  const isHardDisabled = isEnvLocked || isComingSoon;
  const marks = capabilityMarks(row?.capabilityKeys ?? []);
  const deprecationWarning = deprecationWarningFor(model);
  const releaseStage = isHardDisabled ? null : resolveModelReleaseStage(model.id, model.name);
  const releaseStageLabel = releaseStage ? MODEL_PICKER_RELEASE_STAGE_LABEL[releaseStage] : null;
  const topPlanLabel =
    !isLocked && getMinimumRequiredTier(model.id) === TOP_PLAN_BADGE_TIER
      ? resolvePlanLockLabel(model.id)
      : null;
  const newLabel = !isHardDisabled && isModelNew(model.id, new Date()) ? NEW_MODEL_LABEL : null;
  const guidance = promotionLabel ?? rowGuidance(model, row, degraded, deprecationWarning);

  const handleLockedClick = () => {
    if (isHardDisabled) return;
    onUpgradeRequest?.();
  };

  const promotedAriaLabel = promotionLabel ? `${model.name} - ${promotionLabel}` : null;
  const baseAriaLabel = isComingSoon
    ? `${model.name} - ${lockReason ?? 'coming soon'} (not yet available)`
    : isEnvLocked
      ? `${model.name} - ${lockReason ?? 'environment not available'}`
      : isLocked
        ? `${model.name} - ${planLockLabel ?? 'requires upgrade'}`
        : (promotedAriaLabel ?? model.name);
  const ariaLabel = [
    baseAriaLabel,
    newLabel,
    topPlanLabel,
    releaseStageLabel,
    deprecationWarning ? `Leaving on ${deprecationWarning.fullLabel}` : null,
    degraded ? degraded.reason : null,
  ]
    .filter(Boolean)
    .join(' - ');
  const descriptionId = useId();
  const showUsageWarning = !degraded && !isHardDisabled && isHighUsageRateModel(model);
  const description = [
    marks.map((mark) => mark.label).join(', '),
    showUsageWarning && 'Can use plan limits faster than other models.',
  ]
    .filter(Boolean)
    .join('. ');
  const usageLabel = showUsageWarning ? (
    <span className="text-[var(--chat-warning-fg)]">Higher usage</span>
  ) : null;
  const hasPriorityGuidance = Boolean(deprecationWarning || promotionLabel);

  const textBlock = (
    <span className="min-w-0 flex-1">
      <span
        className={[
          PICKER_ROW_NAME_CLASS,
          isLocked
            ? 'text-muted-foreground'
            : isSelected
              ? 'font-medium text-foreground'
              : 'font-normal text-foreground',
        ].join(' ')}
      >
        {model.name}
      </span>
      <span
        className={compact ? `${PICKER_ROW_GUIDANCE_CLASS} sr-only` : PICKER_ROW_GUIDANCE_CLASS}
      >
        {usageLabel && !hasPriorityGuidance && (
          <>
            {usageLabel}
            {' · '}
          </>
        )}
        {guidance}
        {usageLabel && hasPriorityGuidance && (
          <>
            {' · '}
            {usageLabel}
          </>
        )}
      </span>
    </span>
  );

  return (
    <button
      type="button"
      disabled={isHardDisabled}
      {...{ [PICKER_ROW_ATTR]: '' }}
      className={[
        PICKER_ROW_CLASS,
        nested ? 'ps-10' : '',
        isComingSoon
          ? 'cursor-not-allowed opacity-45'
          : isEnvLocked
            ? 'cursor-not-allowed opacity-80'
            : isLocked
              ? 'cursor-pointer opacity-80 hover:bg-muted/40 hover:opacity-100 focus-visible:bg-muted/40 focus-visible:opacity-100'
              : 'cursor-pointer hover:bg-muted/60 focus-visible:bg-muted/60',
      ].join(' ')}
      onClick={isLocked ? handleLockedClick : onSelect}
      aria-pressed={isSelected && !isLocked}
      aria-label={ariaLabel}
      aria-describedby={description ? descriptionId : undefined}
      title={isComingSoon ? lockReason : undefined}
    >
      <ProviderLogo providerKey={model.providerKey} size={PICKER_ICON_SIZE} />
      {description && (
        <span id={descriptionId} className="sr-only">
          {description}
        </span>
      )}
      {degraded ? (
        <Tooltip>
          <TooltipTrigger asChild>{textBlock}</TooltipTrigger>
          <TooltipContent side="left" sideOffset={8}>
            {degraded.reason}
          </TooltipContent>
        </Tooltip>
      ) : (
        textBlock
      )}
      <span className="ms-auto flex shrink-0 items-center gap-2">
        {row?.priceBand && <PriceBand band={row.priceBand} />}
        {newLabel && (
          <span
            data-testid="model-new-badge"
            className={`${PICKER_BADGE_CLASS} border border-[var(--chat-info)] normal-case text-[var(--chat-info-text)]`}
          >
            {newLabel}
          </span>
        )}
        {topPlanLabel && (
          <span
            data-testid="model-plan-badge"
            className={`${PICKER_BADGE_CLASS} border border-[var(--chat-border-strong)] normal-case text-muted-foreground`}
          >
            {topPlanLabel}
          </span>
        )}
        {releaseStageLabel && (
          <span className={`${PICKER_BADGE_CLASS} bg-muted/60 text-muted-foreground`}>
            {releaseStageLabel}
          </span>
        )}
        {isComingSoon && (
          <span
            className={`${PICKER_BADGE_CLASS} bg-muted/50 text-muted-foreground`}
            aria-label={lockReason ?? 'coming soon'}
            title={lockReason}
          >
            Coming soon
          </span>
        )}
        {isEnvLocked && (
          <span
            className={`${PICKER_BADGE_CLASS} bg-muted/60 text-muted-foreground`}
            aria-label={lockReason ?? 'environment not available'}
            title={lockReason}
          >
            Beta
          </span>
        )}
        {!isHardDisabled && isLocked && (
          <span
            className={`${PICKER_BADGE_CLASS} shrink-0 whitespace-nowrap bg-primary/10 normal-case text-primary`}
            aria-label={planLockLabel ?? 'Requires upgrade'}
          >
            <Lock className="me-0.5 inline h-4 w-4 align-[-0.1em]" aria-hidden="true" />
            {planLockLabel ?? 'Upgrade'}
          </span>
        )}
        {isSelected && !isLocked && (
          <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        )}
      </span>
    </button>
  );
}

interface ComposerFooterProps {
  conversationId?: string | null;
  /**
   * Where a new-chat composer that is not the home composer keeps its thinking
   * choice (a project page's). Read only while `conversationId` is null.
   */
  thinkingScope?: string;
  showModelSelector?: boolean;
  onUpgradeRequest?: () => void;
  /**
   * Durably change the active conversation's model. When absent (for example
   * the Settings default-model row), selection remains local-only.
   */
  onModelChange?: (modelId: string) => Promise<boolean>;
  /** When true, render the selected model as a locked status pill instead of a dropdown. */
  lockModelSelector?: boolean;
  /**
   * Inline mode: render ONLY the model selector cluster (no hint, budget,
   * or usage rows) so it can be dropped directly into the composer's control
   * row. Used by the empty-state composer to keep everything on one bottom row.
   */
  inline?: boolean;
  /** Extra classes applied to the outer element (e.g. flex order / ms-auto). */
  className?: string;
  /** Images staged in the composer but not yet sent, for the compatibility check. */
  pendingImageCount?: number;
  pendingAttachmentCount?: number;
  /** A tool control (search, connectors, code execution) is armed for the next turn. */
  toolsArmed?: boolean;
  /** What those armed controls are called, for the compatibility copy. */
  toolsLabel?: string;
  /** The workspace has not turned fast mode on for this account. */
  fastModeDisabledByWorkspace?: boolean;
}

export function ComposerFooter({
  conversationId,
  thinkingScope,
  showModelSelector = true,
  onUpgradeRequest,
  onModelChange,
  lockModelSelector = false,
  inline = false,
  className,
  pendingImageCount = 0,
  pendingAttachmentCount = 0,
  toolsArmed = false,
  toolsLabel,
  fastModeDisabledByWorkspace = false,
}: ComposerFooterProps) {
  const effortPanelId = useId();
  const triggerReceiptId = useId();
  const [nameTipOpen, setNameTipOpen] = useState(false);
  const nameTipHeldRef = useRef(false);
  const handleNameTipOpenChange = useCallback((next: boolean) => {
    if (next && nameTipHeldRef.current) return;
    setNameTipOpen(next);
  }, []);
  const releaseNameTip = useCallback(() => {
    nameTipHeldRef.current = false;
  }, []);
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [catalogueOpen, setCatalogueOpen] = useState(false);
  const [pickerFilters, setPickerFilters] = useState<ModelPickerFilterId[]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [openModelLines, setOpenModelLines] = useState<ReadonlySet<string>>(() => new Set());
  const [effortOpen, setEffortOpen] = useState(false);
  const { t: tChat } = useTranslation('chat');
  const effortDescriptionId = useId();
  const effortPanelRef = useRef<HTMLDivElement>(null);
  const [pendingSwitch, setPendingSwitch] = useState<{
    model: AIModel;
    findings: ModelCompatibilityFinding[];
    choice?: RoutingProfileChoice;
  } | null>(null);
  const [providerAvailability, setProviderAvailability] = useState<
    Record<string, ProviderAvailability>
  >({});
  const [pickerPlacement, setPickerPlacement] = useState(PICKER_UNMEASURED_PLACEMENT);
  const [catalogueAnchor, setCatalogueAnchor] = useState<{
    alignOffsetPx: number;
    widthPx: number;
  } | null>(null);
  const pickerLayout = useOverlayLayout();
  const modelTriggerRef = useRef<HTMLButtonElement>(null);
  const pickerPanelRef = useRef<HTMLDivElement>(null);
  const pickerListRef = useRef<HTMLDivElement>(null);
  const pickerSearchRef = useRef<HTMLInputElement>(null);
  const freePlanRef = useRef(false);
  const closedBySelectionRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    const measure = () => {
      const trigger = modelTriggerRef.current;
      const card = document.getElementById(PICKER_COMPOSER_CARD_ID);
      if (!trigger || !card) {
        setPickerPlacement(PICKER_UNMEASURED_PLACEMENT);
        setCatalogueAnchor(null);
        return;
      }
      const triggerRect = trigger.getBoundingClientRect();
      const cardRect = card.getBoundingClientRect();
      setPickerPlacement(
        pickerPlacementFor(triggerRect, cardRect, {
          height: window.innerHeight,
          width: window.innerWidth,
        }),
      );
      setCatalogueAnchor({
        alignOffsetPx: -(cardRect.right - triggerRect.right),
        widthPx: cardRect.width,
      });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [open, catalogueOpen]);

  // The list is capped at the room beside the composer, so a long list opens
  // with the chosen row below the fold. The placement measure above changes the
  // cap after the first paint, hence its height is a dependency.
  const pickerMaxHeightPx = pickerPlacement.maxHeightPx;
  useEffect(() => {
    if (!open || catalogueOpen) return;
    pickerListRef.current
      ?.querySelector<HTMLElement>('[aria-pressed="true"]')
      ?.scrollIntoView?.({ block: 'nearest' });
  }, [open, catalogueOpen, pickerMaxHeightPx]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    fetchProviderAvailability(controller.signal)
      .then(setProviderAvailability)
      .catch(() => undefined);
    return () => controller.abort();
  }, [open]);

  const closeModelPopover = useCallback(() => {
    setOpen(false);
    setSearchQuery('');
    setCatalogueOpen(false);
    setPendingSwitch(null);
    setFiltersOpen(false);
    setOpenModelLines(new Set());
  }, []);

  const closeCatalogue = useCallback(() => {
    setCatalogueOpen(false);
    setSearchQuery('');
  }, []);

  /**
   * A dialog keeps Tab inside itself. jsdom moves no focus on Tab and the
   * popover is not modal, so the cycle is explicit here.
   */
  const handleCatalogueKeys = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      const panel = pickerPanelRef.current;
      if (!panel) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeCatalogue();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(
        panel.querySelectorAll<HTMLElement>(PICKER_FOCUSABLE_SELECTOR),
      ).filter((element) => !element.hasAttribute('disabled'));
      if (focusable.length === 0) return;
      event.preventDefault();
      event.stopPropagation();
      const current = focusable.indexOf(document.activeElement as HTMLElement);
      const step = event.shiftKey ? -1 : 1;
      const next = current === -1 ? 0 : (current + step + focusable.length) % focusable.length;
      focusable[next]?.focus();
    },
    [closeCatalogue],
  );

  const handlePickerTypeAhead = useCallback((event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (freePlanRef.current) return;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) {
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'Backspace') {
      event.stopPropagation();
      setSearchQuery((query) => query.slice(0, -1));
      return;
    }
    if (event.key.length !== 1 || event.key === ' ') return;
    event.stopPropagation();
    // preventDefault matters: without it the browser also delivers this same
    // character to the catalogue's field once it mounts and autofocuses, so the
    // query opened with its first letter doubled. jsdom cannot see that.
    event.preventDefault();
    // The search field sits at the top of the picker: a typed character goes there and narrows the
    // list in place, as on AGI Mobile.
    pickerSearchRef.current?.focus();
    setSearchQuery((query) => query + event.key);
  }, []);

  useMenuKeyboard({
    open: open && !catalogueOpen,
    onClose: closeModelPopover,
    panelRef: pickerPanelRef,
    triggerRef: modelTriggerRef,
    itemSelector: PICKER_ITEM_SELECTOR,
    disabledItemsFocusable: true,
    autoFocusFirstItem: false,
  });

  // The filter controls above the list are menu items too, so arrows reach them, but opening the
  // picker lands on the first model row, as the leaders' pickers do.
  const focusFirstModelRow = useCallback(() => {
    const row = pickerListRef.current?.querySelector<HTMLElement>(PICKER_ITEM_SELECTOR);
    row?.focus();
    return row !== null && row !== undefined;
  }, []);
  useLayoutEffect(() => {
    if (open && !catalogueOpen) focusFirstModelRow();
  }, [open, catalogueOpen, focusFirstModelRow]);
  const handlePickerOpenAutoFocus = useCallback(
    (event: Event) => {
      if (focusFirstModelRow()) event.preventDefault();
    },
    [focusFirstModelRow],
  );

  const selectedModelId = useModelStore((s) => s.selectedModelId);
  const setSelectedModelId = useModelStore((s) => s.setSelectedModelId);
  const routingProfile = useModelStore((s) => s.routingProfile);
  const routingProfileLabel =
    isAutoModeModelId(selectedModelId) && routingProfile !== 'auto'
      ? routingProfile === 'speed'
        ? MODEL_PICKER_QUICK_LABEL
        : ROUTING_PROFILE_CHOICE_OPTIONS.find((option) => option.choice === routingProfile)?.label
      : undefined;
  const getSelectedModel = useModelStore((s) => s.getSelectedModel);
  const thinkingScopeKey =
    conversationId === null ? (thinkingScope ?? PENDING_CONVERSATION_KEY) : conversationId;
  const globalThinkingEnabled = useThinkingStore((s) => s.enabled);
  const globalThinkingEffort = useThinkingStore((s) => s.effort) ?? undefined;
  const conversationThinking = useThinkingStore((s) =>
    thinkingScopeKey ? s.byConversation?.[thinkingScopeKey] : undefined,
  );
  const pickedThinking = conversationThinking?.enabled ?? globalThinkingEnabled;
  const thinkingEffort = conversationThinking?.effort ?? globalThinkingEffort;
  const setGlobalThinkingEnabled = useThinkingStore((s) => s.setEnabled);
  const setGlobalThinkingEffort = useThinkingStore((s) => s.setEffort);
  const setConversationEnabled = useThinkingStore((s) => s.setConversationEnabled);
  const setConversationEffort = useThinkingStore((s) => s.setConversationEffort);
  const clearConversationPreference = useThinkingStore((s) => s.clearConversationPreference);
  const setThinkingEnabled = (enabled: boolean) => {
    if (thinkingScopeKey) setConversationEnabled(thinkingScopeKey, enabled);
    else setGlobalThinkingEnabled(enabled);
  };
  const setThinkingEffort = (effort: Effort) => {
    if (thinkingScopeKey) setConversationEffort(thinkingScopeKey, effort);
    if (!thinkingScopeKey || effort !== 'none') setGlobalThinkingEffort(effort);
  };
  const fastEnabled = useThinkingStore((s) => s.fast);
  const setFastEnabled = useThinkingStore((s) => s.setFast);
  const {
    tier,
    knownTier,
    billingPolicyReady,
    freePlan,
    promotionReady,
    promotion,
    promotedModelId,
    creditsPay,
  } = useModelPlanAdmission();
  freePlanRef.current = freePlan;
  const planResolved = knownTier !== null;
  const paidPlan = planResolved && !freePlan;
  // Free has no Quick choice, and Auto is already held to the economy profile there.
  const shownRoutingProfile = effectiveRoutingProfile(routingProfile, {
    known: planResolved,
    free: freePlan,
  });
  const planRequestFailed = useBillingStore((s) => s.error !== null);
  const planReading = useBillingStore((s) => s.isLoading);
  const reloadPlan = useBillingStore((s) => s.refreshUser);

  useEffect(() => {
    if (!freePlan) return;
    setCatalogueOpen(false);
    setSearchQuery('');
  }, [freePlan]);

  const hydrated = useHydrated();
  const selectedModel = hydrated ? getSelectedModel() : initialSelectedModel();

  // Prompt-cache accounting: switching the model mid-conversation resets the cache and re-bills
  // prior context at full input price (caching is per-model). The switch itself is never blocked;
  // the note is the disclosure. Logic lives in the shared @agiworkforce/routing policy.
  //
  // Count only COMPLETED assistant turns in an ACTIVE conversation:
  //   - `activeConversationId` gate: an empty/new chat holds no cached prefix.
  //   - `!m.isStreaming` gate: the assistant message added at the START of the
  //     very first turn is an empty streaming placeholder, not cached context.
  const assistantTurnCount = useChatStore((s) =>
    s.activeConversationId
      ? s.messages.filter((m) => m.role === 'assistant' && !m.isStreaming).length
      : 0,
  );
  const conversationModelId = useChatStore(
    (s) =>
      s.conversations.find((conversation) => conversation.id === s.activeConversationId)?.model ??
      null,
  );
  const [modelChangePending, setModelChangePending] = useState(false);

  const conversationMessages = useChatStore((s) => s.messages);
  const compatibilityRequest = useMemo(() => {
    const messages: ContextSizedMessage[] = conversationMessages.map((message) => ({
      role: message.role === 'system' ? 'system' : message.role,
      content: typeof message.content === 'string' ? message.content : '',
      ...(message.attachments && message.attachments.length > 0
        ? { multimodal_content: message.attachments }
        : {}),
    }));
    const historyImages = conversationMessages.some((message) =>
      (message.attachments ?? []).some((attachment) => attachment.type === 'image'),
    );
    const historicalAttachments = conversationMessages.some(
      (message) => (message.attachments?.length ?? 0) > 0,
    );
    return {
      messages,
      hasImages: historyImages || pendingImageCount > 0,
      hasAttachments: pendingAttachmentCount > 0,
      hasNonImageAttachments: pendingAttachmentCount > pendingImageCount,
      historicalAttachments,
      needsTools: toolsArmed,
      ...(toolsLabel ? { toolLabel: toolsLabel } : {}),
      planTier: knownTier,
    };
  }, [
    conversationMessages,
    pendingAttachmentCount,
    pendingImageCount,
    toolsArmed,
    toolsLabel,
    knownTier,
  ]);

  const selectedCompatibility = useMemo(
    () => evaluateModelCompatibility(selectedModelId, compatibilityRequest),
    [selectedModelId, compatibilityRequest],
  );

  // Every substitution the server disclosed on the last served turn is repeated
  // here, so the footer never shows a model the reply did not come from.
  const substitutionNotice = useMemo(() => {
    for (let i = conversationMessages.length - 1; i >= 0; i--) {
      const message = conversationMessages[i];
      if (!message || message.role !== 'assistant' || message.isStreaming) continue;
      const reason = message.fallbackReason;
      if (!reason) return null;
      const servedBy = message.model ? findSelectableModel(message.model)?.name : null;
      return describeFallbackReason(reason, servedBy ?? message.model ?? null);
    }
    return null;
  }, [conversationMessages]);

  const localModels = useLocalModels(open);
  const { openSettings } = useSettingsModal();
  const { t: tModels } = useUiTranslation('models');
  const localSelection = useLocalModelSelection((state) => state.selected);
  const selectLocalModel = useLocalModelSelection((state) => state.select);
  const { leaveLocalModel, dialog: localForkDialog } = useLeaveLocalModel(closeModelPopover);

  const handleSelectLocalModel = useCallback(
    (model: LocalModel) => {
      selectLocalModel(model);
      closedBySelectionRef.current = true;
      closeModelPopover();
    },
    [closeModelPopover, selectLocalModel],
  );

  const recentModelIds = useChatModelStore((state) => state.recentModelIds);
  const recordRecentModel = useChatModelStore((state) => state.recordRecentModel);
  const commitModel = useCallback(
    async (id: string, choice?: RoutingProfileChoice, keepOpen = false) => {
      if (!keepOpen) {
        closedBySelectionRef.current = true;
        closeModelPopover();
      }
      recordRecentModel(id);
      // A routing choice is saved with the chat as its model (Best is
      // auto-premium, Fast auto-economy) and applied only once that is saved.
      const savedId = choice ? conversationModelForRoutingChoice(choice) : id;
      if (!onModelChange) {
        setSelectedModelId(id);
        if (choice) applyRoutingChoice(choice);
        return;
      }
      if (modelChangePending) return;
      setModelChangePending(true);
      try {
        const saved = await onModelChange(savedId);
        if (!saved) {
          toast.error(
            'Could not save the model for this conversation. The previous model remains active.',
          );
        } else if (choice) {
          applyRoutingChoice(choice);
        }
      } catch {
        toast.error(
          'Could not save the model for this conversation. The previous model remains active.',
        );
      } finally {
        setModelChangePending(false);
      }
    },
    [closeModelPopover, modelChangePending, onModelChange, recordRecentModel, setSelectedModelId],
  );

  const handleSelectModel = useCallback(
    (model: AIModel, choice?: RoutingProfileChoice, keepOpen = false) => {
      if (localSelection) {
        leaveLocalModel(() => void commitModel(model.id, choice, keepOpen));
        return;
      }
      // Auto and Quick change no model id, but they change the chat's saved model
      // (Auto, Quick and Best are three different ids), so they are committed too.
      const savedModelId = choice ? conversationModelForRoutingChoice(choice) : model.id;
      const sameChatModel = conversationId ? conversationModelId === savedModelId : true;
      if (model.id === selectedModelId && sameChatModel) {
        if (choice) applyRoutingChoice(choice);
        else recordPickedModel(model.id);
        if (!keepOpen) {
          closedBySelectionRef.current = true;
          closeModelPopover();
        }
        return;
      }
      if (model.id === selectedModelId) {
        void commitModel(model.id, choice, keepOpen);
        return;
      }
      const { findings } = evaluateModelCompatibility(model.id, compatibilityRequest);
      const blocking = findings.filter((finding) => finding.code !== 'unknown_model');
      if (blocking.length > 0) {
        setPendingSwitch({ model, findings: blocking, ...(choice ? { choice } : {}) });
        return;
      }
      void commitModel(model.id, choice, keepOpen);
    },
    [
      selectedModelId,
      commitModel,
      closeModelPopover,
      conversationId,
      conversationModelId,
      localSelection,
      leaveLocalModel,
      compatibilityRequest,
    ],
  );

  const lockedDisplayModel =
    AVAILABLE_MODELS.find((model) => model.id === getBestAutoModeForTier(tier)) ?? selectedModel;

  const freeLaneUiEnabled = useFreeLaneUiEnabled();
  const lockedSlotText = freeLaneUiEnabled ? FREE_LANE_SLOT_TEXT : lockedDisplayModel.name;
  const lockedSlotLabel = freeLaneUiEnabled
    ? FREE_LANE_SLOT_TEXT
    : `${lockedDisplayModel.name} ${TRIAL_SLOT_SUFFIX}`;

  const catalogue = useModelCatalogue(open);
  const freeModelSources = useFreeModelSources(open);
  const { favouriteModelIds, toggleFavourite } = useModelFavourites();

  const lockOverrides = useMemo(() => {
    const overrides = new Map<string, ModelPickerLock>();
    for (const model of AVAILABLE_MODELS) {
      const lock = modelLock(model, knownTier, promotedModelId, creditsPay);
      if (!lock.locked) continue;
      if (lock.kind === 'coming_soon') {
        overrides.set(model.id, { kind: 'unavailable', label: COMING_SOON_LOCK_LABEL });
      } else if (lock.kind === 'env') {
        overrides.set(model.id, { kind: 'environment', label: ENVIRONMENT_LOCK_LABEL });
      } else {
        const planLabel = resolvePlanLockLabel(model.id);
        if (planLabel) overrides.set(model.id, { kind: 'plan', label: planLabel });
      }
    }
    return overrides;
  }, [knownTier, promotedModelId, creditsPay]);

  const conversationOutgrewModel = useMemo(
    () =>
      conversationModelId
        ? evaluateModelCompatibility(conversationModelId, compatibilityRequest).fullOnPlan === true
        : false,
    [conversationModelId, compatibilityRequest],
  );

  const shortList = useMemo(
    () =>
      buildModelPickerShortList({
        models: AVAILABLE_MODELS.map((model) => ({
          id: model.id,
          displayName: model.name,
          providerKey: model.providerKey,
          guidance: modelLock(model, knownTier, promotedModelId, creditsPay).usesCredits
            ? `Uses your credits. ${model.description}`
            : model.description,
        })),
        planTier: knownTier,
        favouriteModelIds,
        // Auto says it stays on the chat's model only while the chat still fits it there.
        conversationModelId: conversationOutgrewModel ? null : conversationModelId,
        selectedModelId,
        admitsModel: (modelId) => {
          const candidate = AVAILABLE_MODELS.find((model) => model.id === modelId);
          return candidate
            ? !modelLock(candidate, knownTier, promotedModelId, creditsPay).locked
            : false;
        },
        lockOverrides,
        autoGuidance: AUTO_GUIDANCE,
        autoContinuityGuidance,
      }),
    [
      creditsPay,
      conversationModelId,
      conversationOutgrewModel,
      favouriteModelIds,
      lockOverrides,
      knownTier,
      promotedModelId,
      selectedModelId,
    ],
  );

  // A query or a filter narrows the picker to one flat list of matches.
  const searchMatches = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query && pickerFilters.length === 0) return null;
    return AVAILABLE_MODELS.filter(
      (model) =>
        (!query ||
          model.name.toLowerCase().includes(query) ||
          model.provider.toLowerCase().includes(query) ||
          model.description.toLowerCase().includes(query)) &&
        modelMatchesPickerFilters(model.id, pickerFilters),
    );
  }, [searchQuery, pickerFilters]);

  // One row per provider, as on AGI Mobile: its selected, favourite or recommended model leads and the
  // rest open under a chevron.
  const modelLines = useMemo(() => {
    const lines = new Map<string, AIModel[]>();
    // Auto and the free and promoted models have rows of their own above the lines.
    const shownAbove = new Set([
      FREE_TRIAL_MODEL,
      ...(freePlan && promotedModelId ? [promotedModelId] : []),
    ]);
    for (const model of AVAILABLE_MODELS) {
      if (isAutoModeModelId(model.id) || shownAbove.has(model.id)) continue;
      const line = lines.get(model.providerKey);
      if (line) line.push(model);
      else lines.set(model.providerKey, [model]);
    }
    const recommended = new Set(shortList.recommended.map((row) => row.id));
    const favourite = new Set(favouriteModelIds);
    return [...lines.entries()].map(([key, models]) => {
      const usable = models.filter(
        (model) => !modelLock(model, knownTier, promotedModelId, creditsPay).locked,
      );
      const lead =
        models.find((model) => model.id === selectedModelId) ??
        usable.find((model) => favourite.has(model.id)) ??
        usable.find((model) => recommended.has(model.id)) ??
        usable[0] ??
        models[0]!;
      return { key, label: lead.provider, lead, others: models.filter((model) => model !== lead) };
    });
  }, [
    creditsPay,
    favouriteModelIds,
    freePlan,
    knownTier,
    promotedModelId,
    selectedModelId,
    shortList.recommended,
  ]);

  // The free default is the Free plan's own model. On any other plan it is one
  // of the plan's models like the rest, and listing it under "Free models"
  // would present something the plan already includes as a free extra.
  const freeDefaultModel = freePlan ? findSelectableModel(FREE_TRIAL_MODEL) : null;
  // An organization or contract plan, and the top self-serve plan, have no
  // plan the account can move to by itself, so they are shown no plan offer.
  const planOfferAvailable = planResolved && getNextUpgradeTier(knownTier) !== null;
  const promotedModel = freePlan && promotedModelId ? findSelectableModel(promotedModelId) : null;

  const triggerReceipt = localSelection
    ? `${localSelection.serverLabel} on this device · nothing leaves this Mac`
    : selectedModelId === shortList.auto?.id
      ? (shortList.auto.continuity ?? shortList.auto.guidance)
      : `${selectedModel.provider} · ${selectedModel.description}`;

  const selectedDeprecation = localSelection ? null : deprecationWarningFor(selectedModel);

  const renderModelRow = (
    model: AIModel,
    { compact = false, nested = false }: { compact?: boolean; nested?: boolean } = {},
  ) => {
    const row = shortList.rowsById.get(model.id);
    const lock = modelLock(model, knownTier, promotedModelId, creditsPay);
    return (
      <ModelRow
        key={model.id}
        model={model}
        row={row}
        compact={compact}
        nested={nested}
        {...(promotion && model.id === promotion.modelId
          ? { promotionLabel: FREE_MODEL_PROMOTION_PICKER_LABEL }
          : {})}
        isSelected={model.id === selectedModelId}
        isLocked={lock.locked}
        lockKind={lock.kind}
        lockReason={lock.reason}
        degraded={providerAvailability[model.providerKey]}
        onUpgradeRequest={lock.kind === 'tier' ? onUpgradeRequest : undefined}
        onSelect={lock.locked || modelChangePending ? undefined : () => handleSelectModel(model)}
      />
    );
  };

  const selectedProviderKey = (lockModelSelector ? lockedDisplayModel : selectedModel).providerKey;
  const reasoning = reasoningFor(selectedModel);
  const supportsAdaptive = modelSupportsThinking(selectedModel);
  const thinkingStartsOn = reasoning.chatThinkingDefault === 'on';
  const thinkingPolicy = resolveReasoningSettings({
    reasoning,
    requestedThinking: requestedThinkingFor(reasoning, pickedThinking, thinkingEffort),
    requestedEffort: thinkingEffort,
  });
  const isAlwaysOn = thinkingPolicy.alwaysOn;
  // The global default starts as Off, so a fresh picker on an always-on model
  // would claim an Off nobody asked for. Only an Off chosen in this chat, on a
  // model that could take it, is one the model refuses.
  const offRefusedInThisChat =
    thinkingPolicy.offUnsupported && conversationThinking?.enabled === false;
  const modelEffortLadder = effortLadderFor(reasoning, knownTier);
  const effortChips = modelEffortLadder.levels;
  const gatedEffortChips = modelEffortLadder.gated;
  const ladderDefaultEffort = modelEffortLadder.defaultEffort;
  // A model can support provider-managed thinking without accepting a user
  // effort value. Only an explicit catalog effort ladder earns UI; never turn
  // a token-budget capability into a dead or misleading effort switch.
  const reasoningFixedByPromotion =
    promotedModelId !== null && selectedModel.id === promotedModelId;
  const hasEffortControl = supportsAdaptive && effortChips.length > 0 && !reasoningFixedByPromotion;
  const showThinkingSwitch = showsThinkingSwitch(reasoning) && !reasoningFixedByPromotion;
  // A model with a switch and no levels still gets the control when the switch works for it.
  const hasThinkingControl =
    hasEffortControl || (supportsAdaptive && showThinkingSwitch && thinkingStartsOn);
  const fastTier = getModelMetadataById(selectedModel.id)?.fastTier;
  const fastModeDefinition = featureDefinition('fast_mode');
  const fastModeMaturityLabel = fastModeDefinition
    ? featureMaturityLabel(fastModeDefinition.maturity)
    : null;
  const fastAvailability = useFastModeAvailability(
    Boolean(fastTier),
    knownTier === null ? null : !freePlan,
    fastModeDisabledByWorkspace,
  );
  const fastOn = Boolean(fastTier) && fastEnabled && fastAvailability.allowed;
  // Store efforts this model actually supports (for clamping the persisted pref).
  const supportedStoreEfforts = new Set<Effort>(effortChips);
  const effectiveEffort =
    thinkingPolicy.effort && supportedStoreEfforts.has(thinkingPolicy.effort)
      ? thinkingPolicy.effort
      : ladderDefaultEffort;

  const globalThinkingOn = requestedThinkingFor(
    reasoning,
    globalThinkingEnabled,
    globalThinkingEffort,
  );
  const globalDefaultEffort = isAlwaysOn
    ? resolveReasoningSettings({
        reasoning,
        requestedThinking: requestedThinkingFor(
          reasoning,
          globalThinkingEnabled,
          globalThinkingEffort,
        ),
        requestedEffort: globalThinkingEffort,
      }).effort
    : undefined;
  const globalDefaultLabel = globalDefaultEffort
    ? EFFORT_LABEL[globalDefaultEffort]
    : !globalThinkingOn
      ? EFFORT_OFF_LABEL
      : (globalThinkingEffort ?? ladderDefaultEffort) && hasEffortControl
        ? EFFORT_LABEL[(globalThinkingEffort ?? ladderDefaultEffort)!]
        : thinkingStartsOn
          ? THINKING_ON_LABEL
          : EFFORT_OFF_LABEL;

  useEffect(() => {
    if (!billingPolicyReady || !promotionReady) return;
    // modelLock covers tier, env AND availability gates, closing the selection-
    // reset leak where a now-invalid model could remain selected after the tier
    // changed. (coming_soon models can never be selected in the first place, but
    // this also recovers if a live model is retired.)
    if (modelLock(selectedModel, tier, promotedModelId, creditsPay).locked) {
      selectWithoutPicking(() => setSelectedModelId(getBestAutoModeForTier(tier)));
    }
  }, [
    billingPolicyReady,
    creditsPay,
    promotedModelId,
    promotionReady,
    selectedModel,
    setSelectedModelId,
    tier,
  ]);

  const handleThinkingEnabledChange = (checked: boolean) => {
    if (!checked) {
      setThinkingEnabled(false);
      return;
    }
    // Enabling: snap effort into the model's supported set if needed.
    if (ladderDefaultEffort && thinkingEffort && !supportedStoreEfforts.has(thinkingEffort)) {
      setThinkingEffort(ladderDefaultEffort);
      return; // setEffort also enables
    }
    setThinkingEnabled(true);
  };

  // Select an exact provider effort mark, including `none` and `minimal`.
  const handleEffortChip = (chip: Effort) => {
    setThinkingEffort(chip);
  };

  // Whether an effort mark is the active selection.
  const isEffortChipActive = (chip: Effort): boolean => {
    return effectiveEffort === chip;
  };

  // Whether the effort slider is visible. When there's a separate on/off
  // switch, it only shows while thinking is enabled. When the slider itself
  // carries the off state (a `none` mark) or the model is always-on, it is
  // always shown.
  const effortChipsVisible = hasEffortControl;
  const selectedEffortIndex = effortChips.findIndex(isEffortChipActive);
  const defaultEffortIndex = ladderDefaultEffort ? effortChips.indexOf(ladderDefaultEffort) : -1;
  const effortSliderIndex =
    selectedEffortIndex >= 0 ? selectedEffortIndex : Math.max(defaultEffortIndex, 0);
  const selectedEffortChip = effortChips[effortSliderIndex];
  const selectedEffortLabel = selectedEffortChip ? EFFORT_LABEL[selectedEffortChip] : '';
  const selectedEffortStop = describeEffortStop(modelEffortLadder, selectedEffortChip);
  const selectedEffortDescription = selectedEffortChip
    ? tChat(effortDescriptionKey(selectedEffortChip), EFFORT_DESCRIPTION[selectedEffortChip])
    : '';
  const effortSliderVisible =
    effortChipsVisible &&
    effortChips.length > 1 &&
    (!showThinkingSwitch || thinkingPolicy.thinkingEnabled === true);
  const effortLadder = [...effortChips, ...gatedEffortChips];
  const firstGatedIndex = gatedEffortChips.length > 0 ? effortChips.length : -1;
  const thinkingOnWithoutLevels = !hasEffortControl && thinkingPolicy.thinkingEnabled === true;
  const effortCaption = offRefusedInThisChat
    ? "Off is not supported by this model. Using the model's default."
    : isAlwaysOn
      ? 'Always on for this model'
      : effortSliderVisible || thinkingOnWithoutLevels
        ? null
        : 'Extended thinking is off for this model.';
  const effortTriggerLabel = effortSliderVisible
    ? selectedEffortLabel
    : thinkingOnWithoutLevels
      ? THINKING_ON_LABEL
      : EFFORT_OFF_LABEL;
  const showChatOverride = !!conversationThinking && globalDefaultLabel !== effortTriggerLabel;
  const effortMarks = effortLadder
    .map((_, index) => index)
    .filter((index) => index !== firstGatedIndex);

  return (
    <div
      className={[inline ? 'flex min-w-0 items-center' : 'mt-2 space-y-2', className ?? '']
        .filter(Boolean)
        .join(' ')}
    >
      {localForkDialog}
      <div
        className={
          inline ? 'flex min-w-0 items-center gap-2' : 'flex items-center justify-end gap-2 px-1'
        }
      >
        {/* min-w-0 so the model selector button below can shrink (its name span
            truncates) instead of forcing the control row to wrap. No persistent
            keyboard hint (founder directive, matches claude.ai). Send behavior in
            ChatComposerNew: plain Enter sends, Shift+Enter newline (ChatGPT/Claude
            convention), Cmd/Ctrl+Enter also sends. */}
        <div className="relative flex min-w-0 items-center gap-2">
          {/* Model selector */}
          {showModelSelector && lockModelSelector && (
            <button
              type="button"
              onClick={onUpgradeRequest}
              className={MODEL_LOCKED_TRIGGER_CLASS}
              aria-label={lockedSlotLabel}
              title={lockedSlotLabel}
            >
              <ProviderLogo providerKey={selectedProviderKey} size={PICKER_TRIGGER_ICON_SIZE} />
              <span className="max-w-[150px] truncate">{lockedSlotText}</span>
            </button>
          )}

          {showModelSelector && !lockModelSelector && triggerReceipt && (
            <span id={triggerReceiptId} className="sr-only">
              {triggerReceipt}
            </span>
          )}

          {showModelSelector &&
            !lockModelSelector &&
            (() => {
              const triggerLabel =
                localSelection?.name ??
                (paidPlan ? routingProfileLabel : undefined) ??
                selectedModel.name;
              const triggerBadge = localSelection
                ? LOCAL_BADGE_LABEL
                : freeQuotaSelection(selectedModelId)
                  ? FREE_QUOTA_BADGE_LABEL
                  : null;
              const triggerName = `${triggerLabel}${triggerBadge ? ` ${triggerBadge}` : ''}, change model`;
              const trigger = (extra: ButtonHTMLAttributes<HTMLButtonElement> = {}) => (
                <button
                  {...extra}
                  onBlur={(event) => {
                    extra.onBlur?.(event);
                    releaseNameTip();
                  }}
                  onPointerEnter={(event) => {
                    extra.onPointerEnter?.(event);
                    releaseNameTip();
                  }}
                  ref={modelTriggerRef}
                  id={MODEL_SELECTOR_TRIGGER_ID}
                  disabled={modelChangePending}
                  className={MODEL_TRIGGER_CLASS}
                  aria-label={modelChangePending ? 'Saving model selection' : triggerName}
                  aria-describedby={triggerReceipt ? triggerReceiptId : undefined}
                >
                  {localSelection ? (
                    <Monitor
                      className="h-4 w-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  ) : (
                    <ProviderLogo
                      providerKey={selectedProviderKey}
                      size={PICKER_TRIGGER_ICON_SIZE}
                    />
                  )}
                  <span className="min-w-[3.5rem] max-w-[8.5rem] shrink truncate font-medium sm:max-w-[11rem] @max-[26rem]:max-w-[6.5rem]">
                    {modelChangePending ? 'Saving…' : triggerLabel}
                  </span>
                  {triggerBadge && (
                    <span
                      className={
                        localSelection
                          ? `${PICKER_BADGE_CLASS} bg-muted/60 text-muted-foreground`
                          : PICKER_BADGE_CLASS
                      }
                    >
                      {triggerBadge}
                    </span>
                  )}
                  <ChevronDown className="h-4 w-4 shrink-0 @max-[26rem]:hidden" />
                </button>
              );
              const withNameTip = (triggerNode: ReactNode) => (
                <TooltipProvider>
                  <Tooltip open={nameTipOpen && !open} onOpenChange={handleNameTipOpenChange}>
                    <TooltipTrigger asChild>{triggerNode}</TooltipTrigger>
                    <TooltipContent side="top" className="max-w-xs">
                      <span className="block font-medium">
                        {localSelection?.name ?? selectedModel.name}
                      </span>
                      {triggerReceipt && (
                        <span className="block text-xs text-muted-foreground">
                          {triggerReceipt}
                        </span>
                      )}
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              );
              const body = (
                <TooltipProvider>
                  {pendingSwitch && (
                    <div className="shrink-0 space-y-2 border-b border-[var(--chat-border)] p-3">
                      <p className="text-xs font-medium text-foreground">
                        {`Switch to ${pendingSwitch.model.name}?`}
                      </p>
                      {pendingSwitch.findings.map((finding) => (
                        <p
                          key={finding.code}
                          className="text-xs"
                          data-compatibility-code={finding.code}
                          style={{ color: 'var(--chat-warning-fg)' }}
                        >
                          {finding.message}
                        </p>
                      ))}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          className="h-8 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground"
                          onClick={() => {
                            const target = pendingSwitch.model;
                            const choice = pendingSwitch.choice;
                            setPendingSwitch(null);
                            void commitModel(target.id, choice);
                          }}
                        >
                          Switch anyway
                        </button>
                        <button
                          type="button"
                          className="h-8 rounded-md px-3 text-xs font-medium text-muted-foreground hover:bg-muted/60"
                          onClick={() => setPendingSwitch(null)}
                        >
                          {`Keep ${selectedModel.name}`}
                        </button>
                      </div>
                    </div>
                  )}
                  {!catalogueOpen && (
                    <>
                      <ModelPickerHeader title={PICKER_TITLE} onClose={closeModelPopover} />
                      <ModelPickerSearch
                        value={searchQuery}
                        onChange={setSearchQuery}
                        inputRef={pickerSearchRef}
                      />
                      <ModelPickerFilters
                        active={pickerFilters}
                        open={filtersOpen}
                        onOpenChange={setFiltersOpen}
                        onToggle={(filter) =>
                          setPickerFilters((current) =>
                            current.includes(filter)
                              ? current.filter((value) => value !== filter)
                              : [...current, filter],
                          )
                        }
                        quick={
                          paidPlan && shortList.auto?.id === selectedModelId
                            ? {
                                on: shownRoutingProfile === 'speed',
                                onToggle: () => {
                                  const autoModel = AVAILABLE_MODELS.find(
                                    (model) => model.id === shortList.auto?.id,
                                  );
                                  if (!autoModel || modelChangePending) return;
                                  handleSelectModel(
                                    autoModel,
                                    shownRoutingProfile === 'speed' ? 'auto' : 'speed',
                                    true,
                                  );
                                },
                              }
                            : undefined
                        }
                      />
                    </>
                  )}
                  {catalogueOpen ? (
                    <ModelCatalogue
                      entries={catalogue.entries}
                      developers={catalogue.developers}
                      status={catalogue.status}
                      onRetry={catalogue.retry}
                      favouriteModelIds={favouriteModelIds}
                      recentModelIds={recentModelIds}
                      selectedModelId={selectedModelId}
                      query={searchQuery}
                      onQueryChange={setSearchQuery}
                      onSelect={(modelId) => {
                        const target = findSelectableModel(modelId);
                        if (target) handleSelectModel(target);
                      }}
                      isSelectable={isSelectableModelId}
                      onToggleFavourite={toggleFavourite}
                      onUpgradeRequest={onUpgradeRequest}
                      isEnvironmentLocked={(requiresEnvironment) => {
                        const result = evaluateModelEnvironment(
                          requiresEnvironment as ModelEnvironment,
                          environmentAvailability(requiresEnvironment as ModelEnvironment),
                        );
                        return result.selectable
                          ? { locked: false }
                          : { locked: true, ...(result.reason ? { reason: result.reason } : {}) };
                      }}
                      onBack={closeCatalogue}
                    />
                  ) : (
                    <div ref={pickerListRef} className="min-h-0 flex-1 overflow-y-auto p-1">
                      {searchMatches ? (
                        <>
                          <p className="sr-only" role="status">
                            {searchQuery.trim()
                              ? `${PICKER_QUERY_LABEL} ${searchQuery}`
                              : `${searchMatches.length} models`}
                          </p>
                          {searchMatches.length > 0 ? (
                            searchMatches.map((model) => renderModelRow(model, { compact: true }))
                          ) : (
                            <p className="px-3 py-4 text-center text-xs text-muted-foreground">
                              No models match
                            </p>
                          )}
                        </>
                      ) : (
                        <>
                          {planResolved && shortList.auto && (
                            <AutoRow
                              auto={shortList.auto}
                              isSelected={shortList.auto.id === selectedModelId}
                              onSelect={
                                modelChangePending
                                  ? undefined
                                  : () => {
                                      const autoModel = AVAILABLE_MODELS.find(
                                        (model) => model.id === shortList.auto?.id,
                                      );
                                      if (!autoModel) return;
                                      handleSelectModel(
                                        autoModel,
                                        shownRoutingProfile === 'speed' ? 'speed' : 'auto',
                                      );
                                    }
                              }
                            />
                          )}
                          {!planResolved && (
                            <UnresolvedPlanRow
                              failed={planRequestFailed}
                              reading={planReading}
                              onRetry={reloadPlan}
                            />
                          )}
                          {promotedModel && renderModelRow(promotedModel, { compact: true })}
                          {
                            <FreeQuotaModelSection
                              sources={freeModelSources}
                              defaultExpanded={!paidPlan}
                              selectedId={selectedModelId}
                              fallback={
                                freeDefaultModel
                                  ? {
                                      name: freeDefaultModel.name,
                                      row: renderModelRow(freeDefaultModel, { compact: true }),
                                    }
                                  : null
                              }
                              onSelect={(id) => {
                                const model = findSelectableModel(id);
                                if (model && !modelChangePending) handleSelectModel(model);
                              }}
                            />
                          }
                          {/* The Free plan keeps its short list of Auto and the free models;
                              every model, locked ones included, is one tap away in All models. */}
                          {paidPlan &&
                            modelLines.map((line) => {
                              const expanded = openModelLines.has(line.key);
                              return (
                                <div key={line.key} role="group" aria-label={line.label}>
                                  <div className="flex items-stretch">
                                    <div className="min-w-0 flex-1">
                                      {renderModelRow(line.lead, { compact: true })}
                                    </div>
                                    {line.others.length > 0 && (
                                      <ModelLineDisclosure
                                        expanded={expanded}
                                        label={`More from ${line.label}`}
                                        onToggle={() =>
                                          setOpenModelLines((current) => {
                                            const next = new Set(current);
                                            if (!next.delete(line.key)) next.add(line.key);
                                            return next;
                                          })
                                        }
                                      />
                                    )}
                                  </div>
                                  {expanded &&
                                    line.others.map((model) =>
                                      renderModelRow(model, { compact: true, nested: true }),
                                    )}
                                </div>
                              );
                            })}
                          {!freePlan && (
                            <LocalModelSection
                              state={localModels}
                              selectedId={localSelection?.id ?? null}
                              onSelect={handleSelectLocalModel}
                            />
                          )}
                        </>
                      )}
                    </div>
                  )}
                  {/* Pinned below the scrolling list: the way into the full catalogue
                      must stay on screen however long the short list is. */}
                  {!catalogueOpen && !searchMatches && (
                    <div className="shrink-0 border-t border-[var(--chat-border)] p-1">
                      <button
                        type="button"
                        {...{ [PICKER_ROW_ATTR]: '' }}
                        className={`${PICKER_ROW_CLASS} hover:bg-muted/60 focus-visible:bg-muted/60`}
                        onClick={() => setCatalogueOpen(true)}
                        aria-expanded={false}
                      >
                        <span className="min-w-0 flex-1">
                          <span className={`${PICKER_ROW_NAME_CLASS} text-foreground`}>
                            All models
                          </span>
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {catalogue.status === 'ready' ? catalogue.count : shortList.totalCount}
                        </span>
                        <ChevronRight
                          className="h-4 w-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  )}
                  {!catalogueOpen && selectedDeprecation && (
                    <p
                      className="shrink-0 border-t border-[var(--chat-border)] px-3 py-1.5 text-sm text-muted-foreground"
                      data-model-leaving=""
                    >
                      {`${selectedModel.name} leaves on ${selectedDeprecation.fullLabel}`}
                    </p>
                  )}
                  {!catalogueOpen && !pendingSwitch && (
                    <ModelCompatibilityNotice
                      findings={selectedCompatibility.findings}
                      substitutionNotice={substitutionNotice}
                    />
                  )}
                  {!catalogueOpen && priorTurnsHoldCache(assistantTurnCount, selectedModelId) && (
                    <p className="shrink-0 border-t border-[var(--chat-border)] px-3 py-1.5 text-xs text-muted-foreground">
                      {CACHE_RESET_HINT_TEXT}
                    </p>
                  )}
                  {!catalogueOpen && !freePlan && localModels.available && (
                    <div className="shrink-0 border-t border-[var(--chat-border)] p-1">
                      <button
                        type="button"
                        {...{ [PICKER_ROW_ATTR]: '' }}
                        onClick={() => {
                          closeModelPopover();
                          openSettings(LOCAL_MODELS_SETTINGS_SECTION);
                        }}
                        className={`${PICKER_ROW_CLASS} h-9 w-full text-sm text-muted-foreground hover:bg-muted/60 hover:text-foreground focus-visible:bg-muted/60`}
                      >
                        <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{tModels('selector.manageLocalModels', 'Manage local models')}</span>
                      </button>
                    </div>
                  )}
                  {!catalogueOpen && planOfferAvailable && !shortList.plan.admitsEveryModel && (
                    <div className="shrink-0 border-t border-[var(--chat-border)] p-1">
                      <button
                        type="button"
                        {...{ [PICKER_ROW_ATTR]: '' }}
                        onClick={() => {
                          setOpen(false);
                          openUpgrade((href) => window.location.assign(href));
                        }}
                        className={`${PICKER_ROW_CLASS} h-9 w-full text-xs font-medium text-primary hover:bg-muted/60 focus-visible:bg-muted/60`}
                      >
                        {PLAN_PAGE_LINK_TEXT}
                      </button>
                    </div>
                  )}
                </TooltipProvider>
              );
              if (pickerLayout === 'mobile') {
                return (
                  <Drawer
                    open={open}
                    onOpenChange={(o) => {
                      if (o) setOpen(true);
                      else closeModelPopover();
                    }}
                  >
                    {withNameTip(
                      trigger({
                        onClick: () => setOpen(true),
                        'aria-expanded': open,
                        'aria-haspopup': 'dialog',
                      }),
                    )}
                    <DrawerContent
                      ref={pickerPanelRef}
                      aria-label={PICKER_TITLE}
                      aria-describedby={undefined}
                      data-catalogue-open={catalogueOpen ? 'true' : 'false'}
                      className={PICKER_SHEET_CLASS}
                      onKeyDownCapture={(event) => {
                        if (event.key === 'Escape' && catalogueOpen) {
                          event.preventDefault();
                          event.stopPropagation();
                          closeCatalogue();
                          return;
                        }
                        (catalogueOpen ? handleCatalogueKeys : handlePickerTypeAhead)(event);
                      }}
                    >
                      <DrawerTitle className="sr-only">{PICKER_TITLE}</DrawerTitle>
                      <div className={PICKER_SHEET_BODY_CLASS}>{body}</div>
                    </DrawerContent>
                  </Drawer>
                );
              }
              return (
                <Popover
                  open={open}
                  onOpenChange={(o) => {
                    if (o) setOpen(true);
                    else closeModelPopover();
                  }}
                >
                  {withNameTip(<PopoverTrigger asChild>{trigger()}</PopoverTrigger>)}
                  <PopoverContent
                    ref={pickerPanelRef}
                    side={pickerPlacement.side}
                    align={pickerPlacement.maxWidthPx === null ? 'end' : 'center'}
                    sideOffset={PICKER_ANCHOR_OFFSET_PX}
                    alignOffset={
                      catalogueOpen && catalogueAnchor && pickerPlacement.maxWidthPx === null
                        ? catalogueAnchor.alignOffsetPx
                        : 0
                    }
                    collisionPadding={PICKER_VIEWPORT_INSET_PX}
                    data-picker-side={pickerPlacement.side}
                    style={
                      {
                        '--picker-shift': `${pickerPlacement.shiftPx}px`,
                        '--picker-max-height':
                          pickerPlacement.maxHeightPx === null
                            ? PICKER_UNMEASURED_MAX_HEIGHT
                            : `${pickerPlacement.maxHeightPx}px`,
                        '--picker-catalogue-width': `${catalogueAnchor?.widthPx ?? 0}px`,
                        ...(pickerPlacement.maxWidthPx === null
                          ? {}
                          : { maxWidth: pickerPlacement.maxWidthPx }),
                      } as CSSProperties
                    }
                    data-catalogue-open={catalogueOpen ? 'true' : 'false'}
                    className={`flex overflow-y-hidden max-h-[var(--picker-max-height)] translate-y-[var(--picker-shift)] ${catalogueOpen ? PICKER_CATALOGUE_WIDTH_CLASS : MODEL_MENU_WIDTH_CLASS} flex-col rounded-lg border-[var(--chat-border)] p-0`}
                    aria-label={PICKER_TITLE}
                    onOpenAutoFocus={handlePickerOpenAutoFocus}
                    onKeyDownCapture={catalogueOpen ? handleCatalogueKeys : handlePickerTypeAhead}
                    onEscapeKeyDown={(event) => {
                      if (!catalogueOpen) return;
                      event.preventDefault();
                      closeCatalogue();
                    }}
                    onCloseAutoFocus={(event) => {
                      event.preventDefault();
                      nameTipHeldRef.current = true;
                      setNameTipOpen(false);
                      if (closedBySelectionRef.current) {
                        closedBySelectionRef.current = false;
                        focusFollowUpComposer();
                        return;
                      }
                      modelTriggerRef.current?.focus();
                    }}
                  >
                    {body}
                  </PopoverContent>
                </Popover>
              );
            })()}

          {showModelSelector && !lockModelSelector && hasThinkingControl && (
            <Popover open={effortOpen} onOpenChange={setEffortOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className={EFFORT_TRIGGER_CLASS}
                  aria-label={`Reasoning effort: ${effortTriggerLabel}`}
                  aria-expanded={effortOpen}
                  title="Reasoning effort"
                >
                  <Brain
                    className="hidden h-4 w-4 shrink-0 @min-[44rem]:block @max-[32rem]:block"
                    aria-hidden="true"
                  />
                  <span className="whitespace-nowrap font-medium">{effortTriggerLabel}</span>
                  <ChevronDown className="h-4 w-4 shrink-0 @max-[32rem]:hidden" />
                </button>
              </PopoverTrigger>
              <PopoverContent
                side="top"
                align="end"
                sideOffset={PICKER_ANCHOR_OFFSET_PX}
                className="w-72 rounded-lg border-[var(--chat-border)] p-3"
                aria-label="Reasoning effort"
                onOpenAutoFocus={(event) => {
                  const slider =
                    effortPanelRef.current?.querySelector<HTMLElement>('[role="slider"]');
                  if (!slider) return;
                  event.preventDefault();
                  slider.focus();
                }}
              >
                {(showThinkingSwitch || !effortSliderVisible) && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-medium text-foreground">
                      {hasEffortControl ? 'Effort' : THINKING_ON_LABEL}
                    </span>
                    {showThinkingSwitch && (
                      <Switch
                        checked={thinkingPolicy.thinkingEnabled === true}
                        onCheckedChange={handleThinkingEnabledChange}
                        aria-label="Toggle extended thinking"
                        className="h-5 w-9"
                      />
                    )}
                  </div>
                )}
                {effortSliderVisible && (
                  <div
                    id={effortPanelId}
                    ref={effortPanelRef}
                    className={showThinkingSwitch ? 'mt-3' : 'mt-1'}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setEffortOpen(false);
                        setOpen(true);
                      }}
                      className="flex w-full items-center justify-center gap-1 rounded-md px-1 py-1 text-sm transition-colors hover:bg-muted/60"
                      aria-label={`${selectedModel.name} ${selectedEffortLabel}. Change model`}
                    >
                      <span className="min-w-0 truncate font-semibold text-foreground">
                        {selectedModel.name}{' '}
                        <span className="font-normal text-muted-foreground">
                          {selectedEffortLabel}
                        </span>
                      </span>
                      <ChevronRight
                        className="h-4 w-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </button>
                    <div className="relative mt-2">
                      <Slider
                        min={0}
                        max={effortLadder.length - 1}
                        step={1}
                        value={[effortSliderIndex]}
                        onValueChange={(value) => {
                          const chip = effortChips[value[0] ?? -1];
                          if (chip) handleEffortChip(chip);
                        }}
                        onValueCommit={(value) => {
                          if ((value[0] ?? 0) >= effortChips.length) onUpgradeRequest?.();
                        }}
                        marks={effortMarks}
                        markInset={EFFORT_THUMB_INSET}
                        thumbAriaLabel="Reasoning effort"
                        thumbAriaDescribedBy={effortDescriptionId}
                        valueLabel={selectedEffortStop}
                        trackClassName={EFFORT_TRACK_CLASS}
                        rangeClassName={EFFORT_RANGE_CLASS}
                        thumbClassName={EFFORT_THUMB_CLASS}
                      />
                      {firstGatedIndex >= 0 && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0"
                          style={{ left: EFFORT_THUMB_INSET, right: EFFORT_THUMB_INSET }}
                        >
                          <span
                            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 text-muted-foreground"
                            style={{ left: ladderOffset(firstGatedIndex, effortLadder.length) }}
                          >
                            <Lock className="h-4 w-4" />
                          </span>
                        </span>
                      )}
                    </div>
                    <p
                      id={effortDescriptionId}
                      data-testid="effort-description"
                      className="mt-2 truncate text-xs text-muted-foreground"
                    >
                      {selectedEffortDescription}
                    </p>
                  </div>
                )}
                {effortCaption && (
                  <p className="mt-2 text-xs text-muted-foreground">{effortCaption}</p>
                )}
                {showChatOverride && thinkingScopeKey && (
                  <div
                    className="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground"
                    data-reasoning-source
                  >
                    <span className="min-w-0 truncate">Default: {globalDefaultLabel}</span>
                    <button
                      type="button"
                      className="shrink-0 rounded-md px-2 py-1 font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={() => clearConversationPreference(thinkingScopeKey)}
                    >
                      Use default
                    </button>
                  </div>
                )}
                {fastTier && (
                  <div className="mt-3 border-t border-[var(--chat-border)] pt-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                        {FAST_MODE_LABEL}
                        {fastModeMaturityLabel && (
                          <span className="text-xs font-normal text-muted-foreground">
                            {fastModeMaturityLabel}
                          </span>
                        )}
                      </span>
                      <Switch
                        checked={fastOn}
                        disabled={!fastAvailability.allowed}
                        onCheckedChange={setFastEnabled}
                        aria-label={FAST_MODE_LABEL}
                        className="h-5 w-9"
                      />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {fastAvailability.reason ??
                        `Faster answers at ${fastTier.priceMultiplier}x the usage, billed to usage credits.`}
                    </p>
                  </div>
                )}
                {gatedEffortChips.length > 0 && (
                  <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                    <span className="min-w-0 truncate">
                      {gatedEffortChips.length > 1
                        ? 'Locked levels need'
                        : 'The locked level needs'}{' '}
                      a higher plan.
                    </span>
                    {onUpgradeRequest && (
                      <button
                        type="button"
                        onClick={onUpgradeRequest}
                        className="font-medium text-primary underline-offset-2 hover:underline"
                      >
                        Upgrade
                      </button>
                    )}
                  </p>
                )}
              </PopoverContent>
            </Popover>
          )}

          {showModelSelector && !lockModelSelector && fastTier && (
            <button
              type="button"
              className={`${FAST_PILL_CLASS} ${fastOn ? FAST_PILL_ON_CLASS : FAST_PILL_OFF_CLASS}`}
              aria-pressed={fastOn}
              aria-label={FAST_MODE_LABEL}
              disabled={!fastAvailability.allowed}
              title={
                fastAvailability.reason ??
                [FAST_MODE_LABEL, fastModeMaturityLabel].filter(Boolean).join(' · ')
              }
              onClick={() => setFastEnabled(!fastOn)}
            >
              <Zap
                className={cn(
                  'hidden h-4 w-4 shrink-0 @max-[32rem]:block',
                  fastOn && 'fill-current',
                )}
                aria-hidden="true"
              />
              <span className="@max-[32rem]:hidden">{FAST_MODE_LABEL}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
