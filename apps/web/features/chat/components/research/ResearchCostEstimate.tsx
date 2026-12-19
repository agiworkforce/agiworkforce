'use client';

import { formatCredits, isAutoModeModelId, nextRequestPaidInCredits } from '@agiworkforce/types';
import { useManagedUsageSummary } from '@/lib/hooks/useManagedUsageSummary';
import { estimateResearchCredits, roundedCredits } from '@/lib/billing/credit-estimates';
import { cn } from '@shared/lib/utils';

export interface ResearchCostEstimateProps {
  modelId: string | null | undefined;
  rounds: number | undefined;
  searches: number | undefined;
  className?: string;
}

export interface ResearchCostOutlook {
  typical: number | null;
  ceiling: number | null;
}

/**
 * The model a research run is priced on. Auto is not a model: the routing owner
 * resolves it on the server, and the reply that carries the run records the
 * model it served. That model prices the run; the picker's choice only when it
 * names a concrete model; otherwise there is no honest single price.
 */
export function researchEstimateModelId(
  servedModelId: string | null | undefined,
  selectedModelId: string | null | undefined,
): string | null {
  if (servedModelId && !isAutoModeModelId(servedModelId)) return servedModelId;
  if (selectedModelId && !isAutoModeModelId(selectedModelId)) return selectedModelId;
  return null;
}

function credits(value: number): string {
  return formatCredits(value, { maximumFractionDigits: 0 });
}

export function useResearchCostOutlook({
  modelId,
  rounds,
  searches,
}: Omit<ResearchCostEstimateProps, 'className'>): ResearchCostOutlook {
  const estimate =
    modelId && rounds && searches !== undefined
      ? estimateResearchCredits({ modelId, rounds, searches })
      : null;
  // A plan's remaining allowance is never sent in credits (owner decision
  // 2026-12-02), so the run is not gated on it here; the server refuses a run
  // the account cannot cover. Only a run credits will pay for is priced in them.
  const { usage } = useManagedUsageSummary();
  if (!nextRequestPaidInCredits(usage)) return { typical: null, ceiling: null };
  return {
    typical: estimate ? roundedCredits(estimate.typical) : null,
    ceiling: estimate ? roundedCredits(estimate.total) : null,
  };
}

export function ResearchCostEstimate({ className, ...input }: ResearchCostEstimateProps) {
  const { typical, ceiling } = useResearchCostOutlook(input);

  if (typical === null || ceiling === null) {
    return (
      <p
        className={cn('text-sm text-[var(--chat-text-secondary)]', className)}
        data-testid="research-cost-estimate"
      >
        The cost is metered as the research runs and counts toward your usage.
      </p>
    );
  }

  return (
    <p
      className={cn('text-sm text-[var(--chat-text-secondary)]', className)}
      data-testid="research-cost-estimate"
    >
      {`Usually about ${credits(typical)}, at most ${credits(ceiling)}.`}
    </p>
  );
}
