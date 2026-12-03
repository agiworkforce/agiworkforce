/**
 * `evaluateRouteAccess` is the one evaluator for an organisation's route
 * restrictions: developer, operator, gateway, processing location and storage
 * location are separate dimensions, judged on the route actually dispatched,
 * never collapsed into one "provider" or "region" rule.
 */
import { modelRegistry } from '@agiworkforce/model-registry';
import { describe, expect, it } from 'vitest';

import {
  DIRECT_ROUTE,
  DUAL_GATEWAY,
  DUAL_GATEWAY_ROUTE,
  DUAL_MODEL,
  GLOBAL_ROUTE,
  OTHER_MODEL,
  OTHER_PINNED_OPERATOR,
  OTHER_PINNED_ROUTE,
  SOLE_PINNED,
  SOLE_PINNED_OPERATOR,
  SOLE_PINNED_ROUTE,
  UNCONSTRAINED_ROUTE,
  US_ROUTE,
  isManagedLive,
  routes,
} from './route-access-subjects';

import {
  explainRouteAdmission,
  resolveAutoRoute,
  routeAccessRefusalFor,
  routeDimensionsOf,
  type AutoRoutingRequest,
} from '../auto';
import {
  canonicalProvider,
  evaluateRouteAccess,
  type ModelAccessPolicy,
  type RouteAccessPolicy,
} from '../model-policy';

/**
 * The model evaluator's precedence as it stood before route dimensions, kept
 * here as the oracle: a policy with no inference block must answer exactly as
 * it did, so no saved workspace policy changes meaning.
 */
function legacyDecision(
  policy: ModelAccessPolicy,
  question: { provider: string | null; transportProvider: string; modelId: string },
): { allowed: boolean; code: string } {
  const norm = (value: string | null | undefined) => (value ?? '').trim().toLowerCase();
  const inModels = (entries: readonly string[], value: string) =>
    Boolean(value) && entries.some((entry) => norm(entry) === value);
  const inProviders = (entries: readonly string[], value: string) =>
    Boolean(value) && entries.some((entry) => canonicalProvider(entry) === value);
  const model = norm(question.modelId);
  const vendor = canonicalProvider(question.provider);
  const transport = canonicalProvider(question.transportProvider);
  if (inModels(policy.blockedModels, model)) return { allowed: false, code: 'model_blocked' };
  if (transport !== vendor && inProviders(policy.blockedProviders, transport)) {
    return { allowed: false, code: 'provider_blocked' };
  }
  if (inModels(policy.allowedModels, model)) return { allowed: true, code: 'allowed' };
  if (inProviders(policy.blockedProviders, vendor))
    return { allowed: false, code: 'provider_blocked' };
  if (policy.allowedModels.length > 0) return { allowed: false, code: 'model_not_allowed' };
  if (policy.allowedProviders.length > 0 && !inProviders(policy.allowedProviders, vendor)) {
    return { allowed: false, code: 'provider_not_allowed' };
  }
  return { allowed: true, code: 'allowed' };
}

const models = modelRegistry.models as unknown as Record<
  string,
  { identity: { provider: string } }
>;

const EMPTY: ModelAccessPolicy = {
  allowedProviders: [],
  blockedProviders: [],
  allowedModels: [],
  blockedModels: [],
};

function policy(inference: RouteAccessPolicy['inference'], base: Partial<ModelAccessPolicy> = {}) {
  return { ...EMPTY, ...base, inference } satisfies RouteAccessPolicy;
}

function ask(routeId: string) {
  const route = routes[routeId];
  if (!route) throw new Error(`fixture route ${routeId} is not in the registry`);
  return {
    provider: models[route.modelKey]?.identity.provider ?? null,
    transportProvider: route.provider,
    modelId: route.modelKey,
    route: routeDimensionsOf(routeId),
  };
}

const MANAGED: Omit<AutoRoutingRequest, 'selection'> = {
  taskType: 'general',
  subscriptionTier: 'max',
  trustMode: 'managed_cloud',
};

