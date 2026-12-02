'use client';

import { formatCredits, nextRequestPaidInCredits } from '@agiworkforce/types';
import { useManagedUsageSummary } from '@/lib/hooks/useManagedUsageSummary';
import { estimateVideoCredits } from '@/lib/billing/credit-estimates';
import { cn } from '@shared/lib/utils';

export interface VideoCostEstimateProps {
  modelId: string;
  resolution: string;
  aspectRatio: string;
  durationSecs?: number;
  className?: string;
}

export function VideoCostEstimate({
  modelId,
  resolution,
  aspectRatio,
  durationSecs,
  className,
}: VideoCostEstimateProps) {
  const { usage } = useManagedUsageSummary();
  const estimate = estimateVideoCredits({ modelId, resolution, aspectRatio, durationSecs });
  // Only a video credits will pay for is priced in them: a plan's spending in
  // credits would state its allowance (owner decision 2026-12-02).
  if (estimate === null || !nextRequestPaidInCredits(usage)) return null;

  // A plan's remaining allowance is never sent in credits (owner decision
  // 2026-12-02), so the estimate is not compared with it; the server's own
  // admission refuses a video the account cannot cover.
  const amount = formatCredits(estimate, { maximumFractionDigits: estimate < 10 ? 1 : 0 });
  const detail = `This video is estimated at ${amount}. The final cost settles when it is delivered, and a failed video costs nothing.`;

  return (
    <span
      title={detail}
      aria-label={detail}
      role="note"
      data-testid="video-cost-estimate"
      className={cn('shrink-0 whitespace-nowrap text-xs', 'text-muted-foreground', className)}
    >
      {`About ${amount}`}
    </span>
  );
}
