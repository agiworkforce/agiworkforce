import { getPlanChatContext, type BillingPlanChatContext } from './billing-catalog';
import { getModelMetadataById, type ModelMetadata } from './model-catalog';

/** Kept back from every window for the estimator's error and the wire's framing. */
export const CONTEXT_RESERVE_TOKENS = 2_048;
export const MIN_CONTEXT_BUDGET_TOKENS = 1_024;

/**
 * Share of a long-context price threshold a `'stay-below'` plan may fill, in
 * estimated tokens. The shared estimator counts about 3.5 characters a token;
 * a local run on dense technical text (identifiers, paths, numbers) measured a
 * provider count 1.26 to 1.3 times the estimate, and the same text sized on
 * its own about 1.45 times. 0.7 keeps a provider count up to 1.4 times the
 * estimate under the threshold. Fitted to that one text: the drift warning in
 * the tool loop reports a turn that still passes the threshold, so this can be
 * recalibrated from production counts.
 */
export const LONG_CONTEXT_THRESHOLD_HEADROOM = 0.7;

/**
 * How much of a model's window is left for history once the reply and the
 * fixed reserve are set aside. The composer's pre-switch check and the server's
 * trim have to agree, so both read this.
 */
export function contextBudgetTokens(contextWindow: number, maxOutputTokens: number): number {
  const replyAllowance = Number.isFinite(maxOutputTokens) ? Math.max(0, maxOutputTokens) : 0;
  return Math.max(
    MIN_CONTEXT_BUDGET_TOKENS,
    contextWindow - replyAllowance - CONTEXT_RESERVE_TOKENS,
  );
}

/**
 * The input token count at which a model's price first rises, or null when its
 * price is flat. An `'exclusive'` boundary (the default) prices the threshold
 * itself at the base rate, so the last base-priced count is the threshold; an
 * `'inclusive'` one prices it at the higher rate, so it is one below.
 */
export function lowestLongContextPriceThreshold(
  model: Pick<ModelMetadata, 'inputTokenPricingTiers' | 'longContext'>,
): number | null {
  const tiers = Array.isArray(model.inputTokenPricingTiers)
    ? model.inputTokenPricingTiers
    : model.longContext
      ? [model.longContext]
      : [];
  let lowest: number | null = null;
  for (const tier of tiers) {
    if (!Number.isFinite(tier.thresholdTokens) || tier.thresholdTokens <= 0) continue;
    const lastBasePriced =
      tier.thresholdBoundary === 'inclusive' ? tier.thresholdTokens - 1 : tier.thresholdTokens;
    if (lowest === null || lastBasePriced < lowest) lowest = lastBasePriced;
  }
  return lowest;
}

export type ChatContextBound = 'model' | 'plan' | 'price-threshold';

export interface ChatContextBudget {
  /** The largest assembled input a turn may send, in estimated tokens. */
  budgetTokens: number;
  /** Which bound set `budgetTokens`; the plan wins a tie with the model. */
  limitedBy: ChatContextBound;
  whenFull: BillingPlanChatContext['whenFull'];
}

export interface ResolveChatContextBudgetInput {
  planTier: string | null | undefined;
  /** The concrete model routing picked, never an Auto id. */
  modelId: string;
  maxOutputTokens: number;
  /** Tool schemas sent with the turn; they count toward a price threshold, not the plan cap. */
  toolSchemaTokens?: number;
}

/**
 * The effective input budget for one plan and one concrete model: the smallest
 * of the model budget, the plan cap and, on a `'stay-below'` plan, the model's
 * lowest long-context price threshold less headroom and tool schemas. Null only
 * when nothing bounds the turn (no recorded window, no plan cap, no threshold),
 * which leaves the turn unsized as before.
 */
export function resolveChatContextBudget(
  input: ResolveChatContextBudgetInput,
): ChatContextBudget | null {
  const chatContext = getPlanChatContext(input.planTier);
  const metadata = getModelMetadataById(input.modelId);
  const candidates: Array<{ tokens: number; bound: ChatContextBound }> = [];

  const contextWindow = metadata?.contextWindow;
  if (contextWindow && contextWindow > 0) {
    candidates.push({
      tokens: contextBudgetTokens(contextWindow, input.maxOutputTokens),
      bound: 'model',
    });
  }
  if (typeof chatContext.maxInputTokens === 'number') {
    candidates.push({ tokens: chatContext.maxInputTokens, bound: 'plan' });
  }
  if (chatContext.longContextPricing === 'stay-below' && metadata) {
    const threshold = lowestLongContextPriceThreshold(metadata);
    if (threshold !== null) {
      const toolSchemaTokens = Math.max(0, input.toolSchemaTokens ?? 0);
      candidates.push({
        tokens: Math.max(
          MIN_CONTEXT_BUDGET_TOKENS,
          Math.floor(threshold * LONG_CONTEXT_THRESHOLD_HEADROOM) - toolSchemaTokens,
        ),
        bound: 'price-threshold',
      });
    }
  }

  let chosen: { tokens: number; bound: ChatContextBound } | null = null;
  for (const candidate of candidates) {
    if (
      chosen === null ||
      candidate.tokens < chosen.tokens ||
      (candidate.tokens === chosen.tokens && candidate.bound === 'plan')
    ) {
      chosen = candidate;
    }
  }
  if (!chosen) return null;
  return { budgetTokens: chosen.tokens, limitedBy: chosen.bound, whenFull: chatContext.whenFull };
}