describe('evaluateRouteAccess dimensions', () => {
  it('refuses a gateway route whose pinned downstream operator is blocked, even for an allowed model', () => {
    const decision = evaluateRouteAccess(
      policy(
        { blockedOperators: [SOLE_PINNED_OPERATOR] },
        { allowedModels: [SOLE_PINNED.modelKey] },
      ),
      ask(SOLE_PINNED_ROUTE),
    );
    expect(decision).toMatchObject({
      allowed: false,
      code: 'operator_blocked',
      dimension: 'operator',
    });
  });

  it('lets a model allow except its developer block but never an operator or gateway block', () => {
    const developer = routes[DIRECT_ROUTE]!.developer!;
    const allowed = evaluateRouteAccess(
      policy({ blockedDevelopers: [developer] }, { allowedModels: [DUAL_MODEL] }),
      ask(DIRECT_ROUTE),
    );
    expect(allowed.allowed).toBe(true);
    const gateway = evaluateRouteAccess(
      policy({ blockedGateways: [DUAL_GATEWAY] }, { allowedModels: [DUAL_MODEL] }),
      ask(DUAL_GATEWAY_ROUTE),
    );
    expect(gateway).toMatchObject({ allowed: false, code: 'gateway_blocked' });
  });

  it('treats an empty gateway allow-list as "direct routes only"', () => {
    const direct = policy({ allowedGateways: [] });
    expect(evaluateRouteAccess(direct, ask(DIRECT_ROUTE)).allowed).toBe(true);
    expect(evaluateRouteAccess(direct, ask(DUAL_GATEWAY_ROUTE))).toMatchObject({
      allowed: false,
      code: 'gateway_not_allowed',
    });
  });

  it('admits a processing allow-list only where every published location is on it', () => {
    const us = policy({ processingLocations: ['us'] });
    expect(evaluateRouteAccess(us, ask(US_ROUTE)).allowed).toBe(true);
    // "global" means anywhere, which a US-only list does not admit.
    expect(evaluateRouteAccess(us, ask(GLOBAL_ROUTE))).toMatchObject({
      allowed: false,
      code: 'processing_location_not_allowed',
    });
    // No published location is an evidence gap, refused rather than assumed.
    const unpublished = Object.keys(routes).find(
      (routeId) => routeDimensionsOf(routeId)?.processingLocations === null,
    )!;
    expect(evaluateRouteAccess(us, ask(unpublished))).toMatchObject({
      allowed: false,
      code: 'processing_location_not_allowed',
    });
  });

  it('refuses a storage allow-list on a route that publishes no storage location', () => {
    const unpublished = Object.keys(routes).find(
      (routeId) => routeDimensionsOf(routeId)?.storageLocations === null,
    )!;
    expect(
      evaluateRouteAccess(policy({ storageLocations: ['us'] }), ask(unpublished)),
    ).toMatchObject({
      allowed: false,
      code: 'storage_location_not_allowed',
    });
  });

  it('admits a route that publishes its storage inside the allow-list and refuses it outside', () => {
    const published = Object.keys(routes).find(
      (routeId) => routeDimensionsOf(routeId)?.storageLocations?.join() === 'us',
    )!;
    expect(evaluateRouteAccess(policy({ storageLocations: ['us'] }), ask(published))).toMatchObject(
      { allowed: true },
    );
    expect(evaluateRouteAccess(policy({ storageLocations: ['eu'] }), ask(published))).toMatchObject(
      { allowed: false, code: 'storage_location_not_allowed' },
    );
  });

  it('refuses an operator rule on a route whose operators are unknown', () => {
    expect(
      evaluateRouteAccess(
        policy({ blockedOperators: [SOLE_PINNED_OPERATOR] }),
        ask(UNCONSTRAINED_ROUTE),
      ),
    ).toMatchObject({ allowed: false, code: 'operator_unknown' });
  });

  it('requires every pinned downstream operator to be on an operator allow-list', () => {
    expect(
      evaluateRouteAccess(
        policy({ allowedOperators: [OTHER_PINNED_OPERATOR] }),
        ask(OTHER_PINNED_ROUTE),
      ).allowed,
    ).toBe(true);
    expect(
      evaluateRouteAccess(
        policy({ allowedOperators: [SOLE_PINNED_OPERATOR] }),
        ask(OTHER_PINNED_ROUTE),
      ),
    ).toMatchObject({ allowed: false, code: 'operator_not_allowed' });
  });

  it('judges the developer by the registry developer, not the transport', () => {
    const developer = SOLE_PINNED.developer!;
    const otherDeveloper = routes[DIRECT_ROUTE]!.developer!;
    expect(developer).not.toBe(otherDeveloper);
    expect(
      evaluateRouteAccess(policy({ blockedDevelopers: [developer] }), ask(SOLE_PINNED_ROUTE)),
    ).toMatchObject({ allowed: false, code: 'developer_blocked' });
    expect(
      evaluateRouteAccess(policy({ allowedDevelopers: [otherDeveloper] }), ask(SOLE_PINNED_ROUTE)),
    ).toMatchObject({ allowed: false, code: 'developer_not_allowed' });
  });

  it('answers exactly like the previous evaluator for a policy with no inference block, on every route', () => {
    const vendor = models[DUAL_MODEL]!.identity.provider;
    const legacyPolicies: ModelAccessPolicy[] = [
      EMPTY,
      { ...EMPTY, blockedProviders: [DUAL_GATEWAY] },
      { ...EMPTY, blockedProviders: [vendor], allowedModels: [DUAL_MODEL] },
      { ...EMPTY, allowedProviders: [vendor] },
      { ...EMPTY, allowedModels: [SOLE_PINNED.modelKey], blockedModels: [OTHER_MODEL] },
    ] as ModelAccessPolicy[];
    for (const legacy of legacyPolicies) {
      for (const routeId of Object.keys(routes)) {
        const question = ask(routeId);
        const { allowed, code } = evaluateRouteAccess(legacy, question);
        expect({ routeId, allowed, code }).toEqual({
          routeId,
          ...legacyDecision(legacy, question),
        });
      }
    }
  });
});

