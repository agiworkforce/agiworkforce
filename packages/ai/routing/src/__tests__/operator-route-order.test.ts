import { modelRegistry } from '@agiworkforce/model-registry';
import { describe, expect, it } from 'vitest';

import {
  explainRouteAdmission,
  resolveAutoRoute,
  type AutoRouteDecision,
  type AutoRoutingRequest,
} from '../auto';
import { buildRoutingDecisionTrace } from '../routing-trace';
import type { RoutingRuntimeState } from '../runtime-state';
import type { RoutingTaskType } from '../types';

/**
 * The operator route order (D-2026-12-08-09) reorders the admitted routes of one
 * model after health and credential and before cost. These cases run against the
 * compiled catalogue, so the model under test is found, never named.
 */

interface RegistryRouteView {
  modelKey: string;
  provider: string;
}

const MANAGED_TRUST_MODE = 'managed_cloud' as const;
const TASK_TYPE: RoutingTaskType = 'general';
const TIER = 'max';

const routes = modelRegistry.routes as unknown as Readonly<Record<string, RegistryRouteView>>;
const aliases = Object.keys(
  (modelRegistry as unknown as { policies: { auto: { aliases: Record<string, unknown> } } })
    .policies.auto.aliases,
).sort();

function explicitRequest(modelKey: string): AutoRoutingRequest {
  return {
    selection: modelKey,
    taskType: TASK_TYPE,
    subscriptionTier: TIER,
    trustMode: MANAGED_TRUST_MODE,
    enableTaskFamilyStage: false,
    enableCanary: false,
  };
}

function selected(decision: AutoRouteDecision): Extract<AutoRouteDecision, { status: 'selected' }> {
  if (decision.status !== 'selected') {
    throw new Error(`expected a selected route, got ${decision.code}`);
  }
  return decision;
}

const AUTO_TASK_TYPES: readonly RoutingTaskType[] = ['general', 'coding', 'simple_chat'];

function autoRequest(selection: string, taskType: RoutingTaskType): AutoRoutingRequest {
  return {
    selection,
    taskType,
    subscriptionTier: TIER,
    trustMode: MANAGED_TRUST_MODE,
    enableTaskFamilyStage: false,
    enableCanary: false,
  };
}

/** The models Auto serves on managed cloud, first, so the Auto case below is not vacuous. */
function candidateModels(): string[] {
  const autoPicks = aliases.flatMap((selection) =>
    AUTO_TASK_TYPES.map((taskType) => resolveAutoRoute(autoRequest(selection, taskType))),
  );
  const picked = autoPicks.flatMap((decision) =>
    decision.status === 'selected' ? [decision.modelKey] : [],
  );
  const every = [...new Set(Object.values(routes).map((route) => route.modelKey))].sort();
  return [...new Set([...picked, ...every])];
}

/** A model whose compiled ranking serves one admitted route and also admits another. */
function findSwitchableModel(): { modelKey: string; compiled: string; target: string } {
  for (const modelKey of candidateModels()) {
    const routeIds = Object.keys(routes).filter(
      (routeId) => routes[routeId]?.modelKey === modelKey,
    );
    if (routeIds.length < 2) continue;
    const request = explicitRequest(modelKey);
    const admitted = routeIds.filter(
      (routeId) => explainRouteAdmission(routeId, request).length === 0,
    );
    if (admitted.length < 2) continue;
    const decision = resolveAutoRoute(request);
    if (decision.status !== 'selected') continue;
    const target = admitted.find(
      (routeId) => routeId !== decision.routeId && routes[routeId]?.provider !== decision.provider,
    );
    if (target) return { modelKey, compiled: decision.routeId, target };
  }
  throw new Error('the compiled catalogue has no model with two admitted managed routes');
}

const switchable = findSwitchableModel();

function unavailable(routeId: string): RoutingRuntimeState {
  return {
    routeHealth: { [routeId]: { available: false, reason: 'circuit_open' } },
    providerHealth: {},
    quotaPools: {},
    freeEligibility: {},
    capturedAtMs: 0,
  };
}

