'use client';

import { formatCredits } from '@agiworkforce/types';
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
  // the account cannot cover.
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
        The cost is metered as the research runs.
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
