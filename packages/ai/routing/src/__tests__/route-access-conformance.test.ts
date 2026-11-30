/**
 * The TypeScript half of the route-access conformance contract.
 *
 * `evaluateRouteAccess` here and `evaluate_route_access` in
 * `crates/agiworkforce-model-registry` must give every route the same answer
 * under the same workspace policy, and both resolvers must reach the same Auto
 * and explicit decisions when that policy governs the request.
 * `fixtures/route-access-conformance.json` records those answers together with
 * the policies themselves, and the crate's `tests/route_access_conformance.rs`
 * replays the file. The fixture is the contract; neither implementation is.
 *
 * Policies here use registry ids and the model lists only: the legacy provider
 * lists depend on a synonym table the crate does not carry, and stay covered by
 * `auto-route-policy.json`.
 *
 * Regenerate with `AGI_UPDATE_ROUTING_CONFORMANCE=1`, then re-run the Rust test.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { modelRegistry } from '@agiworkforce/model-registry';
import { describe, expect, it } from 'vitest';

import { resolveAutoRoute, routeDimensionsOf, type RoutingTrustMode } from '../auto';
import { evaluateRouteAccess, type RouteAccessPolicy } from '../model-policy';
import type { RoutingTaskType } from '../types';
import {
  DIRECT_ROUTE,
  OTHER_MODEL,
  OTHER_PINNED_OPERATOR,
  SOLE_PINNED,
  SOLE_PINNED_OPERATOR,
  routes as routeViews,
} from './route-access-subjects';

const FIXTURE_PATH = fileURLToPath(
  new URL('./fixtures/route-access-conformance.json', import.meta.url),
);

const NO_PROVIDER_LISTS = { allowedProviders: [], blockedProviders: [] } as const;

/** Each named policy exercises one dimension, so a drift names the rule that moved. */
const POLICIES: Readonly<Record<string, RouteAccessPolicy>> = {
  block_pinned_operators: {
    ...NO_PROVIDER_LISTS,
    allowedModels: [],
    blockedModels: [],
    inference: { blockedOperators: [SOLE_PINNED_OPERATOR, OTHER_PINNED_OPERATOR] },
  },
  allow_operators_first_party: {
    ...NO_PROVIDER_LISTS,
    allowedModels: [],
    blockedModels: [],
    inference: { allowedOperators: ['openai', 'anthropic', 'google', 'xai'] },
  },
  direct_only: {
    ...NO_PROVIDER_LISTS,
    allowedModels: [],
    blockedModels: [],
    inference: { allowedGateways: [] },
  },
  block_gateway_open_router: {
    ...NO_PROVIDER_LISTS,
    allowedModels: [],
    blockedModels: [],
    inference: { blockedGateways: ['open_router'] },
  },
  processing_us: {
    ...NO_PROVIDER_LISTS,
    allowedModels: [],
    blockedModels: [],
    inference: { processingLocations: ['us'] },
  },
  processing_global: {
    ...NO_PROVIDER_LISTS,
    allowedModels: [],
    blockedModels: [],
    inference: { processingLocations: ['global', 'us'] },
  },
  storage_us: {
    ...NO_PROVIDER_LISTS,
    allowedModels: [],
    blockedModels: [],
    inference: { storageLocations: ['us'] },
  },
  block_developer_except_one_model: {
    ...NO_PROVIDER_LISTS,
    allowedModels: [SOLE_PINNED.modelKey],
    blockedModels: [],
    inference: { blockedDevelopers: [SOLE_PINNED.developer!] },
  },
  allow_one_developer_block_one_model: {
    ...NO_PROVIDER_LISTS,
    allowedModels: [],
    blockedModels: [OTHER_MODEL],
    inference: { allowedDevelopers: [routeViews[DIRECT_ROUTE]!.developer!] },
  },
};

const TASK_TYPES: readonly RoutingTaskType[] = ['simple_chat', 'general', 'coding', 'reasoning'];
const TRUST_MODES: readonly RoutingTrustMode[] = ['managed_cloud', 'byok'];

