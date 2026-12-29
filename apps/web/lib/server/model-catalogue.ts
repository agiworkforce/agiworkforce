import 'server-only';

import {
  PLAN_LABEL,
  canAccessModelForSubscriptionTier,
  normalizeBillingPlanTier,
  getDeveloperLabel,
  getMinimumRequiredTier,
  getModelAvailability,
  getModelRegistryFacts,
  listManagedRoutesForModel,
  providerLabels,
  type ModelAvailability,
  type ModelEnvironment,
  type ModelMetadata,
  isFreeBillingPlanTier,
} from '@agiworkforce/types';
import {
  MODEL_PICKER_FILTER_CAPABILITIES,
  getModelPriceBand,
  listPickerChatModels,
  type ModelPickerFilterCapability,
  type ModelPickerPriceBand,
} from '@agiworkforce/unified-chat/model-picker';
import { listAvailableManagedProviderIds } from '@/lib/services/provider-adapter-service';
import {
  getProviderAvailabilityMap,
  type ProviderAvailabilitySignal,
} from '@/lib/services/provider-availability-service';
import { freePoolDecisions, type FreePoolDecision } from '@/lib/server/free-pools';
import {
  eventAllowsModel,
  readEventPromotion,
  type EventPromotion,
} from '@/lib/server/event-access';
import {
  freeModelPromotionCoversPlan,
  readFreeModelPromotion,
  type FreeModelPromotion,
} from '@/lib/server/free-model-promotion';
import { freeModelPromotionHasCapacity } from '@/lib/server/free-model-promotion-ledger';
import { DEFAULT_DATA_REGION, allowedDeveloperJurisdictions } from '@agiworkforce/compliance';
import {
  explainRouteAdmission,
  resolveManagedAvailability,
  type AutoRoutingRequest,
  type ModeAvailability,
} from '@agiworkforce/routing';
import { managedCloudDataRegion } from '@/lib/server/data-region';
import {
  managedCloudRoutingRequest,
  type ManagedCloudAccount,
} from '@/lib/server/managed-cloud-routing/admission';

export const ANONYMOUS_PLAN_TIER = normalizeBillingPlanTier(null);

export function isConfiguredManagedModelRoute(modelId: string, routeId: string): boolean {
  const route = listManagedRoutesForModel(modelId).find((entry) => entry.routeId === routeId);
  return route !== undefined && listAvailableManagedProviderIds().has(route.provider);
}

export type ModelCatalogueRouteStatus = 'available' | 'degraded' | 'not_configured';
export type ModelCatalogueFreeInventory = 'promotional' | 'recurring';

export interface ModelCatalogueRoute {
  routeId: string;
  provider: string;
  label: string;
  isDefault: boolean;
  status: ModelCatalogueRouteStatus;
  freeInventory: ModelCatalogueFreeInventory | null;
}

interface RouteContext {
  configuredProviders: ReadonlySet<string>;
  availabilityByProvider: Readonly<Record<string, ProviderAvailabilitySignal>>;
  poolsByRouteId: ReadonlyMap<string, FreePoolDecision>;
  eventPromotion: EventPromotion;
  freeModelPromotion: Pick<FreeModelPromotion, 'modelId' | 'endsAtMs'> | null;
  /**
   * The managed request the chat request processor would build for this viewer,
   * without a selection. Null when the viewer's rules could not be read, which
   * admits nothing rather than guessing.
   */
  managedRequest: Omit<AutoRoutingRequest, 'selection'> | null;
}

function freeInventoryOf(
  decision: FreePoolDecision | undefined,
): ModelCatalogueFreeInventory | null {
  if (!decision?.eligible) return null;
  return decision.entry.expiresAtMs === null ? 'recurring' : 'promotional';
}

function routeStatus(provider: string, context: RouteContext): ModelCatalogueRouteStatus {
  if (!context.configuredProviders.has(provider)) return 'not_configured';
  return context.availabilityByProvider[provider] ? 'degraded' : 'available';
}