describe('route restrictions in admission', () => {
  it('refuses an explicit pick a restriction forbids, with the blocking dimension, and never substitutes', () => {
    const organizationPolicy = policy({ blockedOperators: [SOLE_PINNED_OPERATOR] });
    const request = { ...MANAGED, selection: SOLE_PINNED.modelKey, organizationPolicy };
    expect(resolveAutoRoute({ ...request, organizationPolicy: null })).toMatchObject({
      status: 'selected',
      routeId: SOLE_PINNED_ROUTE,
    });
    expect(resolveAutoRoute(request).status).toBe('unavailable');
    expect(routeAccessRefusalFor(request)).toMatchObject({
      allowed: false,
      code: 'operator_blocked',
      dimension: 'operator',
    });
  });

  it('keeps a direct-only workspace on a direct route of a model a gateway also carries', () => {
    const decision = resolveAutoRoute({
      ...MANAGED,
      selection: DUAL_MODEL,
      organizationPolicy: policy({ allowedGateways: [] }),
    });
    expect(decision.status).toBe('selected');
    if (decision.status === 'selected') {
      for (const routeId of [decision.routeId, ...decision.fallbacks.map((f) => f.routeId)]) {
        expect(routeDimensionsOf(routeId)?.gateway ?? null).toBeNull();
      }
    }
  });

  it('never lets Auto select or fall back onto a route that reaches a blocked operator', () => {
    const blocked = [SOLE_PINNED_OPERATOR, OTHER_PINNED_OPERATOR];
    const organizationPolicy = policy({ blockedOperators: blocked });
    for (const taskType of ['general', 'coding', 'reasoning', 'simple_chat'] as const) {
      const decision = resolveAutoRoute({
        ...MANAGED,
        taskType,
        selection: 'auto',
        organizationPolicy,
      });
      if (decision.status !== 'selected') continue;
      for (const routeId of [decision.routeId, ...decision.fallbacks.map((f) => f.routeId)]) {
        const dims = routeDimensionsOf(routeId);
        const reached = [dims?.operator, ...(dims?.downstream?.operators ?? [])];
        for (const operator of blocked) expect(reached).not.toContain(operator);
      }
    }
  });

  it('names the dimension in the admission reason for a single route', () => {
    const reasons = explainRouteAdmission(DUAL_GATEWAY_ROUTE, {
      ...MANAGED,
      selection: DUAL_MODEL,
      organizationPolicy: policy({ blockedGateways: [DUAL_GATEWAY] }),
    });
    expect(reasons.some((reason) => reason.includes('gateway_blocked'))).toBe(true);
  });

  it('agrees with the pinned-residency judge on which managed routes run in a region', () => {
    const organizationPolicy = policy({ processingLocations: ['us'] });
    const disagreements: string[] = [];
    for (const [routeId, route] of Object.entries(routes)) {
      if (!isManagedLive(route)) continue;
      const request = { ...MANAGED, selection: route.modelKey };
      const byList =
        explainRouteAdmission(routeId, { ...request, organizationPolicy }).length === 0;
      const byResidency =
        explainRouteAdmission(routeId, { ...request, residencyRegion: 'us' }).length === 0;
      if (byList && !byResidency) disagreements.push(`${routeId}: list admits, residency refuses`);
    }
    expect(disagreements).toEqual([]);
  });
});
