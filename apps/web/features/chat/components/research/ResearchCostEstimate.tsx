'use client';

import { formatCredits } from '@agiworkforce/types';
import { estimateResearchCredits, roundedCredits } from '@/lib/billing/credit-estimates';
import { spendableCreditsNow, useManagedUsageSummary } from '@/lib/hooks/useManagedUsageSummary';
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
  available: number | null;
  affordable: boolean;
}

function credits(value: number): string {
  return formatCredits(value, { maximumFractionDigits: 0 });
}

export function useResearchCostOutlook({
  modelId,
  rounds,
  searches,
}: Omit<ResearchCostEstimateProps, 'className'>): ResearchCostOutlook {
  const { usage } = useManagedUsageSummary();
  const estimate =
    modelId && rounds && searches !== undefined
      ? estimateResearchCredits({ modelId, rounds, searches })
      : null;
  const available = spendableCreditsNow(usage);
  const typical = estimate ? roundedCredits(estimate.typical) : null;
  return {
    typical,
    ceiling: estimate ? roundedCredits(estimate.total) : null,
    available,
    affordable: available === null || typical === null || typical <= available,
  };
}

export function ResearchCostEstimate({ className, ...input }: ResearchCostEstimateProps) {
  const { typical, ceiling, available, affordable } = useResearchCostOutlook(input);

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
      className={cn(
        'text-sm',
        affordable ? 'text-[var(--chat-text-secondary)]' : 'text-warning-text',
        className,
      )}
      data-testid="research-cost-estimate"
    >
      {affordable
        ? `Usually about ${credits(typical)}, at most ${credits(ceiling)}.`
        : `Usually about ${credits(typical)}, and you have ${credits(available ?? 0)} left.`}
    </p>
  );
}
