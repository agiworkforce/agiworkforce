import { describe, expect, it } from 'vitest';

import {
  BILLING_PLAN_PRODUCT_LIMITS,
  CONTEXT_WINDOW_FULL_CODE,
  chatContextUpgradeAvailable,
  classifyManagedQuotaErrorCode,
  getPlanChatContext,
  isContextWindowFullCode,
  largestPlanChatContextCap,
  type BillingPlanTier,
} from '../billing-catalog';
import {
  contextBudgetTokens,
  LONG_CONTEXT_THRESHOLD_HEADROOM,
  lowestLongContextPriceThreshold,
  MIN_CONTEXT_BUDGET_TOKENS,
  offerNewChatAtTokens,
  planRoutingInputBudgets,
  resolveChatContextBudget,
  ROUTING_INPUT_BUDGET_SHARE,
} from '../chat-context-budget';
import {
  canAccessModelForSubscriptionTier,
  getAllowedModelsForTier,
  getModelMetadataById,
  getPlanContextWindowTokens,
  getRoutingSlotModel,
} from '../model-catalog';

const PLANS = Object.keys(BILLING_PLAN_PRODUCT_LIMITS) as BillingPlanTier[];
const ROSTER = [
  ...new Set([
    ...getAllowedModelsForTier('economy'),
    ...getAllowedModelsForTier('premium_additions'),
    ...getAllowedModelsForTier('flagship_additions'),
  ]),
];
const MAX_OUTPUT = 8_192;
const TOOL_SCHEMA_TOKENS = 3_000;

function reachable(plan: BillingPlanTier): string[] {
  return ROSTER.filter((modelId) => canAccessModelForSubscriptionTier(modelId, plan));
}

describe('plan chat context', () => {
  it('gives every plan a cap, a pricing rule and a full-chat rule', () => {
    for (const plan of PLANS) {
      const { chatContext } = BILLING_PLAN_PRODUCT_LIMITS[plan];
      expect(chatContext, plan).toBeDefined();
      expect(['stay-below', 'metered']).toContain(chatContext.longContextPricing);
      expect(['new-chat', 'compact']).toContain(chatContext.whenFull);
    }
  });

  it('refuses a full chat only on Free; every paid plan compacts', () => {
    expect(getPlanChatContext('free').whenFull).toBe('new-chat');
    for (const plan of PLANS.filter((candidate) => candidate !== 'free')) {
      expect(getPlanChatContext(plan).whenFull, plan).toBe('compact');
    }
  });

  it('caps an unknown plan as strictly as Free', () => {
    expect(getPlanChatContext('not-a-plan')).toEqual(getPlanChatContext('free'));
    expect(getPlanChatContext(null)).toEqual(getPlanChatContext('free'));
  });

  it('grows the cap with each self-serve plan', () => {
    const caps = (['free', 'basic', 'premium'] as const).map(
      (plan) => getPlanChatContext(plan).maxInputTokens as number,
    );
    expect(caps[0]).toBeLessThan(caps[1]!);
    expect(caps[1]).toBeLessThan(caps[2]!);
    expect(getPlanChatContext('max').maxInputTokens).toBe('model-window');
  });
});