interface ConformanceRegistryView {
  models: Record<string, unknown>;
  routes: Record<string, unknown>;
  policies: { auto: { aliases: Record<string, unknown> } };
}

const registry = modelRegistry as unknown as ConformanceRegistryView;
const aliases = Object.keys(registry.policies.auto.aliases).sort();
const modelKeys = Object.keys(registry.models).sort();
const routeIds = Object.keys(registry.routes).sort();
const managedModelKeys = modelKeys.filter((modelKey) =>
  Object.values(registry.routes).some((route) => {
    const view = route as { modelKey: string; trustModes: readonly string[] };
    return view.modelKey === modelKey && view.trustModes.includes('managed_cloud');
  }),
);

function encode(decision: ReturnType<typeof resolveAutoRoute>): string {
  if (decision.status === 'unavailable') return `unavailable;${decision.code}`;
  return [
    'selected',
    decision.modelKey,
    decision.routeId,
    decision.fallbacks.map((fallback) => fallback.routeId).join(','),
  ].join(';');
}

interface RouteAccessFixture {
  /** The explicit pick the Rust side checks is refused, not substituted, under block_pinned_operators. */
  solePinnedModel: string;
  policies: Record<string, RouteAccessPolicy>;
  evaluations: Record<string, string>;
  decisions: Record<string, string>;
}

function computeFixture(): RouteAccessFixture {
  const evaluations: Record<string, string> = {};
  const decisions: Record<string, string> = {};
  for (const [name, policy] of Object.entries(POLICIES)) {
    for (const routeId of routeIds) {
      const route = registry.routes[routeId] as { modelKey: string; provider: string };
      evaluations[`${name}|${routeId}`] = evaluateRouteAccess(policy, {
        provider: null,
        transportProvider: null,
        modelId: route.modelKey,
        route: routeDimensionsOf(routeId),
      }).code;
    }
    for (const trustMode of TRUST_MODES) {
      for (const taskType of TASK_TYPES) {
        for (const selection of aliases) {
          decisions[`${name}|${selection}|${taskType}|${trustMode}`] = encode(
            resolveAutoRoute({
              selection,
              taskType,
              subscriptionTier: 'max',
              trustMode,
              organizationPolicy: policy,
              enableTaskFamilyStage: false,
              enableCanary: false,
            }),
          );
        }
      }
      // Explicit picks on the managed path only, where the policy is enforced
      // server-side; BYOK keeps the Auto cases above.
      if (trustMode !== 'managed_cloud') continue;
      for (const modelKey of managedModelKeys) {
        decisions[`${name}|${modelKey}|general|${trustMode}`] = encode(
          resolveAutoRoute({
            selection: modelKey,
            taskType: 'general',
            subscriptionTier: 'max',
            trustMode,
            organizationPolicy: policy,
            enableTaskFamilyStage: false,
            enableCanary: false,
          }),
        );
      }
    }
  }
  return {
    solePinnedModel: SOLE_PINNED.modelKey,
    policies: { ...POLICIES },
    evaluations,
    decisions,
  };
}

describe('route-access conformance fixture', () => {
  if (process.env['AGI_UPDATE_ROUTING_CONFORMANCE'] === '1') {
    it('rewrites the fixture', () => {
      const fixture = computeFixture();
      writeFileSync(FIXTURE_PATH, `${JSON.stringify(fixture, null, 2)}\n`);
      expect(Object.keys(fixture.evaluations).length).toBeGreaterThan(0);
    });
    return;
  }

  it('matches the recorded decisions both resolvers must reach', () => {
    const recorded = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as RouteAccessFixture;
    expect(computeFixture()).toEqual(recorded);
  });

  it('records a refusal on every dimension it names', () => {
    const codes = new Set(Object.values(computeFixture().evaluations));
    for (const code of [
      'operator_blocked',
      'operator_not_allowed',
      'operator_unknown',
      'gateway_blocked',
      'gateway_not_allowed',
      'processing_location_not_allowed',
      'storage_location_not_allowed',
      'developer_blocked',
      'developer_not_allowed',
      'model_blocked',
      'allowed',
    ]) {
      expect(codes, code).toContain(code);
    }
  });
});
