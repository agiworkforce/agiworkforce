import 'server-only';

import {
  getModelMetadataById,
  getRegistryRoute,
  isModelLive,
  listCanonicalModels,
  type ModelMetadata,
  type RouteCommercialStatus,
} from '@agiworkforce/types';

const MANAGED_CLOUD_TRUST_MODE = 'managed_cloud';
const OPEN_ROUTER_PROVIDER = 'open_router';
const OPEN_ROUTER_DISPATCH_PROVIDER = 'openrouter';
const BLOCKED_ROUTE_COMMERCIAL_STATUS: RouteCommercialStatus = 'blocked';
const EXPERIMENTAL_ROUTE_COMMERCIAL_STATUS: RouteCommercialStatus = 'experimental_only';
const QUALIFIED_ROUTE_STATUS = 'qualified';

const DEFAULT_ROUTED_PROVIDERS = ['minimax', 'qwen', 'zhipu'] as const;
const DEFAULT_ROUTED_PROVIDER_SET: ReadonlySet<string> = new Set(DEFAULT_ROUTED_PROVIDERS);

function providerApiModelId(model: ModelMetadata): string {
  return model.apiModelId ?? model.id;
}

const NON_CHAT_MODEL_TYPES: ReadonlySet<string> = new Set([
  'image',
  'video',
  'audio',
  'embedding',
  'tts',
  'stt',
]);

function isCatalogChatModel(model: ModelMetadata): boolean {
  return isModelLive(model) && !NON_CHAT_MODEL_TYPES.has(model.modelType);
}

/** Open-weight models of these developers are served by OpenRouter; a closed one by its creator. */
function isPermanentOpenRouterRoute(model: ModelMetadata): boolean {
  return DEFAULT_ROUTED_PROVIDER_SET.has(model.provider) && model.openWeight !== false;
}

function isOpenRouterFailoverRoute(model: ModelMetadata): boolean {
  return (
    model.provider !== OPEN_ROUTER_PROVIDER &&
    !isPermanentOpenRouterRoute(model) &&
    isCatalogChatModel(model)
  );
}

export function dispatchProviderForRoute(routeId: string): string | undefined {
  const route = getRegistryRoute(routeId);
  if (!route) return undefined;
  return route.provider === OPEN_ROUTER_PROVIDER ? OPEN_ROUTER_DISPATCH_PROVIDER : route.provider;
}

/** The registry transport a dispatch provider id names (OpenRouter dispatches as `openrouter`). */
export function registryTransportForDispatchProvider(provider: string): string {
  return provider === OPEN_ROUTER_DISPATCH_PROVIDER ? OPEN_ROUTER_PROVIDER : provider;
}

export function dispatchProviderForSelectedRoute(route: {
  routeId: string;
  provider: string;
}): string {
  return dispatchProviderForRoute(route.routeId) ?? route.provider;
}

export type RouteSelectionRejectionReason =
  | 'unknown_route'
  | 'model_mismatch'
  | 'trust_mode_not_permitted'
  | 'commercial_status_not_admitted'
  | 'not_qualified';

export interface RouteSelectionRequest {
  modelId: string;
  trustMode: string;
  hasUserProviderKey: boolean;
}

export interface RouteSelectionOutcome {
  ok: boolean;
  reason: RouteSelectionRejectionReason | null;
}

function isRouteCommercialStatusAdmitted(
  commercialStatus: RouteCommercialStatus,
  trustMode: string,
  hasUserProviderKey: boolean,
): boolean {
  if (commercialStatus === BLOCKED_ROUTE_COMMERCIAL_STATUS) return false;
  if (commercialStatus !== EXPERIMENTAL_ROUTE_COMMERCIAL_STATUS) return true;
  if (trustMode === MANAGED_CLOUD_TRUST_MODE) return false;
  return hasUserProviderKey;
}

export function validateRouteSelection(
  routeId: string,
  request: RouteSelectionRequest,
): RouteSelectionOutcome {
  const route = getRegistryRoute(routeId);
  if (!route) return { ok: false, reason: 'unknown_route' };
  if (route.modelKey !== request.modelId) return { ok: false, reason: 'model_mismatch' };
  if (!route.trustModes.includes(request.trustMode)) {
    return { ok: false, reason: 'trust_mode_not_permitted' };
  }
  if (
    !isRouteCommercialStatusAdmitted(
      route.commercialStatus,
      request.trustMode,
      request.hasUserProviderKey,
    )
  ) {
    return { ok: false, reason: 'commercial_status_not_admitted' };
  }
  // Commercial terms and qualification are separate: a route the registry holds
  // on privacy, legal or operational grounds never carries managed traffic.
  if (
    request.trustMode === MANAGED_CLOUD_TRUST_MODE &&
    route.qualification.status !== QUALIFIED_ROUTE_STATUS
  ) {
    return { ok: false, reason: 'not_qualified' };
  }
  return { ok: true, reason: null };
}

export function openRouterSlugFor(apiModelId: string): string | undefined {
  const model = getModelMetadataById(apiModelId);
  if (!model || !isPermanentOpenRouterRoute(model)) return undefined;
  return model.openRouterSlug;
}

export function mappedModelIds(): readonly string[] {
  return listCanonicalModels()
    .filter((model) => isPermanentOpenRouterRoute(model) && model.openRouterSlug)
    .map(providerApiModelId);
}

export function openRouterFailoverSlugFor(apiModelId: string): string | undefined {
  const model = getModelMetadataById(apiModelId);
  if (!model || !isOpenRouterFailoverRoute(model)) return undefined;
  return model.openRouterSlug;
}
