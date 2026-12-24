/**
 * Routes the route-access tests are about, found in the compiled registry by
 * their shape rather than named, so a catalog change moves the subject instead
 * of breaking the test (and no model id is written by hand).
 */
import { modelRegistry } from '@agiworkforce/model-registry';

import { resolveAutoRoute } from '../auto';

export interface RouteView {
  modelKey: string;
  provider: string;
  availability: string;
  selectable: boolean;
  trustModes: string[];
  commercialStatus: string;
  developer: string | null;
  operator: string | null;
  gateway: string | null;
  downstream: { mode: 'pinned' | 'unconstrained'; operators: string[] } | null;
  processingLocations: string[] | null;
  qualification?: { status: string };
}

export const routes = modelRegistry.routes as unknown as Record<string, RouteView>;

export function isManagedLive(route: RouteView): boolean {
  return (
    route.trustModes.includes('managed_cloud') &&
    route.availability === 'live' &&
    route.selectable &&
    route.qualification?.status === 'qualified'
  );
}

function managedRoutesOf(modelKey: string): [string, RouteView][] {
  return Object.entries(routes).filter(
    ([, route]) => route.modelKey === modelKey && isManagedLive(route),
  );
}

function find(label: string, predicate: (id: string, route: RouteView) => boolean): string {
  const id = Object.keys(routes)
    .sort()
    .find((routeId) => predicate(routeId, routes[routeId]!));
  if (!id) throw new Error(`the registry has no ${label}`);
  return id;
}

const pinnedToOne = (route: RouteView) =>
  route.gateway !== null &&
  route.downstream?.mode === 'pinned' &&
  route.downstream.operators.length === 1 &&
  route.downstream.operators[0] !== route.developer;

/** Models Auto can choose, so a policy that allows only the subject still leaves Auto an answer. */
const autoModels = new Set(
  Object.values(
    (modelRegistry.policies.auto.slots as unknown as Record<string, { modelKey?: string }>) ?? {},
  ).map((slot) => slot.modelKey),
);

/**
 * A model whose managed explicit pick is served only through a gateway pinned
 * to one third-party operator, so blocking that operator leaves no route.
 */
export const SOLE_PINNED_ROUTE = find(
  'model served on managed only through one gateway pinned to a third-party operator',
  (id, route) => {
    if (!isManagedLive(route) || !pinnedToOne(route) || !autoModels.has(route.modelKey))
      return false;
    const decision = resolveAutoRoute({
      selection: route.modelKey,
      taskType: 'general',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
    });
    return (
      decision.status === 'selected' &&
      decision.routeId === id &&
      decision.fallbacks.every((fallback) => fallback.modelKey !== route.modelKey)
    );
  },
);
export const SOLE_PINNED = routes[SOLE_PINNED_ROUTE]!;
export const SOLE_PINNED_OPERATOR = SOLE_PINNED.downstream!.operators[0]!;

/** A gateway route pinned to a third-party operator other than SOLE_PINNED's. */
export const OTHER_PINNED_ROUTE = find(
  'second gateway route pinned to a different third-party operator',
  (_id, route) =>
    isManagedLive(route) &&
    pinnedToOne(route) &&
    route.downstream!.operators[0] !== SOLE_PINNED_OPERATOR,
);
export const OTHER_PINNED_OPERATOR = routes[OTHER_PINNED_ROUTE]!.downstream!.operators[0]!;

/** The direct managed route of a model that a gateway also carries on managed. */
export const DIRECT_ROUTE = find(
  'model with both a direct and a gateway managed route',
  (_id, route) =>
    isManagedLive(route) &&
    route.gateway === null &&
    managedRoutesOf(route.modelKey).some(([, other]) => other.gateway !== null),
);
export const DUAL_MODEL = routes[DIRECT_ROUTE]!.modelKey;
export const DUAL_GATEWAY_ROUTE = managedRoutesOf(DUAL_MODEL).find(
  ([, route]) => route.gateway !== null,
)![0];
export const DUAL_GATEWAY = routes[DUAL_GATEWAY_ROUTE]!.gateway!;

export const US_ROUTE = find(
  'managed route processing only in the us',
  (_id, route) =>
    isManagedLive(route) &&
    route.processingLocations?.length === 1 &&
    route.processingLocations[0] === 'us',
);
export const GLOBAL_ROUTE = find(
  'managed route processing anywhere',
  (_id, route) => isManagedLive(route) && Boolean(route.processingLocations?.includes('global')),
);

export const UNCONSTRAINED_ROUTE = find(
  'gateway route with unconstrained downstream',
  (_id, route) => route.downstream?.mode === 'unconstrained',
);

/** A live managed model of a developer other than SOLE_PINNED's, for model lists. */
export const OTHER_MODEL = routes[DIRECT_ROUTE]!.modelKey;
