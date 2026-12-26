import { Badge } from '@agiworkforce/ui';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@agiworkforce/ui';
import { formatCreditAmount, formatPlanShare } from '@agiworkforce/types';
import { getModelPresentationLabel } from '@agiworkforce/unified-chat';
import { Zap, TrendingUp } from 'lucide-react';
import { cn } from '@shared/lib/utils';
import {
  useSettledTurnCredits,
  type SettledTurnCredits,
} from '@features/chat/lib/use-settled-turn-credits';

interface TokenUsageDisplayProps {
  tokensUsed: number;
  inputTokens?: number;
  outputTokens?: number;
  model?: string;
  requestId?: string;
  className?: string;
  variant?: 'compact' | 'detailed';
}

interface SettledUsageLabel {
  heading: string;
  value: string;
}

/**
 * Credits only where bought or given credits paid; what the plan paid is a
 * share of its week, never credits (owner decision 2026-12-02). An older
 * server names no payer and sent every cost in credits, which stays as it was.
 */
function settledUsageLabel(settled: SettledTurnCredits | null): SettledUsageLabel | null {
  if (!settled) return null;
  switch (settled.status) {
    case 'settled':
      return settled.funding === 'plan'
        ? { heading: 'Plan usage', value: formatPlanShare(settled.planSharePercent) }
        : { heading: 'Credits', value: formatCreditAmount(settled.credits) };
    case 'loading':
    case 'pending':
      return { heading: 'Usage', value: 'Usage settling' };
    case 'unavailable':
      return { heading: 'Usage', value: 'Usage unavailable' };
    case 'unmetered':
      return null;
  }
}

export function TokenUsageDisplay({
  tokensUsed,
  inputTokens,
  outputTokens,
  model,
  requestId,
  className,
  variant = 'compact',
}: TokenUsageDisplayProps) {
  const usageLabel = settledUsageLabel(useSettledTurnCredits(requestId));
  const creditsLabel = usageLabel?.value ?? null;

  const formatTokens = (num: number) => {
    if (num >= 1000) {
      return `${(num / 1000).toFixed(1)}K`;
    }
    return num.toString();
  };

  if (variant === 'compact') {
    return (
      <TooltipProvider delayDuration={200}>
        <Tooltip>
          <TooltipTrigger asChild>
            <Badge
              variant="secondary"
              className={cn('flex items-center gap-1.5 text-xs font-normal', className)}
            >
              <Zap className="h-3 w-3" />
              <span>{formatTokens(tokensUsed)} tokens</span>
              {creditsLabel && (
                <>
                  <span className="text-muted-foreground">•</span>
                  <span>{creditsLabel}</span>
                </>
              )}
            </Badge>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs">
            <div className="space-y-1 text-xs">
              {model && (
                <div className="font-medium text-foreground">
                  {getModelPresentationLabel(model)}
                </div>
              )}
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">Input tokens:</span>
                <span className="font-mono">{inputTokens ? formatTokens(inputTokens) : 'N/A'}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">Output tokens:</span>
                <span className="font-mono">
                  {outputTokens ? formatTokens(outputTokens) : 'N/A'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4 border-t border-border pt-1">
                <span className="font-medium">Total:</span>
                <span className="font-mono font-medium">{formatTokens(tokensUsed)}</span>
              </div>
              {creditsLabel && (
                <div className="flex items-center justify-between gap-4">
                  <span className="font-medium">{`${usageLabel?.heading ?? 'Usage'}:`}</span>
                  <span className="font-mono font-medium">{creditsLabel}</span>
                </div>
              )}
            </div>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  return (
    <div
      className={cn(
        'flex items-center gap-4 rounded-lg border border-border bg-card p-3 text-xs',
        className,
      )}
    >
      {model && (
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <TrendingUp className="h-3.5 w-3.5" />
          <span className="font-medium">{getModelPresentationLabel(model)}</span>
        </div>
      )}

      <div className="flex items-center gap-4">
        <div className="flex items-center gap-1.5">
          <Zap className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="font-mono">{formatTokens(tokensUsed)}</span>
          <span className="text-muted-foreground">tokens</span>
        </div>

        {inputTokens && outputTokens ? (
          <div className="text-muted-foreground">
            <span className="font-mono">{formatTokens(inputTokens)}</span>
            {' in, '}
            <span className="font-mono">{formatTokens(outputTokens)}</span>
            {' out'}
          </div>
        ) : null}

        {creditsLabel && <span className="font-mono font-medium">{creditsLabel}</span>}
      </div>
    </div>
  );
}
