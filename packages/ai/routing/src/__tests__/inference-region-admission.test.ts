import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { modelRegistry } from '@agiworkforce/model-registry';

import { resolveAutoRoute, type AutoRoutingRequest } from '../auto';
import {
  NOT_RUN_IN_REGION_REASON,
  UPSTREAM_ENDPOINT_PIN_FEATURE,
  UPSTREAM_REGION_PIN_FEATURE,
  inferenceRegionRejection,
  legalExclusionRejection,
  type InferenceRegionAdmission,
  type LegalExclusionAdmission,
} from '../route-ranking';

const EXCLUDED = ['CN', 'HK', 'MO', 'CU', 'IR', 'KP', 'RU', 'VE'] as const;
const POLICY = {
  enforcedRegions: ['us'],
  excludedJurisdictions: { countries: EXCLUDED },
  exemptRoutes: [],
};

function admission(overrides: Partial<InferenceRegionAdmission>): InferenceRegionAdmission {
  return {
    routeId: 'gateway/model',
    transport: 'gateway',
    region: 'us',
    policy: POLICY,
    location: { scope: 'route_pin' },
    pin: null,
    harnessSendsPin: () => true,
    ...overrides,
  };
}

function legal(overrides: Partial<LegalExclusionAdmission>): LegalExclusionAdmission {
  return {
    routeId: 'gateway/model',
    policy: { ...POLICY, enforcedRegions: [] },
    location: { scope: 'route_pin', regions: ['global'] },
    operatorCountry: null,
    pin: null,
    harnessSendsPin: () => true,
    ...overrides,
  };
}

describe('region pin, applied only when a policy names a region', () => {
  it('checks nothing for a region the policy does not enforce, and none by default', () => {
    expect(inferenceRegionRejection(admission({ region: 'eu' }))).toBeNull();
    expect(
      inferenceRegionRejection(admission({ policy: { ...POLICY, enforcedRegions: [] } })),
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
      admission({ location: { scope: 'fixed', regions: ['global'] } }),
    );
    expect(refusal).toContain('runs inference only in global');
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
          policy: { ...POLICY, exemptRoutes: [{ routeId: 'gateway/model' }] },
        }),
      ),
    ).toBeNull();
  });
});

