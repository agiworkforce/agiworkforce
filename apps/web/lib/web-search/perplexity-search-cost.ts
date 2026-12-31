import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { chargeMicrousdForProviderCost, resolveFeatureRate } from '@agiworkforce/types';

import type { UsageAttribution } from '@/lib/billing/usage-attribution';
import { logger } from '@/lib/logger';
import { settleSearchCall, type SearchAdmission } from '@/lib/web-search/search-budget';
import type { WebSearchMode } from '@/lib/web-search/web-search-modes';

export const PERPLEXITY_SEARCH_FEATURE = 'web_search_perplexity';
const PERPLEXITY_SEARCH_TOOL_NAME = 'perplexity_search';
export const PERPLEXITY_SEARCH_PROVIDER_ID = 'perplexity';
const PERPLEXITY_COST_SOURCE_PREFIX = 'perplexity_search';

/**
 * What one search counts as against a person's plan or credits: the standard search rate,
 * whichever way the platform buys it. A cheaper mode lowers what we pay
 * (`searchModeMicrousdPerCall`), never what a search counts as (D-2026-12-31-02).
 */
export function perplexitySearchMicrousdPerCall(): number {
  const rate = resolveFeatureRate(PERPLEXITY_SEARCH_FEATURE);
  if (rate.overrideInvalid) {
    logger.error(
      { env: rate.overrideEnv },
      '[web-search] invalid Perplexity unit price override; falling back to the published rate',
    );
  }
  return rate.providerCogsMicrousd ?? 0;
}

/** What the provider bills for one successful call bought this way. */
export function searchModeMicrousdPerCall(mode: WebSearchMode): number {
  return mode.rateCardFeature === PERPLEXITY_SEARCH_FEATURE
    ? perplexitySearchMicrousdPerCall()
    : (resolveFeatureRate(mode.rateCardFeature).providerCogsMicrousd ?? 0);
}

export function perplexitySearchChargeMicrousd(): number {
  return chargeMicrousdForProviderCost(perplexitySearchMicrousdPerCall());
}

export interface PerplexitySearchSettlement {
  userId: string;
  organizationId?: string | null;
  admission: SearchAdmission;
  /** How the call was bought, which is the rate it is recorded at. */
  mode: WebSearchMode;
  billableCalls: number;
  answered: boolean;
  turnRef: string;
  /** The tool call's id: unique within the turn and the same on every retry of that call. */
  callRef: string;
  /** The turn was stopped by the time the call settled. */
  stopped?: boolean;
  surface?: string | null;
  attribution?: UsageAttribution;
  db: DatabaseAdapter;
}

export function settlePerplexitySearchCall(input: PerplexitySearchSettlement): Promise<void> {
  const calls =
    Number.isFinite(input.billableCalls) && input.billableCalls > 0 ? input.billableCalls : 0;
  return settleSearchCall({
    userId: input.userId,
    organizationId: input.organizationId ?? null,
    admission: input.admission,
    feature: input.mode.rateCardFeature,
    provider: PERPLEXITY_SEARCH_PROVIDER_ID,
    tool: PERPLEXITY_SEARCH_TOOL_NAME,
    calls,
    providerCostMicrousd: calls * searchModeMicrousdPerCall(input.mode),
    charged: input.answered,
    delivered: input.answered,
    ...(input.stopped === true ? { stopped: true } : {}),
    costRef: `${PERPLEXITY_COST_SOURCE_PREFIX}:${input.turnRef}:${input.callRef}`,
    taskRef: input.turnRef,
    surface: input.surface ?? null,
    ...(input.attribution ? { attribution: input.attribution } : {}),
    db: input.db,
  });
}