function toCatalogueRoutes(modelId: string, context: RouteContext): ModelCatalogueRoute[] {
  const routes: ModelCatalogueRoute[] = [];
  for (const route of listManagedRoutesForModel(modelId)) {
    const label = providerLabels[route.provider];
    const status = routeStatus(route.provider, context);
    if (!label || status === 'not_configured') continue;
    routes.push({
      routeId: route.routeId,
      provider: route.provider,
      label,
      isDefault: route.isDefault,
      status,
      freeInventory: freeInventoryOf(context.poolsByRouteId.get(route.routeId)),
    });
  }
  return routes;
}

async function offeredFreeModelPromotion(
  planTier: string,
  nowMs: number,
): Promise<RouteContext['freeModelPromotion']> {
  if (!freeModelPromotionCoversPlan(planTier)) return null;
  const promotion = readFreeModelPromotion(nowMs);
  return promotion && (await freeModelPromotionHasCapacity(promotion, nowMs)) ? promotion : null;
}

async function managedAvailabilityRequest(
  planTier: string,
  account: ManagedCloudAccount | null,
): Promise<RouteContext['managedRequest']> {
  const ready = await managedCloudRoutingRequest({
    kind: 'platform',
    account,
    planTier,
    need: { taskType: 'general', exactSelection: true },
  });
  if (ready.status !== 'ready') return null;
  const { selection: _selection, ...request } = ready.request;
  return request;
}

async function buildRouteContext(
  models: readonly ModelMetadata[],
  planTier: string,
  account: ManagedCloudAccount | null,
): Promise<RouteContext> {
  const nowMs = Date.now();
  const providers = new Set<string>();
  for (const model of models) {
    for (const route of listManagedRoutesForModel(model.id)) providers.add(route.provider);
  }
  return {
    configuredProviders: listAvailableManagedProviderIds(),
    availabilityByProvider: await getProviderAvailabilityMap([...providers], nowMs),
    poolsByRouteId: new Map(
      freePoolDecisions(nowMs).map((decision) => [decision.entry.routeId, decision]),
    ),
    eventPromotion: readEventPromotion(nowMs),
    freeModelPromotion: await offeredFreeModelPromotion(planTier, nowMs),
    managedRequest: await managedAvailabilityRequest(planTier, account),
  };
}

const UNSERVABLE: ModeAvailability = {
  available: false,
  reason: 'no_route',
  minimumPlan: null,
  keyProviders: [],
};

/** Reasons a listed model cannot be used that the viewer should be told, not sold. */
export type ModelCatalogueUnavailableReason = 'region' | 'workspace_policy';

export type ModelCatalogueCapabilities = Readonly<
  Partial<Record<ModelPickerFilterCapability, boolean>>
>;

/**
 * What admission reasoned over, kept on the server. Which reseller or gateway
 * carries a model is commercial information: it names our suppliers, our route
 * ids and which of them we hold free inventory on. It decides `admitted` and
 * `temporarilyUnavailable` here and then stops; the customer chooses a model,
 * never a supplier, so nothing downstream needs it.
 */
export interface CatalogueEntry extends ModelCatalogueEntry {
  routes: ModelCatalogueRoute[];
  /**
   * The default route's source and its label. `providerLabel` is the hosting
   * platform, not the model's author: Qwen's reads "Alibaba Model Studio" while
   * its developer is "Qwen". The picker groups by developer and never showed
   * either of these.
   */
  provider: string;
  providerLabel: string;
}

export type UpgradeablePlanTier = Exclude<
  NonNullable<ReturnType<typeof getMinimumRequiredTier>>,
  'free'
>;