describe('legal exclusion, applied to every managed route', () => {
  it('clears a route whose operator and location are not excluded, with no region enforced', () => {
    expect(
      inferenceRegionRejection(admission({ policy: { ...POLICY, enforcedRegions: [] } })),
    ).toBeNull();
    expect(legalExclusionRejection(legal({}))).toBeNull();
    expect(legalExclusionRejection(legal({ operatorCountry: 'SG' }))).toBeNull();
    expect(legalExclusionRejection(legal({ policy: undefined, operatorCountry: 'CN' }))).toBeNull();
  });

  it('refuses a transport operated from a country of concern, in any letter case', () => {
    expect(legalExclusionRejection(legal({ operatorCountry: 'CN' }))).toContain(
      'is operated from CN, a country of concern',
    );
    expect(legalExclusionRejection(legal({ operatorCountry: 'ru' }))).toContain(
      'country of concern',
    );
  });

  it('refuses a processing location in a country of concern, fixed or pinned', () => {
    expect(
      legalExclusionRejection(legal({ location: { scope: 'fixed', regions: ['cn'] } })),
    ).toContain('runs inference in cn, a country of concern');
    expect(legalExclusionRejection(legal({ pin: { region: 'ru' } }))).toContain(
      'runs inference in ru, a country of concern',
    );
  });

  it('refuses a pin whose hosts are operated from a country of concern, only when the pin is sent', () => {
    const pin = { region: 'us', endpoints: ['host/us'], operatorJurisdiction: 'CN' };
    const refusal = legalExclusionRejection(legal({ pin }));
    expect(refusal).toContain('is pinned to hosts operated from CN, a country of concern');
    expect(refusal).toContain(NOT_RUN_IN_REGION_REASON);
    expect(legalExclusionRejection(legal({ pin, harnessSendsPin: () => false }))).toBeNull();
  });

  it('does not judge the model’s developer: an unpinned gateway route is not refused for it', () => {
    expect(legalExclusionRejection(legal({ pin: null }))).toBeNull();
  });

  it('keeps an exempt route outside the check', () => {
    expect(
      legalExclusionRejection(
        legal({
          operatorCountry: 'CN',
          policy: { ...POLICY, exemptRoutes: [{ routeId: 'gateway/model' }] },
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
  governance: Record<string, { inferenceLocation?: unknown; operatorJurisdiction?: unknown }>;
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

describe('the resolver applies the registry policy', () => {
  const target = managedSingleRouteModel();
  let savedGovernance: string;
  let savedPolicy: string;

  beforeEach(() => {
    expect(target).not.toBeNull();
    savedPolicy = JSON.stringify(registry.policies.auto.residencyAdmission);
    savedGovernance = JSON.stringify(registry.governance[target!.provider]);
  });

  afterEach(() => {
    registry.policies.auto.residencyAdmission = JSON.parse(savedPolicy);
    registry.governance[target!.provider] = JSON.parse(savedGovernance);
  });

  it('gates no user by region by default', () => {
    expect(registry.policies.auto.residencyAdmission.enforcedRegions).toEqual([]);
    registry.governance[target!.provider]!.inferenceLocation = {
      scope: 'undocumented',
      source: 'https://example.invalid/',
      verifiedOn: '2026-11-29',
    };
    expect(resolveAutoRoute(pick(target!.modelKey)).status).toBe('selected');
  });

  it('refuses a route the policy names a region for, when the route is not documented there', () => {
    registry.governance[target!.provider]!.inferenceLocation = {
      scope: 'undocumented',
      source: 'https://example.invalid/',
      verifiedOn: '2026-11-29',
    };
    const decision = resolveAutoRoute({ ...pick(target!.modelKey), residencyRegion: 'us' });
    expect(decision.status).toBe('unavailable');
    if (decision.status === 'selected') return;
    expect(decision.reasons.join('\n')).toContain(NOT_RUN_IN_REGION_REASON);
  });

  it('keeps serving it while the route is exempt', () => {
    registry.policies.auto.residencyAdmission.exemptRoutes = [
      { routeId: target!.routeId, reason: 'test', decidedOn: '2026-11-29' },
    ];
    registry.governance[target!.provider]!.inferenceLocation = {
      scope: 'undocumented',
      source: 'https://example.invalid/',
      verifiedOn: '2026-11-29',
    };
    expect(resolveAutoRoute({ ...pick(target!.modelKey), residencyRegion: 'us' }).status).toBe(
      'selected',
    );
  });

  it('refuses a route operated from a country of concern for every managed request', () => {
    registry.governance[target!.provider]!.operatorJurisdiction = {
      country: 'CN',
      source: 'https://example.invalid/',
      verifiedOn: '2026-11-29',
    };
    const withRegion = resolveAutoRoute(pick(target!.modelKey));
    const withoutRegion = resolveAutoRoute({ ...pick(target!.modelKey), region: undefined });
    for (const decision of [withRegion, withoutRegion]) {
      expect(decision.status).toBe('unavailable');
      if (decision.status === 'selected') return;
      expect(decision.reasons.join('\n')).toContain('a country of concern');
    }
  });

  it('does not apply the legal exclusion to a byok request', () => {
    registry.governance[target!.provider]!.operatorJurisdiction = {
      country: 'CN',
      source: 'https://example.invalid/',
      verifiedOn: '2026-11-29',
    };
    const decision = resolveAutoRoute({ ...pick(target!.modelKey), trustMode: 'byok' });
    expect(decision.status === 'unavailable' ? decision.reasons.join() : '').not.toContain(
      'a country of concern',
    );
  });
});
