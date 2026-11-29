import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { modelRegistry } from '@agiworkforce/model-registry';

import { resolveAutoRoute, type AutoRoutingRequest } from '../auto';
import {
  NOT_RUN_IN_REGION_REASON,
  UPSTREAM_ENDPOINT_PIN_FEATURE,
  UPSTREAM_REGION_PIN_FEATURE,
  inferenceRegionRejection,
  type InferenceRegionAdmission,
} from '../route-ranking';

const ENFORCED = { enforcedRegions: ['us'], exemptRoutes: [] };

function admission(overrides: Partial<InferenceRegionAdmission>): InferenceRegionAdmission {
  return {
    routeId: 'gateway/model',
    transport: 'gateway',
    region: 'us',
    policy: ENFORCED,
    location: { scope: 'route_pin' },
    pin: null,
    harnessSendsPin: () => true,
    ...overrides,
  };
}

describe('inference region admission', () => {
  it('checks nothing for a region the policy does not enforce', () => {
    expect(inferenceRegionRejection(admission({ region: 'eu' }))).toBeNull();
    expect(
      inferenceRegionRejection(admission({ policy: { enforcedRegions: [], exemptRoutes: [] } })),
    ).toBeNull();
    expect(inferenceRegionRejection(admission({ region: null }))).toBeNull();
  });

  it('leaves a transport no source has been read for to the published-region rule', () => {
    expect(inferenceRegionRejection(admission({ location: null }))).toBeNull();
    expect(inferenceRegionRejection(admission({ location: undefined }))).toBeNull();
  });

  it('admits a fixed location that names the region and refuses one that does not', () => {
    expect(
      inferenceRegionRejection(admission({ location: { scope: 'fixed', regions: ['us'] } })),
    ).toBeNull();
    const refusal = inferenceRegionRejection(
      admission({ location: { scope: 'fixed', regions: ['sg'] } }),
    );
    expect(refusal).toContain('runs inference only in sg');
    expect(refusal).toContain(NOT_RUN_IN_REGION_REASON);
  });

  it('refuses an undocumented transport', () => {
    expect(inferenceRegionRejection(admission({ location: { scope: 'undocumented' } }))).toContain(
      'documents no inference location',
    );
  });

  it('places a gateway route only through its own pin to the region', () => {
    expect(inferenceRegionRejection(admission({ pin: null }))).toContain('has no upstream pin');
    expect(inferenceRegionRejection(admission({ pin: { region: 'eu' } }))).toContain(
      'is pinned to eu',
    );
    expect(inferenceRegionRejection(admission({ pin: { region: 'us' } }))).toBeNull();
  });

  it('does not trust a pin the harness never sends', () => {
    const sent = new Set<string>();
    const harnessSendsPin = (feature: string) => sent.has(feature);
    expect(
      inferenceRegionRejection(admission({ pin: { region: 'us' }, harnessSendsPin })),
    ).toContain(UPSTREAM_REGION_PIN_FEATURE);
    sent.add(UPSTREAM_REGION_PIN_FEATURE);
    expect(
      inferenceRegionRejection(
        admission({ pin: { region: 'us', endpoints: ['host/us'] }, harnessSendsPin }),
      ),
    ).toContain(UPSTREAM_ENDPOINT_PIN_FEATURE);
    sent.add(UPSTREAM_ENDPOINT_PIN_FEATURE);
    expect(
      inferenceRegionRejection(
        admission({ pin: { region: 'us', endpoints: ['host/us'] }, harnessSendsPin }),
      ),
    ).toBeNull();
  });

  it('keeps an exempt route on today’s behaviour', () => {
    expect(
      inferenceRegionRejection(
        admission({
          location: { scope: 'undocumented' },
          policy: { enforcedRegions: ['us'], exemptRoutes: [{ routeId: 'gateway/model' }] },
        }),
      ),
    ).toBeNull();
  });
});