describe('operator route order', () => {
  it('serves the operator route and keeps the compiled route as the first fallback', () => {
    const decision = selected(
      resolveAutoRoute({
        ...explicitRequest(switchable.modelKey),
        operatorRouteOrder: { [switchable.modelKey]: switchable.target },
      }),
    );

    expect(decision.modelKey).toBe(switchable.modelKey);
    expect(decision.routeId).toBe(switchable.target);
    expect(decision.fallbacks[0]).toMatchObject({
      modelKey: switchable.modelKey,
      routeId: switchable.compiled,
    });
  });

  it('lets an unhealthy operator route sink below the compiled one', () => {
    const decision = selected(
      resolveAutoRoute({
        ...explicitRequest(switchable.modelKey),
        operatorRouteOrder: { [switchable.modelKey]: switchable.target },
        runtimeState: unavailable(switchable.target),
      }),
    );

    expect(decision.routeId).toBe(switchable.compiled);
  });

  it('lets an operator route without a credential sink below one that has it', () => {
    const compiledProvider = routes[switchable.compiled]?.provider;
    if (!compiledProvider) throw new Error('compiled route has no provider');
    const decision = selected(
      resolveAutoRoute({
        ...explicitRequest(switchable.modelKey),
        operatorRouteOrder: { [switchable.modelKey]: switchable.target },
        availableProviderIds: new Set([compiledProvider]),
      }),
    );

    expect(decision.routeId).toBe(switchable.compiled);
  });

  it('wins over cache affinity to the compiled route', () => {
    const decision = selected(
      resolveAutoRoute({
        ...explicitRequest(switchable.modelKey),
        preferredRouteId: switchable.compiled,
        operatorRouteOrder: { [switchable.modelKey]: switchable.target },
      }),
    );

    expect(decision.routeId).toBe(switchable.target);
  });

  it('still lets a warm route lead when the operator route is not dispatchable', () => {
    const decision = selected(
      resolveAutoRoute({
        ...explicitRequest(switchable.modelKey),
        preferredRouteId: switchable.compiled,
        operatorRouteOrder: { [switchable.modelKey]: switchable.target },
        runtimeState: unavailable(switchable.target),
      }),
    );

    expect(decision.routeId).toBe(switchable.compiled);
  });

  it('ignores an entry that names no route of the model', () => {
    const baseline = resolveAutoRoute(explicitRequest(switchable.modelKey));
    const unknown = resolveAutoRoute({
      ...explicitRequest(switchable.modelKey),
      operatorRouteOrder: { [switchable.modelKey]: 'no-such-provider/no-such-model' },
    });
    const otherModel = resolveAutoRoute({
      ...explicitRequest(switchable.modelKey),
      operatorRouteOrder: { 'some-other-model': switchable.target },
    });

    expect(unknown).toEqual(baseline);
    expect(otherModel).toEqual(baseline);
  });

  it('never overrides a route the person pinned', () => {
    const decision = selected(
      resolveAutoRoute({
        ...explicitRequest(switchable.modelKey),
        requiredRouteId: switchable.compiled,
        operatorRouteOrder: { [switchable.modelKey]: switchable.target },
      }),
    );

    expect(decision.routeId).toBe(switchable.compiled);
    expect(decision.fallbacks).toEqual([]);
  });

  it('leaves every managed Auto decision unchanged when absent, empty or null', () => {
    for (const selection of aliases) {
      const request: AutoRoutingRequest = {
        selection,
        taskType: TASK_TYPE,
        subscriptionTier: TIER,
        trustMode: MANAGED_TRUST_MODE,
      };
      const baseline = resolveAutoRoute(request);
      expect(resolveAutoRoute({ ...request, operatorRouteOrder: {} })).toEqual(baseline);
      expect(resolveAutoRoute({ ...request, operatorRouteOrder: null })).toEqual(baseline);
    }
  });

  it('applies to the model Auto chooses, and never changes which model that is', () => {
    let checked = 0;
    for (const selection of aliases) {
      for (const taskType of AUTO_TASK_TYPES) {
        const request = autoRequest(selection, taskType);
        const baseline = resolveAutoRoute(request);
        if (baseline.status !== 'selected' || baseline.modelKey !== switchable.modelKey) continue;
        const overridden = selected(
          resolveAutoRoute({
            ...request,
            operatorRouteOrder: { [switchable.modelKey]: switchable.target },
          }),
        );
        expect(overridden.modelKey).toBe(baseline.modelKey);
        expect(overridden.routeId).toBe(switchable.target);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('records the operator route in the decision trace', () => {
    const request: AutoRoutingRequest = {
      ...explicitRequest(switchable.modelKey),
      operatorRouteOrder: { [switchable.modelKey]: switchable.target },
    };
    const trace = buildRoutingDecisionTrace(request, resolveAutoRoute(request));

    expect(trace.schemaVersion).toBe(5);
    expect(trace.routeId).toBe(switchable.target);
    expect(trace.inputs.operatorRouteId).toBe(switchable.target);

    const plain = explicitRequest(switchable.modelKey);
    expect(buildRoutingDecisionTrace(plain, resolveAutoRoute(plain)).inputs.operatorRouteId).toBe(
      null,
    );
  });
});