describe('resolveChatContextBudget', () => {
  it('never exceeds the model budget, the plan cap or a stay-below threshold (every plan, every reachable model)', () => {
    let checked = 0;
    for (const plan of PLANS) {
      const chatContext = getPlanChatContext(plan);
      for (const modelId of reachable(plan)) {
        const metadata = getModelMetadataById(modelId);
        const budget = resolveChatContextBudget({
          planTier: plan,
          modelId,
          maxOutputTokens: MAX_OUTPUT,
          toolSchemaTokens: TOOL_SCHEMA_TOKENS,
        });
        if (!budget) continue;
        checked += 1;
        expect(budget.whenFull).toBe(chatContext.whenFull);
        if (metadata?.contextWindow) {
          expect(budget.budgetTokens).toBeLessThanOrEqual(
            contextBudgetTokens(metadata.contextWindow, MAX_OUTPUT),
          );
        }
        const threshold = metadata ? lowestLongContextPriceThreshold(metadata) : null;
        const followsStep =
          chatContext.longContextPricing === 'stay-below' &&
          threshold !== null &&
          chatContext.priceStepMaxInputTokens !== undefined;
        const planCap = followsStep
          ? chatContext.priceStepMaxInputTokens
          : chatContext.maxInputTokens;
        if (typeof planCap === 'number') {
          expect(budget.budgetTokens).toBeLessThanOrEqual(planCap);
        }
        if (chatContext.longContextPricing === 'stay-below' && threshold !== null) {
          expect(budget.budgetTokens).toBeLessThanOrEqual(
            Math.max(
              MIN_CONTEXT_BUDGET_TOKENS,
              Math.floor(threshold * LONG_CONTEXT_THRESHOLD_HEADROOM) - TOOL_SCHEMA_TOKENS,
            ),
          );
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  const priceStepOf = (modelId: string): number | null => {
    const metadata = getModelMetadataById(modelId);
    return metadata ? lowestLongContextPriceThreshold(metadata) : null;
  };

  it('keeps the flat cap on Free for a model with no price step', () => {
    const modelId = reachable('free').find(
      (id) => priceStepOf(id) === null && (getModelMetadataById(id)?.contextWindow ?? 0) > 64_000,
    );
    expect(modelId).toBeDefined();
    const budget = resolveChatContextBudget({
      planTier: 'free',
      modelId: modelId!,
      maxOutputTokens: MAX_OUTPUT,
    });
    expect(budget).toMatchObject({ budgetTokens: 32_000, limitedBy: 'plan', whenFull: 'new-chat' });
  });

  it('follows the price step on Free for a model that has one', () => {
    const stepped = reachable('free').filter((id) => priceStepOf(id) !== null);
    expect(stepped.length).toBeGreaterThan(0);
    const ceiling = getPlanChatContext('free').priceStepMaxInputTokens!;
    for (const modelId of stepped) {
      const belowStep = Math.floor(priceStepOf(modelId)! * LONG_CONTEXT_THRESHOLD_HEADROOM);
      const budget = resolveChatContextBudget({
        planTier: 'free',
        modelId,
        maxOutputTokens: MAX_OUTPUT,
      });
      expect(budget?.budgetTokens, modelId).toBe(Math.min(belowStep, ceiling));
      expect(budget?.limitedBy, modelId).toBe(belowStep < ceiling ? 'price-threshold' : 'plan');
      expect(budget?.budgetTokens, modelId).toBeGreaterThan(32_000);
    }
    // Both bounds are exercised: a step under the ceiling and one over it.
    const steps = stepped.map((id) =>
      Math.floor(priceStepOf(id)! * LONG_CONTEXT_THRESHOLD_HEADROOM),
    );
    expect(steps.some((step) => step < ceiling)).toBe(true);
    expect(steps.some((step) => step > ceiling)).toBe(true);
  });

  it('never gives Free a longer chat than Basic on the same model', () => {
    for (const modelId of reachable('free')) {
      const sized = (planTier: string) =>
        resolveChatContextBudget({
          planTier,
          modelId,
          maxOutputTokens: MAX_OUTPUT,
          toolSchemaTokens: TOOL_SCHEMA_TOKENS,
        })!.budgetTokens;
      expect(sized('free'), modelId).toBeLessThanOrEqual(sized('basic'));
    }
  });

  it('offers a new chat at four fifths of the budget on Free, and on no paid plan', () => {
    for (const modelId of reachable('free')) {
      const budget = resolveChatContextBudget({
        planTier: 'free',
        modelId,
        maxOutputTokens: MAX_OUTPUT,
      })!;
      expect(offerNewChatAtTokens(budget), modelId).toBe(Math.floor(budget.budgetTokens * 0.8));
      // A caller that lowers the budget keeps the proportion.
      expect(offerNewChatAtTokens({ ...budget, budgetTokens: 10_000 })).toBe(8_000);
    }
    for (const plan of PLANS.filter((candidate) => candidate !== 'free')) {
      expect(getPlanChatContext(plan).offerNewChatAtShare, plan).toBeUndefined();
      for (const modelId of reachable(plan).slice(0, 3)) {
        const budget = resolveChatContextBudget({
          planTier: plan,
          modelId,
          maxOutputTokens: MAX_OUTPUT,
        });
        if (budget) expect(offerNewChatAtTokens(budget), `${plan} ${modelId}`).toBeNull();
      }
    }
  });

  it('ignores an offer share that is not a proper fraction', () => {
    const base = { budgetTokens: 10_000, whenFull: 'new-chat' as const };
    expect(offerNewChatAtTokens(base)).toBeNull();
    expect(offerNewChatAtTokens({ ...base, offerNewChatAtShare: 0 })).toBeNull();
    expect(offerNewChatAtTokens({ ...base, offerNewChatAtShare: 1 })).toBeNull();
    expect(offerNewChatAtTokens({ ...base, offerNewChatAtShare: Number.NaN })).toBeNull();
    expect(
      offerNewChatAtTokens({ budgetTokens: 10_000, whenFull: 'compact', offerNewChatAtShare: 0.8 }),
    ).toBeNull();
  });

  it('is bound by the model on a model-window plan', () => {
    const modelId = reachable('max').find((id) => {
      const metadata = getModelMetadataById(id);
      return Boolean(metadata?.contextWindow);
    });
    expect(modelId).toBeDefined();
    const window = getModelMetadataById(modelId!)!.contextWindow!;
    expect(
      resolveChatContextBudget({ planTier: 'max', modelId: modelId!, maxOutputTokens: MAX_OUTPUT }),
    ).toEqual({
      budgetTokens: contextBudgetTokens(window, MAX_OUTPUT),
      limitedBy: 'model',
      whenFull: 'compact',
    });
  });

  it('stays under the lowest price threshold on a stay-below plan and crosses it on a metered one', () => {
    const plan = (['premium', 'basic', 'free'] as const).find((candidate) =>
      reachable(candidate).some((id) => {
        const metadata = getModelMetadataById(id);
        const threshold = metadata ? lowestLongContextPriceThreshold(metadata) : null;
        const cap = getPlanChatContext(candidate).maxInputTokens as number;
        return threshold !== null && threshold * LONG_CONTEXT_THRESHOLD_HEADROOM < cap;
      }),
    );
    // The catalog check behind E38 found such a model on Basic and Premium.
    expect(plan).toBeDefined();
    const modelId = reachable(plan!).find((id) => {
      const metadata = getModelMetadataById(id);
      const threshold = metadata ? lowestLongContextPriceThreshold(metadata) : null;
      return (
        threshold !== null &&
        threshold * LONG_CONTEXT_THRESHOLD_HEADROOM <
          (getPlanChatContext(plan!).maxInputTokens as number)
      );
    })!;
    const threshold = lowestLongContextPriceThreshold(getModelMetadataById(modelId)!)!;
    const budget = resolveChatContextBudget({
      planTier: plan,
      modelId,
      maxOutputTokens: MAX_OUTPUT,
      toolSchemaTokens: TOOL_SCHEMA_TOKENS,
    })!;
    expect(budget.limitedBy).toBe('price-threshold');
    expect(budget.budgetTokens + TOOL_SCHEMA_TOKENS).toBeLessThan(threshold);
  });

  it('keeps a provider count 1.4 times the estimate under the price threshold', () => {
    // A local run on dense technical text measured the provider at 1.26 to 1.3
    // times the estimate (113.1K counted against a 90K budget); the headroom
    // must cover that and a margin.
    let checked = 0;
    for (const plan of ['basic', 'premium'] as const) {
      for (const modelId of reachable(plan)) {
        const metadata = getModelMetadataById(modelId);
        const threshold = metadata ? lowestLongContextPriceThreshold(metadata) : null;
        if (threshold === null) continue;
        const budget = resolveChatContextBudget({
          planTier: plan,
          modelId,
          maxOutputTokens: MAX_OUTPUT,
        });
        if (!budget || budget.limitedBy !== 'price-threshold') continue;
        checked += 1;
        expect(budget.budgetTokens * 1.4).toBeLessThanOrEqual(threshold);
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('returns null only when nothing bounds the turn', () => {
    expect(
      resolveChatContextBudget({ planTier: 'max', modelId: 'no-such-model', maxOutputTokens: 0 }),
    ).toBeNull();
    expect(
      resolveChatContextBudget({ planTier: 'free', modelId: 'no-such-model', maxOutputTokens: 0 }),
    ).toMatchObject({ budgetTokens: 32_000, limitedBy: 'plan' });
  });
});

describe('lowestLongContextPriceThreshold', () => {
  it('reads the lowest tier and honours an inclusive boundary', () => {
    expect(lowestLongContextPriceThreshold({})).toBeNull();
    expect(
      lowestLongContextPriceThreshold({
        inputTokenPricingTiers: [
          { thresholdTokens: 272_000, inputCost: 2, outputCost: 2 },
          { thresholdTokens: 200_000, thresholdBoundary: 'inclusive', inputCost: 2, outputCost: 2 },
        ],
      }),
    ).toBe(199_999);
    expect(
      lowestLongContextPriceThreshold({
        longContext: { thresholdTokens: 100_000, inputCost: 2, outputCost: 2 },
      }),
    ).toBe(100_000);
  });
});

describe('context_window_full', () => {
  it('is its own code and never a managed quota block, so clients do not render a paywall', () => {
    expect(isContextWindowFullCode(CONTEXT_WINDOW_FULL_CODE)).toBe(true);
    expect(isContextWindowFullCode(' Context_Window_Full ')).toBe(true);
    expect(isContextWindowFullCode('message_too_long')).toBe(false);
    expect(classifyManagedQuotaErrorCode(CONTEXT_WINDOW_FULL_CODE)).toBeNull();
  });
});

describe('getPlanContextWindowTokens', () => {
  it('states no more than the plan cap', () => {
    // Free's largest chat is on a model with a price step, held to Basic's cap.
    expect(getPlanContextWindowTokens('free')).toBe(128_000);
    expect(getPlanContextWindowTokens('free')).toBeLessThanOrEqual(
      getPlanContextWindowTokens('basic')!,
    );
    expect(getPlanContextWindowTokens('basic')).toBeLessThanOrEqual(128_000);
    expect(getPlanContextWindowTokens('premium')).toBeLessThanOrEqual(256_000);
  });

  it('still offers Upgrade on Free, where a higher plan holds a longer chat', () => {
    expect(largestPlanChatContextCap(getPlanChatContext('free'))).toBe(128_000);
    expect(chatContextUpgradeAvailable('free')).toBe(true);
  });
});

describe('planRoutingInputBudgets', () => {
  it('gives Auto a budget for each model Free can reach, short of the chat budget', () => {
    const budgets = planRoutingInputBudgets('free');
    expect(budgets).not.toBeNull();
    for (const modelId of reachable('free')) {
      const budget = resolveChatContextBudget({
        planTier: 'free',
        modelId,
        maxOutputTokens: getModelMetadataById(modelId)?.maxOutputTokens ?? 0,
      })!;
      expect(budgets?.[modelId], modelId).toBe(
        Math.floor(budget.budgetTokens * ROUTING_INPUT_BUDGET_SHARE),
      );
      expect(budgets![modelId]!).toBeLessThan(budget.budgetTokens);
    }
  });

  it('is keyed the way the router names the two models Auto uses on Free', () => {
    const budgets = planRoutingInputBudgets('free')!;
    const workhorse = budgets[getRoutingSlotModel('free_workhorse')];
    const alternate = budgets[getRoutingSlotModel('fast_anthropic')];
    expect(workhorse).toBeGreaterThan(0);
    expect(alternate).toBeGreaterThan(0);
    // They differ, which is why Auto has to know them.
    expect(workhorse).not.toBe(alternate);
  });

  it('gives a plan that summarises in place no budgets, and a caller with no plan none', () => {
    for (const plan of PLANS.filter((candidate) => candidate !== 'free')) {
      expect(planRoutingInputBudgets(plan), plan).toBeNull();
    }
    expect(planRoutingInputBudgets(null)).toBeNull();
  });
});