export interface ModelCatalogueEntry {
  id: string;
  displayName: string;
  developer: string;
  developerLabel: string;
  family: string | null;
  /**
   * How many executable routes back this model. The count carries the only
   * thing the client acts on, that at least one exists, without naming any.
   */
  routeCount: number;
  isRouter: boolean;
  releasedOn: string | null;
  stage: string | null;
  openWeight: boolean;
  contextTokens: number | null;
  maxOutputTokens: number | null;
  // No per million price: with the usage meter it lets a plan's allowance be
  // worked back into tokens (founder, 2026-09-21). The band is relative.
  priceBand: ModelPickerPriceBand | null;
  freePool: boolean;
  capabilities: ModelCatalogueCapabilities;
  admitted: boolean;
  /**
   * Configured and entitled, but every route it has is currently degraded, so
   * asking it a question right now fails. Distinct from `admitted`: the model
   * stays known, priced and described, and recovers on its own when the route
   * health mark expires. The picker offers it as unavailable rather than
   * selectable.
   */
  temporarilyUnavailable: boolean;
  /** Selectable only because an event promotion is active, not by plan. */
  eventAccess: boolean;
  /** Selectable only because the free model promotion runs, until this instant. */
  promotionEndsAt: string | null;
  minimumPlanLabel: string | null;
  minimumPlan: UpgradeablePlanTier | null;
  availability: ModelAvailability;
  /**
   * Why a listed model cannot be used by this viewer when no plan would change
   * that: it runs only outside the viewer's data region, or the workspace turned
   * it off. Null when it is usable or an upgrade would make it usable.
   */
  unavailableReason: ModelCatalogueUnavailableReason | null;
  requiresEnvironment: ModelEnvironment | null;
  /**
   * The date this model stops being offered, while it is still selectable.
   * Retirement removes a model from the catalogue entirely, so this is the only
   * window in which anyone can be told to move off it before their next
   * conversation names a model that no longer exists.
   */
  deprecatedOn: string | null;
}

function projectCapabilities(
  capabilities: Readonly<Record<string, boolean | null | undefined>>,
): ModelCatalogueCapabilities {
  return Object.fromEntries(
    MODEL_PICKER_FILTER_CAPABILITIES.map((name) => [name, capabilities[name] === true]),
  ) as ModelCatalogueCapabilities;
}

