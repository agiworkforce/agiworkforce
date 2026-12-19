import { describe, expect, it, vi } from 'vitest';
import {
  emptyRuntimeState,
  type RouteHealthSnapshot,
  type RoutingRuntimeState,
} from '@agiworkforce/routing';
import { getRoutingSlotModel, listManagedRoutesForModel } from '@agiworkforce/types';
import { getRoutePricingForModel, modelRegistry } from '@agiworkforce/model-registry';

const mockGetRouteHealthSnapshot = vi.fn(async (routeIds: readonly string[], _nowMs: number) => {
  const snapshots: Record<string, RouteHealthSnapshot> = {};
  for (const routeId of routeIds) {
    snapshots[routeId] = {
      available: true,
      halfOpen: false,
      consecutiveFailures: 0,
      sampleCount: 0,
    };
  }
  return snapshots;
});
vi.mock('@/lib/services/free-lane/runtime-state-service', () => ({
  recordShadowRouteOutcome: vi.fn(async () => undefined),
  getCredentialCooldownSnapshot: vi.fn(async () => ({})),
  providerOfRouteId: (routeId: string) => routeId.split('/')[0],
  getRouteHealthSnapshot: (routeIds: readonly string[], nowMs: number) =>
    mockGetRouteHealthSnapshot(routeIds, nowMs),
  getServedRouteAffinity: vi.fn(async () => null),
  getFreeLaneRuntimeState: vi.fn(async () => ({})),
}));

import { resolveWebCloudModelRoute } from '@/lib/server/managed-cloud-routing/routing-request';

const AUTO_ALIAS = 'auto';
const PAID_TIER = 'premium';
const CODING_TASK = 'coding';
const ZERO_COST_USAGE = { estimatedInputTokens: 0, estimatedOutputTokens: 0 };
const NOW_MS = Date.now();

const CODING_BALANCED_MODEL_ID = getRoutingSlotModel('coding_balanced');
// The rung above the balanced coding model is the next slot in Premium's coding order.
const CODING_ORDER = modelRegistry.policies.auto.tasks.coding.preferredSlots.balanced;
const NEXT_CODING_RUNG_MODEL_ID = getRoutingSlotModel(
  // The registry types a task's slot names as strings; a slot it names exists in the catalog.
  CODING_ORDER[CODING_ORDER.indexOf('coding_balanced') + 1]! as Parameters<
    typeof getRoutingSlotModel
  >[0],
);
const WORKHORSE_MODEL_ID = getRoutingSlotModel('workhorse_general');

function selected(decision: ReturnType<typeof resolveWebCloudModelRoute>) {
  if (decision.status !== 'selected') {
    throw new Error(`expected a selection, got ${decision.status}`);
  }
  return decision;
}

function unhealthyRuntimeState(routeIds: string | readonly string[]): RoutingRuntimeState {
  const ids = typeof routeIds === 'string' ? [routeIds] : routeIds;
  return {
    ...emptyRuntimeState(NOW_MS),
    routeHealth: Object.fromEntries(
      ids.map((routeId) => [routeId, { available: false, reason: 'provider_unhealthy' }]),
    ),
  };
}

describe('resolveWebCloudModelRoute · Auto model continuity across turns', () => {
  it('keeps the second turn on the first turn model when nothing failed', () => {
    const turnOne = selected(
      resolveWebCloudModelRoute(AUTO_ALIAS, PAID_TIER, CODING_TASK, ZERO_COST_USAGE, undefined, {
        runtimeState: emptyRuntimeState(NOW_MS),
      }),
    );
    expect(turnOne.modelKey).toBe(CODING_BALANCED_MODEL_ID);

    const turnTwo = selected(
      resolveWebCloudModelRoute(AUTO_ALIAS, PAID_TIER, CODING_TASK, ZERO_COST_USAGE, undefined, {
        runtimeState: emptyRuntimeState(NOW_MS),
        currentModelKey: turnOne.modelKey,
        previousTaskType: CODING_TASK,
      }),
    );

    expect(turnTwo.modelKey).toBe(turnOne.modelKey);
    expect(turnTwo.reason).toBe('continuity');
  });

  it('moves exactly one rung up the ladder when the pinned model reports a failure, never sideways or down', () => {
    const turnOne = selected(
      resolveWebCloudModelRoute(AUTO_ALIAS, PAID_TIER, CODING_TASK, ZERO_COST_USAGE, undefined, {
        runtimeState: emptyRuntimeState(NOW_MS),
      }),
    );
    expect(turnOne.modelKey).toBe(CODING_BALANCED_MODEL_ID);

    const turnTwo = selected(
      resolveWebCloudModelRoute(AUTO_ALIAS, PAID_TIER, CODING_TASK, ZERO_COST_USAGE, undefined, {
        runtimeState: unhealthyRuntimeState(turnOne.routeId),
        currentModelKey: turnOne.modelKey,
        previousTaskType: CODING_TASK,
      }),
    );

    // One unhealthy route is not a failed model: while another host serves the
    // model the conversation stays on it, and only a model with no host left
    // moves up the ladder.
    const otherHosts = listManagedRoutesForModel(turnOne.modelKey).filter(
      (route) => route.routeId !== turnOne.routeId,
    );
    const staysOnModel = otherHosts.length > 0;
    expect(turnTwo.reason === 'continuity').toBe(staysOnModel);
    expect(turnTwo.modelKey === turnOne.modelKey).toBe(staysOnModel);
    expect(turnTwo.routeId).not.toBe(turnOne.routeId);

    const everyRoute = getRoutePricingForModel(turnOne.modelKey).map((route) => route.routeId);
    // Verify the instrument before trusting the measurement. The rung below is
    // only evidence if this really is every host of the pinned model: a route
    // list that missed the one the resolver ranks first would leave a healthy
    // route standing and report continuity, which reads as the ladder refusing
    // to move rather than as the fixture being wrong.
    expect(everyRoute).toContain(turnOne.routeId);
    for (const host of otherHosts) expect(everyRoute).toContain(host.routeId);
    const turnThree = selected(
      resolveWebCloudModelRoute(AUTO_ALIAS, PAID_TIER, CODING_TASK, ZERO_COST_USAGE, undefined, {
        runtimeState: unhealthyRuntimeState(everyRoute),
        currentModelKey: turnOne.modelKey,
        previousTaskType: CODING_TASK,
      }),
    );

    expect(turnThree.reason).not.toBe('continuity');
    expect(turnThree.modelKey).not.toBe(turnOne.modelKey);
    expect(turnThree.modelKey).toBe(NEXT_CODING_RUNG_MODEL_ID);
    expect(turnThree.modelKey).not.toBe(WORKHORSE_MODEL_ID);
  });
});
