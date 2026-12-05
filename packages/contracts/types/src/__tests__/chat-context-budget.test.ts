import { describe, expect, it } from 'vitest';

import {
  BILLING_PLAN_PRODUCT_LIMITS,
  CONTEXT_WINDOW_FULL_CODE,
  classifyManagedQuotaErrorCode,
  getPlanChatContext,
  isContextWindowFullCode,
  type BillingPlanTier,
} from '../billing-catalog';
import {
  contextBudgetTokens,
  LONG_CONTEXT_THRESHOLD_HEADROOM,
  lowestLongContextPriceThreshold,
  MIN_CONTEXT_BUDGET_TOKENS,
  resolveChatContextBudget,
} from '../chat-context-budget';
import {
  canAccessModelForSubscriptionTier,
  getAllowedModelsForTier,
  getModelMetadataById,
  getPlanContextWindowTokens,
} from '../model-catalog';

const PLANS = Object.keys(BILLING_PLAN_PRODUCT_LIMITS) as BillingPlanTier[];
const ROSTER = [
  ...new Set([
    ...getAllowedModelsForTier('economy'),
    ...getAllowedModelsForTier('pro_additions'),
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
    const caps = (['free', 'basic', 'pro'] as const).map(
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
        if (typeof chatContext.maxInputTokens === 'number') {
          expect(budget.budgetTokens).toBeLessThanOrEqual(chatContext.maxInputTokens);
        }
        const threshold = metadata ? lowestLongContextPriceThreshold(metadata) : null;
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

  it('is bound by the plan on Free for a model with a larger window', () => {
    const modelId = reachable('free').find(
      (id) => (getModelMetadataById(id)?.contextWindow ?? 0) > 64_000,
    );
    expect(modelId).toBeDefined();
    const budget = resolveChatContextBudget({
      planTier: 'free',
      modelId: modelId!,
      maxOutputTokens: MAX_OUTPUT,
    });
    expect(budget).toMatchObject({ budgetTokens: 32_000, limitedBy: 'plan', whenFull: 'new-chat' });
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
    const plan = (['pro', 'basic', 'free'] as const).find((candidate) =>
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
    for (const plan of ['basic', 'pro'] as const) {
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
    expect(getPlanContextWindowTokens('free')).toBeLessThanOrEqual(32_000);
    expect(getPlanContextWindowTokens('basic')).toBeLessThanOrEqual(128_000);
    expect(getPlanContextWindowTokens('pro')).toBeLessThanOrEqual(256_000);
  });
});
