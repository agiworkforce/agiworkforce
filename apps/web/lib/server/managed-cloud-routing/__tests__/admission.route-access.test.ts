/**
 * An organisation's inference block reaches every managed call admission
 * decides: Auto ranking, an explicit pick, a fixed-model call, and every
 * failover hop judged against the turn's snapshot. A forbidden pick is refused
 * with the dimension that forbade it, never served on another model.
 */
import { describe, expect, it } from 'vitest';
import { modelRegistry } from '@agiworkforce/model-registry';
import { resolveAutoRoute, routeDimensionsOf, type RouteAccessPolicy } from '@agiworkforce/routing';

import { admitManagedCloudRoute } from '../admission';
import { explainManagedHopAdmission } from '../routing-request';
import { inMemoryPolicySource } from './in-memory-policy-source';

const ROUTE_PROVIDERS: ReadonlySet<string> = new Set(
  Object.values(modelRegistry.routes).map((route) => route.provider),
);
type RouteView = (typeof modelRegistry.routes)[keyof typeof modelRegistry.routes] & {
  qualification?: { status: string };
};
const ROUTES = Object.entries(modelRegistry.routes as Record<string, RouteView>).sort(([a], [b]) =>
  a.localeCompare(b),
);
const managedLive = (route: RouteView) =>
  route.trustModes.includes('managed_cloud' as never) &&
  route.availability === 'live' &&
  route.qualification?.status === 'qualified';
const explicitHead = (modelKey: string) =>
  resolveAutoRoute({
    selection: modelKey,
    taskType: 'general',
    subscriptionTier: 'max',
    trustMode: 'managed_cloud',
  });

/** A model whose managed pick is served only through a gateway pinned to one third-party operator. */
const [SOLE_ROUTE, SOLE] = ROUTES.find(([id, route]) => {
  const dims = routeDimensionsOf(id);
  if (!managedLive(route) || dims?.downstream?.mode !== 'pinned') return false;
  if (dims.downstream.operators.length !== 1 || dims.downstream.operators[0] === dims.developer) {
    return false;
  }
  const head = explicitHead(route.modelKey);
  return (
    head.status === 'selected' &&
    head.routeId === id &&
    head.fallbacks.every((fallback) => fallback.modelKey !== route.modelKey)
  );
})!;
const SOLE_OPERATOR = routeDimensionsOf(SOLE_ROUTE)!.downstream!.operators[0]!;
/** A model with a direct managed route and a gateway one. */
const [GATEWAY_ROUTE, DUAL] = ROUTES.find(
  ([id, route]) =>
    managedLive(route) &&
    routeDimensionsOf(id)?.gateway &&
    ROUTES.some(
      ([other, peer]) =>
        peer.modelKey === route.modelKey && managedLive(peer) && !routeDimensionsOf(other)?.gateway,
    ),
)!;
const DUAL_GATEWAY = routeDimensionsOf(GATEWAY_ROUTE)!.gateway!;
/** A media model on a route that may process anywhere. */
const [MEDIA_ROUTE, MEDIA] = ROUTES.find(
  ([id, route]) =>
    managedLive(route) &&
    route.harnessId.endsWith('/media') &&
    routeDimensionsOf(id)?.processingLocations?.includes('global'),
)!;

const ACCOUNT = { db: null, userId: 'user-1', organizationId: 'org-1', conversationId: null };

function governed(inference: RouteAccessPolicy['inference']) {
  return inMemoryPolicySource({
    availableProviderIds: ROUTE_PROVIDERS,
    deploymentRegion: 'us',
    workspaceModelPolicy: {
      allowedProviders: [],
      blockedProviders: [],
      allowedModels: [],
      blockedModels: [],
      inference,
    },
  });
}

describe('managed admission under an inference block', () => {
  it('refuses an explicit pick whose only route reaches a blocked operator, naming the operator', async () => {
    const admission = await admitManagedCloudRoute(
      {
        kind: 'background',
        account: ACCOUNT,
        planTier: 'max',
        need: { selection: SOLE.modelKey, taskType: 'general', exactSelection: true },
      },
      governed({ blockedOperators: [SOLE_OPERATOR] }),
    );
    expect(admission).toMatchObject({
      status: 'refused',
      reason: 'no_route',
      policy: { code: 'operator_blocked', dimension: 'operator' },
    });
  });

  it('keeps Auto off gateways for a direct-only workspace', async () => {
    const admission = await admitManagedCloudRoute(
      { kind: 'background', account: ACCOUNT, planTier: 'max', need: { taskType: 'general' } },
      governed({ allowedGateways: [] }),
    );
    expect(admission.status).toBe('admitted');
    if (admission.status !== 'admitted') return;
    for (const routeId of [
      admission.route.routeId,
      ...admission.route.fallbacks.map((fallback) => fallback.routeId),
    ]) {
      expect(routeDimensionsOf(routeId)?.gateway ?? null).toBeNull();
    }
  });

  it('refuses a fixed-model call on a route outside the processing allow-list', async () => {
    const admission = await admitManagedCloudRoute(
      {
        kind: 'fixed_model',
        account: ACCOUNT,
        need: { modelKey: MEDIA.modelKey, provider: MEDIA_ROUTE.split('/')[0]! },
      },
      governed({ processingLocations: ['us'] }),
    );
    expect(admission).toMatchObject({
      status: 'refused',
      policy: { code: 'processing_location_not_allowed', dimension: 'processing_location' },
    });
  });

  it('refuses a failover hop onto a blocked gateway from the turn snapshot', async () => {
    const admission = await admitManagedCloudRoute(
      {
        kind: 'background',
        account: ACCOUNT,
        planTier: 'max',
        need: { selection: DUAL.modelKey, taskType: 'general' },
      },
      governed({ blockedGateways: [DUAL_GATEWAY] }),
    );
    expect(admission.status).toBe('admitted');
    if (admission.status !== 'admitted') return;
    const reasons = explainManagedHopAdmission({
      hop: { modelKey: DUAL.modelKey, provider: DUAL.provider, routeId: GATEWAY_ROUTE },
      policy: admission.policy,
      subscriptionTier: 'max',
      taskType: 'general',
      switchedOff: { modelKeys: [], providers: [], routeIds: [] },
    });
    expect(reasons.some((reason) => reason.includes('gateway_blocked'))).toBe(true);
  });
});
