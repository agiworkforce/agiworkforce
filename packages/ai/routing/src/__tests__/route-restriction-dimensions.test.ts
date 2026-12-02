import { describe, expect, it } from 'vitest';
import { modelRegistry } from '@agiworkforce/model-registry';
import {
  explainRouteAdmission,
  routeDimensionsOf,
  routeRestrictionVocabulary,
  type AutoRoutingRequest,
  type SwitchedOffSubjects,
} from '../auto';

interface RouteView {
  developer?: string | null;
  operator?: string | null;
  gateway?: string | null;
  downstream?: { mode: string; operators?: readonly string[] } | null;
  trustModes: readonly string[];
}

const routes = Object.entries(modelRegistry.routes as unknown as Record<string, RouteView>).filter(
  ([, route]) => route.trustModes.includes('managed_cloud'),
);

function switchedOff(dimension: Partial<SwitchedOffSubjects>): AutoRoutingRequest {
  return {
    taskType: 'general',
    subscriptionTier: 'max',
    trustMode: 'managed_cloud',
    switchedOff: {
      modelKeys: new Set(),
      providers: new Set(),
      routeIds: new Set(),
      ...dimension,
    },
  };
}

const pinnedGateway = routes.find(
  ([, route]) => route.gateway && route.downstream?.mode === 'pinned' && route.developer,
)!;
const direct = routes.find(([, route]) => !route.gateway && route.operator)!;

describe('the route dimensions a workspace may switch off', () => {
  it('names a route whose developer is switched off', () => {
    const [routeId, route] = pinnedGateway;
    expect(
      explainRouteAdmission(routeId, switchedOff({ developers: new Set([route.developer!]) })),
    ).toContain(`route ${routeId} reaches ${route.developer}, which is switched off`);
  });

  it('names a route that reaches a switched-off gateway', () => {
    const [routeId, route] = pinnedGateway;
    expect(
      explainRouteAdmission(routeId, switchedOff({ gateways: new Set([route.gateway!]) })),
    ).toContain(`route ${routeId} reaches ${route.gateway}, which is switched off`);
  });

  it('judges a gateway route by the operators its pin reaches, not by the gateway itself', () => {
    const [routeId, route] = pinnedGateway;
    const [reached] = route.downstream!.operators!;
    expect(
      explainRouteAdmission(routeId, switchedOff({ operators: new Set([reached!]) })),
    ).toContain(`route ${routeId} reaches ${reached}, which is switched off`);
    expect(
      explainRouteAdmission(routeId, switchedOff({ operators: new Set(['no-such-operator']) })),
    ).not.toContain(`route ${routeId} reaches no-such-operator, which is switched off`);
  });

  it('judges a direct route by its own operator', () => {
    const [routeId, route] = direct;
    expect(
      explainRouteAdmission(routeId, switchedOff({ operators: new Set([route.operator!]) })),
    ).toContain(`route ${routeId} reaches ${route.operator}, which is switched off`);
  });

  it('refuses a route whose operator cannot be known when any operator is switched off', () => {
    const unknown = routes.find(([, route]) =>
      route.gateway ? route.downstream?.mode !== 'pinned' : !route.operator,
    );
    if (!unknown) return;
    expect(
      explainRouteAdmission(unknown[0], switchedOff({ operators: new Set(['any-operator']) })),
    ).toContain(`route ${unknown[0]} reaches an unknown operator, which is switched off`);
  });

  it('adds no refusal for an empty operator list or no switches at all', () => {
    const [routeId] = direct;
    const none = (reasons: readonly string[]) =>
      reasons.filter((reason) => reason.includes('which is switched off'));
    expect(none(explainRouteAdmission(routeId, switchedOff({ operators: new Set() })))).toEqual([]);
    const { switchedOff: _omitted, ...bare } = switchedOff({});
    expect(none(explainRouteAdmission(routeId, bare))).toEqual([]);
  });
});

describe('routeRestrictionVocabulary', () => {
  it('lists every developer, operator, gateway and location the routes carry', () => {
    const vocabulary = routeRestrictionVocabulary();
    for (const [routeId] of routes) {
      const dimensions = routeDimensionsOf(routeId)!;
      if (dimensions.developer) expect(vocabulary.developers.has(dimensions.developer)).toBe(true);
      if (dimensions.operator) expect(vocabulary.operators.has(dimensions.operator)).toBe(true);
      if (dimensions.gateway) expect(vocabulary.gateways.has(dimensions.gateway)).toBe(true);
      for (const operator of dimensions.downstream?.operators ?? []) {
        expect(vocabulary.operators.has(operator)).toBe(true);
      }
      for (const place of dimensions.processingLocations ?? []) {
        expect(vocabulary.locations.has(place)).toBe(true);
      }
    }
  });

  it('keeps a gateway out of the operators, and answers from one cached object', () => {
    const vocabulary = routeRestrictionVocabulary();
    const gateway = pinnedGateway[1].gateway!;
    expect(vocabulary.gateways.has(gateway)).toBe(true);
    expect(vocabulary.operators.has(gateway)).toBe(false);
    expect(routeRestrictionVocabulary()).toBe(vocabulary);
  });

  it('returns null dimensions for a route that does not exist', () => {
    expect(routeDimensionsOf('no-such/route')).toBeNull();
  });
});