function toCatalogueEntry(
  model: ModelMetadata,
  planTier: string,
  context: RouteContext,
): CatalogueEntry | null {
  const facts = getModelRegistryFacts(model.id);
  if (!facts) return null;
  // Executability, not presentation: these are the registry's approved managed
  // routes narrowed to providers this deployment actually holds a credential
  // for. A model with none of them cannot answer for anybody, so it is not part
  // of the customer catalogue at any tier. Two open-weight models reached
  // production selectable on Free with an empty route list, because their only
  // approved route is on a provider this deployment holds no credential for and
  // admission never consulted that. The registry keeps knowing about the model; the
  // customer surface simply stops offering something it cannot serve.
  const availability = getModelAvailability(model);
  // An announced model has no route by design (check:availability-invariant),
  // so it is listed as a non-selectable "Coming soon" row instead of being
  // dropped for having nothing to execute on.
  const announced = availability === 'coming_soon';
  const routes = announced ? [] : toCatalogueRoutes(model.id, context);
  if (!announced && routes.length === 0) return null;
  // Permanent entitlement OR an active event promotion, AND executable. The
  // promotion widens who may ask; it never manufactures supply, so the route
  // requirement above still decides whether anyone can be offered the model.
  // Health is separate from supply: a route that exists but is degraded still
  // proves the model is configured, so it is reported rather than removed. An
  // event never promotes a model nobody can currently reach.
  // Judged on the routes this viewer's request may use: a healthy one that routing
  // always refuses would keep a model on offer that answers nobody.
  const { managedRequest } = context;
  const usable = managedRequest
    ? routes.filter(
        ({ routeId }) =>
          explainRouteAdmission(routeId, { ...managedRequest, selection: model.id }).length === 0,
      )
    : [];
  const temporarilyUnavailable =
    !announced &&
    (usable.length > 0 ? usable : routes).every((route) => route.status === 'degraded');
  // The same resolver, on the same request, that the chat request processor
  // asks. A model it would refuse is never offered as selectable, and an upgrade
  // is offered only when the model's plan floor is a plan it would serve.
  const managed = announced
    ? UNSERVABLE
    : context.managedRequest
      ? resolveManagedAvailability({ modelKey: model.id, managedRequest: context.managedRequest })
      : UNSERVABLE;
  const servableOnSomePlan = managed.available || managed.reason === 'plan';
  const unavailableReason: ModelCatalogueUnavailableReason | null =
    managed.reason === 'region' || managed.reason === 'workspace_policy' ? managed.reason : null;
  if (!announced && !servableOnSomePlan && !unavailableReason) return null;
  const eventAllowed =
    servableOnSomePlan &&
    !temporarilyUnavailable &&
    eventAllowsModel(model.id, planTier, context.eventPromotion);
  const permanentlyAllowed =
    managed.available && canAccessModelForSubscriptionTier(model.id, planTier);
  const promotionAllowed =
    servableOnSomePlan &&
    !temporarilyUnavailable &&
    context.freeModelPromotion?.modelId === model.id;
  const admitted = (permanentlyAllowed || eventAllowed || promotionAllowed) && routes.length > 0;
  const minimumTier = managed.reason === 'plan' ? getMinimumRequiredTier(model.id) : null;
  return {
    id: model.id,
    displayName: model.name,
    provider: model.provider,
    providerLabel: providerLabels[model.provider] ?? model.provider,
    developer: facts.developer,
    developerLabel: getDeveloperLabel(facts.developer),
    family: facts.family,
    routes,
    routeCount: routes.length,
    isRouter: facts.isRouter,
    releasedOn: facts.releasedOn,
    stage: facts.stage,
    openWeight: model.openWeight === true,
    contextTokens: model.contextWindow ?? null,
    maxOutputTokens: model.maxOutputTokens ?? null,
    priceBand: getModelPriceBand(model.id),
    freePool: routes.some((route) => route.isDefault && route.freeInventory !== null),
    capabilities: projectCapabilities(facts.capabilities),
    admitted,
    temporarilyUnavailable,
    // Temporary access reads differently from a plan the user bought, so the
    // picker can say "Free during event" instead of implying it is included.
    eventAccess: eventAllowed && !permanentlyAllowed,
    promotionEndsAt:
      promotionAllowed && !permanentlyAllowed && context.freeModelPromotion
        ? new Date(context.freeModelPromotion.endsAtMs).toISOString()
        : null,
    minimumPlanLabel: admitted || !minimumTier ? null : PLAN_LABEL[minimumTier],
    minimumPlan:
      admitted || !minimumTier || isFreeBillingPlanTier(minimumTier) ? null : minimumTier,
    availability,
    unavailableReason: admitted ? null : unavailableReason,
    requiresEnvironment: model.requiresEnvironment ?? null,
    deprecatedOn: model.deprecation_date ?? null,
  };
}

/**
 * The admission decision with its evidence attached, for the server and for the
 * tests that hold it to the executability rule. The HTTP body is the projection
 * of this, so a test asserting here is asserting the real decision rather than
 * what survives redaction.
 */
export async function buildCatalogueEntries(
  planTier: string,
  developerJurisdictions: ReadonlySet<string> | null = allowedDeveloperJurisdictions(
    managedCloudDataRegion() ?? DEFAULT_DATA_REGION,
  ),
  account: ManagedCloudAccount | null = null,
): Promise<CatalogueEntry[]> {
  const pickerModels = listPickerChatModels(developerJurisdictions);
  const context = await buildRouteContext(pickerModels, planTier, account);
  return pickerModels
    .map((model) => toCatalogueEntry(model, planTier, context))
    .filter((entry): entry is CatalogueEntry => entry !== null);
}
