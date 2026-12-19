import { modelRegistry } from '@agiworkforce/model-registry';
import { describe, expect, it } from 'vitest';

import { observedRoutePenalty, resolveAutoRoute, type ObservedRouteHealth } from '../auto';
import type { RoutingTaskType } from '../types';

/**
 * CHAT-WORKFLOW-RAW-FAILURE-REASON-01. A named model's direct route, measured
 * healthy at an ordinary first-token latency, lost the ranking to the same
 * model's untried marketplace route, because an unmeasured route scored zero
 * and every real route's latency scores at least one band. Latency is now
 * compared only between measured routes; a measured failure still counts.
 */
const TRUST_MODE = 'managed_cloud';
const TASKS = Object.keys(modelRegistry.policies.auto.tasks) as RoutingTaskType[];
const TIERS = Object.keys(modelRegistry.policies.auto.tierMaximumProfiles);
const HEALTHY_AT_ORDINARY_LATENCY: ObservedRouteHealth = { failureRate: 0, latencyP50Ms: 900 };
const FAILING: ObservedRouteHealth = { failureRate: 0.9, latencyP50Ms: 900 };
const FAST: ObservedRouteHealth = { failureRate: 0, latencyP50Ms: 100 };

interface TwoRouteCase {
  request: Parameters<typeof resolveAutoRoute>[0];
  chosenRouteId: string;
  sameModelFallbackRouteId: string;
}

/** The registry decides which named model has a second managed route. */
function firstNamedModelWithTwoRoutes(): TwoRouteCase | undefined {
  for (const selection of Object.keys(modelRegistry.models).sort()) {
    for (const taskType of TASKS) {
      for (const subscriptionTier of TIERS) {
        const request = {
          selection,
          taskType,
          subscriptionTier,
          trustMode: TRUST_MODE,
          enableTaskFamilyStage: false,
          enableObservedHealthRanking: true,
        } as const;
        const decision = resolveAutoRoute(request);
        if (decision.status !== 'selected') continue;
        const sameModel = decision.fallbacks.find(
          (fallback) => fallback.modelKey === decision.modelKey,
        );
        if (!sameModel) continue;
        return {
          request,
          chosenRouteId: decision.routeId,
          sameModelFallbackRouteId: sameModel.routeId,
        };
      }
    }
  }
  return undefined;
}

const twoRoutes = firstNamedModelWithTwoRoutes();

function routeChosenWith(observedRouteHealth: Record<string, ObservedRouteHealth>): string {
  if (!twoRoutes) throw new Error('no named model with two managed routes');
  const decision = resolveAutoRoute({ ...twoRoutes.request, observedRouteHealth });
  if (decision.status !== 'selected') throw new Error(`not selected: ${decision.code}`);
  return decision.routeId;
}

describe('an unmeasured route among measured peers', () => {
  it('has a named model with a second managed route to rank', () => {
    expect(twoRoutes).toBeDefined();
  });

  it('does not outrank a measured healthy route on latency it was never measured on', () => {
    if (!twoRoutes) return;
    expect(routeChosenWith({ [twoRoutes.chosenRouteId]: HEALTHY_AT_ORDINARY_LATENCY })).toBe(
      twoRoutes.chosenRouteId,
    );
  });

  it('still outranks a measured route that is failing', () => {
    if (!twoRoutes) return;
    expect(routeChosenWith({ [twoRoutes.chosenRouteId]: FAILING })).toBe(
      twoRoutes.sameModelFallbackRouteId,
    );
  });

  it('lets two measured routes be compared on latency', () => {
    if (!twoRoutes) return;
    expect(
      routeChosenWith({
        [twoRoutes.chosenRouteId]: HEALTHY_AT_ORDINARY_LATENCY,
        [twoRoutes.sameModelFallbackRouteId]: FAST,
      }),
    ).toBe(twoRoutes.sameModelFallbackRouteId);
  });
});

describe('the penalty of an unmeasured latency', () => {
  it('takes the band it is given rather than zero', () => {
    expect(observedRoutePenalty({ failureRate: 0 }, true, [], 1)).toBe(1);
    expect(observedRoutePenalty(undefined, true, [], 1)).toBe(1);
  });

  it('keeps a measured latency over the given band', () => {
    expect(observedRoutePenalty({ failureRate: 0, latencyP50Ms: 100 }, true, [], 3)).toBe(0);
  });

  it('is still nothing while the stage is off', () => {
    expect(observedRoutePenalty(undefined, false, [], 3)).toBe(0);
  });
});
