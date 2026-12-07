import { describe, expect, it } from 'vitest';
import { modelRegistry } from '@agiworkforce/model-registry';
import { getRoutingSlotModel } from '@agiworkforce/types';
import { resolveAutoRoute, type AutoRoutingRequest } from '../auto';
import type { RoutingRuntimeState } from '../runtime-state';

// The two models Auto may use on Free: the tier's own workhorse, and the
// alternate it falls to. A plan may let each hold a different amount of chat.
const LARGER = getRoutingSlotModel('free_workhorse');
const SMALLER = getRoutingSlotModel('fast_anthropic');
const BUDGETS = { [LARGER]: 115_000, [SMALLER]: 60_000 };

const FREE_AUTO: AutoRoutingRequest = {
  selection: 'auto',
  taskType: 'simple_chat',
  previousTaskType: 'simple_chat',
  subscriptionTier: 'free',
  trustMode: 'managed_cloud',
};

function providersServing(modelKey: string): string[] {
  const providers = new Set<string>();
  for (const route of Object.values(modelRegistry.routes)) {
    if (route.modelKey === modelKey) providers.add(route.provider);
  }
  return [...providers];
}

function parkedProviders(providers: readonly string[]): RoutingRuntimeState {
  return {
    routeHealth: {},
    providerHealth: Object.fromEntries(
      providers.map((provider) => [
        provider,
        { available: false, reason: 'circuit_open' as const },
      ]),
    ),
    quotaPools: {},
    freeEligibility: {},
    capturedAtMs: 0,
  };
}

function selectedModel(request: AutoRoutingRequest): string | null {
  const decision = resolveAutoRoute(request);
  return decision.status === 'selected' ? decision.modelKey : null;
}

describe('Auto and a per-model input budget', () => {
  it('has two distinct Free models to choose between', () => {
    expect(LARGER).not.toBe(SMALLER);
  });

  it('keeps a continuing chat on its current model while the chat fits it', () => {
    const request = { ...FREE_AUTO, currentModelKey: SMALLER, estimatedInputTokens: 40_000 };
    expect(selectedModel(request)).toBe(SMALLER);
    expect(selectedModel({ ...request, inputBudgetTokensByModel: BUDGETS })).toBe(SMALLER);
  });

  it('moves a chat off a model it has outgrown to one that still fits', () => {
    const request = { ...FREE_AUTO, currentModelKey: SMALLER, estimatedInputTokens: 90_000 };
    // Without the budget the chat stays where it is, and that model refuses it as full.
    expect(selectedModel(request)).toBe(SMALLER);
    expect(selectedModel({ ...request, inputBudgetTokensByModel: BUDGETS })).toBe(LARGER);
  });

  it('keeps Free Auto on its workhorse through an outage of it, with or without the budget', () => {
    // The policy gives Free Auto one workhorse; the alternate is reached only by a chat already
    // on it. So an outage never moves a long chat to the smaller budget, and the budget does not
    // change that.
    const request: AutoRoutingRequest = {
      ...FREE_AUTO,
      currentModelKey: LARGER,
      estimatedInputTokens: 90_000,
      runtimeState: parkedProviders(providersServing(LARGER)),
    };
    expect(selectedModel(request)).toBe(LARGER);
    expect(selectedModel({ ...request, inputBudgetTokensByModel: BUDGETS })).toBe(LARGER);
  });

  it('keeps Free Auto on its workhorse across a task change, with or without the budget', () => {
    for (const taskType of ['simple_chat', 'coding', 'research'] as const) {
      const request: AutoRoutingRequest = {
        ...FREE_AUTO,
        taskType,
        currentModelKey: LARGER,
        estimatedInputTokens: 90_000,
      };
      expect(selectedModel(request), taskType).toBe(LARGER);
      expect(selectedModel({ ...request, inputBudgetTokensByModel: BUDGETS }), taskType).toBe(
        LARGER,
      );
    }
  });

  it('routes as if unbounded when no model still fits, so the caller can refuse the chat as full', () => {
    const request = { ...FREE_AUTO, currentModelKey: LARGER, estimatedInputTokens: 200_000 };
    const unbounded = selectedModel(request);
    expect(unbounded).not.toBeNull();
    expect(selectedModel({ ...request, inputBudgetTokensByModel: BUDGETS })).toBe(unbounded);
  });

  it('leaves a model the budgets do not name bounded only by its own window', () => {
    const request = { ...FREE_AUTO, currentModelKey: SMALLER, estimatedInputTokens: 90_000 };
    expect(selectedModel({ ...request, inputBudgetTokensByModel: {} })).toBe(SMALLER);
    expect(selectedModel({ ...request, inputBudgetTokensByModel: null })).toBe(SMALLER);
  });
});