type MutableRegistry = {
  routes: Record<
    string,
    {
      modelKey: string;
      provider: string;
      trustModes: string[];
      selectable: boolean;
      availability: string;
      commercialStatus: string;
    }
  >;
  governance: Record<string, { inferenceLocation?: unknown }>;
  policies: {
    auto: { residencyAdmission: { enforcedRegions: string[]; exemptRoutes: unknown[] } };
  };
};

const registry = modelRegistry as unknown as MutableRegistry;

function managedSingleRouteModel(): { modelKey: string; routeId: string; provider: string } | null {
  const byModel = new Map<string, [string, { provider: string }][]>();
  for (const [routeId, route] of Object.entries(registry.routes)) {
    if (
      !route.trustModes.includes('managed_cloud') ||
      !route.selectable ||
      route.availability !== 'live' ||
      route.commercialStatus === 'blocked' ||
      route.commercialStatus === 'experimental_only'
    ) {
      continue;
    }
    byModel.set(route.modelKey, [...(byModel.get(route.modelKey) ?? []), [routeId, route]]);
  }
  for (const [modelKey, routes] of byModel) {
    if (routes.length !== 1) continue;
    const decision = resolveAutoRoute(pick(modelKey));
    if (decision.status === 'selected') {
      return { modelKey, routeId: routes[0]![0], provider: routes[0]![1].provider };
    }
  }
  return null;
}

function pick(modelKey: string): AutoRoutingRequest {
  return {
    selection: modelKey,
    taskType: 'general',
    subscriptionTier: 'enterprise',
    trustMode: 'managed_cloud',
    region: 'us',
  } as AutoRoutingRequest;
}

describe('the resolver applies the inference region policy from the registry', () => {
  const target = managedSingleRouteModel();
  let savedPolicy: string;
  let savedLocation: unknown;

  beforeEach(() => {
    expect(target).not.toBeNull();
    savedPolicy = JSON.stringify(registry.policies.auto.residencyAdmission);
    savedLocation = registry.governance[target!.provider]?.inferenceLocation;
  });

  afterEach(() => {
    registry.policies.auto.residencyAdmission = JSON.parse(savedPolicy);
    const entry = registry.governance[target!.provider]!;
    if (savedLocation === undefined) delete entry.inferenceLocation;
    else entry.inferenceLocation = savedLocation;
  });

  it('reports a model whose only route is outside the region as not available there', () => {
    registry.policies.auto.residencyAdmission.enforcedRegions = ['us'];
    registry.governance[target!.provider]!.inferenceLocation = {
      scope: 'undocumented',
      source: 'https://example.invalid/',
      verifiedOn: '2026-11-29',
    };
    const decision = resolveAutoRoute(pick(target!.modelKey));
    expect(decision.status).toBe('unavailable');
    if (decision.status === 'selected') return;
    expect(decision.code).toBe('model_not_available_in_region');
    expect(decision.reasons.join('\n')).toContain(NOT_RUN_IN_REGION_REASON);
  });

  it('keeps serving it while the route is exempt', () => {
    registry.policies.auto.residencyAdmission.enforcedRegions = ['us'];
    registry.policies.auto.residencyAdmission.exemptRoutes = [
      { routeId: target!.routeId, reason: 'test', decidedOn: '2026-11-29' },
    ];
    registry.governance[target!.provider]!.inferenceLocation = {
      scope: 'undocumented',
      source: 'https://example.invalid/',
      verifiedOn: '2026-11-29',
    };
    expect(resolveAutoRoute(pick(target!.modelKey)).status).toBe('selected');
  });

  it('changes nothing while no region is enforced', () => {
    registry.governance[target!.provider]!.inferenceLocation = {
      scope: 'undocumented',
      source: 'https://example.invalid/',
      verifiedOn: '2026-11-29',
    };
    expect(resolveAutoRoute(pick(target!.modelKey)).status).toBe('selected');
  });
});
