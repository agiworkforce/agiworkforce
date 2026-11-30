import { describe, expect, it } from 'vitest';
import { modelRegistry } from '@agiworkforce/model-registry';

import { explainRouteAdmission, type AutoRoutingRequest } from '../auto';

/**
 * W15: qualification (privacy, legal, security and operational standing) is a
 * record of its own, apart from commercialStatus, which is commercial terms
 * only. A route held on qualification never carries managed traffic, and the
 * customer's own key is the customer's contract, so BYOK is not held by it.
 */

type CompiledRoute = (typeof modelRegistry.routes)[keyof typeof modelRegistry.routes] & {
  qualification: { status: string; reasons: readonly string[] };
  commercialStatus: string;
};

const ROUTES = Object.entries(modelRegistry.routes) as [string, CompiledRoute][];

function request(routeId: string, trustMode: 'managed_cloud' | 'byok'): AutoRoutingRequest {
  return {
    selection: modelRegistry.routes[routeId as keyof typeof modelRegistry.routes].modelKey,
    taskType: 'general',
    subscriptionTier: 'enterprise',
    trustMode,
  };
}

describe('route qualification', () => {
  it('compiles a qualification record onto every route', () => {
    for (const [routeId, route] of ROUTES) {
      expect(['qualified', 'restricted', 'unreviewed', 'disabled'], routeId).toContain(
        route.qualification.status,
      );
    }
  });

  it('refuses managed traffic on every route that is not qualified, whatever its commercial status', () => {
    const held = ROUTES.filter(([, route]) => route.qualification.status !== 'qualified');
    expect(held.length).toBeGreaterThan(0);
    expect(held.some(([, route]) => route.commercialStatus !== 'experimental_only')).toBe(true);
    for (const [routeId, route] of held) {
      const reasons = explainRouteAdmission(routeId, request(routeId, 'managed_cloud'));
      expect(
        reasons.some((reason) => reason.includes(`is ${route.qualification.status} for managed`)),
        routeId,
      ).toBe(true);
    }
  });

  it('never holds a BYOK request on qualification', () => {
    for (const [routeId, route] of ROUTES) {
      if (route.qualification.status === 'qualified') continue;
      if (!route.trustModes.includes('byok')) continue;
      const reasons = explainRouteAdmission(routeId, request(routeId, 'byok'));
      expect(
        reasons.some((reason) => reason.includes('for managed traffic')),
        routeId,
      ).toBe(false);
    }
  });
});
