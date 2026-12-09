/**
 * A task's preferred slots and the tier's fallback slot are preferences. When
 * the account cannot use any of them, Auto walks the rest of the tier's ladder
 * instead of refusing the turn with a catalog id. Reproduced 2026-12-09 from a
 * Chrome extension follow-up classified as reasoning on an account whose model
 * list held neither the reasoning slot holders nor the tier fallback.
 */
import { modelRegistry } from '@agiworkforce/model-registry';
import { describe, expect, it } from 'vitest';

import { resolveAutoRoute, type AutoRoutingRequest } from '../auto';
import { describeUnavailableAutoRoute } from '../unavailable-route-message';

interface RegistryView {
  models: Record<string, unknown>;
  policies: {
    auto: {
      fallbackSlot: string;
      autoProfileByTask: Record<string, string>;
      tierAllowedSlots: Record<string, readonly string[]>;
      slots: Record<string, { modelKey: string }>;
      tasks: Record<string, { preferredSlots: Record<string, readonly string[]> }>;
    };
  };
}

const registry = modelRegistry as unknown as RegistryView;
const policy = registry.policies.auto;
const TIER = 'max';
const TASK = 'reasoning' as const;
const CHAT_RUNTIME_PROFILE = 'chrome/managed-chat';

/** Every model the short ladder (task slots at Auto's profile, then the fallback slot) offers. */
function shortLadderModels(): ReadonlySet<string> {
  const profile = policy.autoProfileByTask[TASK]!;
  const allowed = new Set(policy.tierAllowedSlots[TIER] ?? []);
  return new Set(
    [...(policy.tasks[TASK]!.preferredSlots[profile] ?? []), policy.fallbackSlot]
      .filter((slotId) => allowed.has(slotId))
      .map((slotId) => policy.slots[slotId]!.modelKey),
  );
}

const unusable = shortLadderModels();
const accountModels = new Set(Object.keys(registry.models).filter((key) => !unusable.has(key)));

function request(overrides: Partial<AutoRoutingRequest>): AutoRoutingRequest {
  return {
    selection: 'auto',
    taskType: TASK,
    subscriptionTier: TIER,
    trustMode: 'managed_cloud',
    runtimeProfileId: CHAT_RUNTIME_PROFILE,
    enableTaskFamilyStage: false,
    enableCanary: false,
    ...overrides,
  };
}

function expectRouteOffTheShortLadder(decision: ReturnType<typeof resolveAutoRoute>): void {
  expect(decision.status).toBe('selected');
  if (decision.status !== 'selected') return;
  expect(unusable.has(decision.modelKey)).toBe(false);
  expect(decision.reason).toBe('fallback_slot');
}

describe('Auto when the preferred models cannot be used', () => {
  it('has a short ladder to exhaust', () => {
    expect(unusable.size).toBeGreaterThan(0);
  });

  it('routes past preferred models missing from the account model list', () => {
    expectRouteOffTheShortLadder(resolveAutoRoute(request({ admittedModelKeys: accountModels })));
  });

  it('routes past preferred models a workspace policy blocks', () => {
    expectRouteOffTheShortLadder(
      resolveAutoRoute(
        request({
          organizationPolicy: {
            allowedProviders: [],
            blockedProviders: [],
            allowedModels: [],
            blockedModels: [...unusable],
          },
        }),
      ),
    );
  });

  it('routes past preferred slot holders that are retired', () => {
    expectRouteOffTheShortLadder(resolveAutoRoute(request({ retiredModelKeys: unusable })));
  });

  it('routes past preferred slot holders an operator switched off', () => {
    expectRouteOffTheShortLadder(
      resolveAutoRoute(
        request({
          switchedOff: { modelKeys: unusable, routeIds: new Set(), providers: new Set() },
        }),
      ),
    );
  });

  it('refuses in plain words, without a model id, when nothing qualifies', () => {
    const decision = resolveAutoRoute(request({ admittedModelKeys: new Set() }));
    expect(decision.status).toBe('unavailable');
    if (decision.status !== 'unavailable') return;
    expect(decision.code).toBe('no_eligible_route');
    const message = describeUnavailableAutoRoute(decision);
    expect(message.length).toBeGreaterThan(0);
    for (const modelKey of Object.keys(registry.models)) {
      expect(message).not.toContain(modelKey);
    }
  });
});

describe('describeUnavailableAutoRoute', () => {
  it('names a missing capability in words', () => {
    expect(
      describeUnavailableAutoRoute({
        code: 'no_eligible_route',
        reasons: ['harness example/adapter feature computerUse is undeclared'],
      }),
    ).toBe('No model available to your account supports computer use for this request right now.');
  });

  it('never repeats a diagnostic reason', () => {
    const reasons = ['model example-model is not available for this account'];
    for (const code of [
      'no_eligible_route',
      'explicit_model_ineligible',
      'unknown_selection',
      'model_not_available_in_region',
    ] as const) {
      expect(describeUnavailableAutoRoute({ code, reasons })).not.toContain('example-model');
    }
  });
});
