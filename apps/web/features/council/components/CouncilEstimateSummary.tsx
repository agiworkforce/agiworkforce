'use client';

import { Button, Skeleton, Spinner, useUiTranslation } from '@agiworkforce/ui';
import { cn } from '@shared/lib/utils';

import type { CouncilEstimateState } from '../hooks/use-council-estimate';
import { formatAmount, formatTokens } from '../lib/council-format';

const ROW_CLASS = 'flex items-baseline justify-between gap-4';

/** What the council is expected to use, and where it stops. */
export function CouncilEstimateSummary({
  estimate: { reply, pending, failed, retry },
  className,
}: {
  estimate: CouncilEstimateState;
  className?: string;
}) {
  const copy = useUiTranslation('chat');
  const { t, plural } = copy;

  if (failed && !pending) {
    return (
      <div
        className={cn('flex items-center justify-between gap-3 text-sm', className)}
        role="alert"
      >
        <span className="text-muted-foreground">
          {t('council.estimate.failed', 'The estimate could not be read.')}
        </span>
        <Button variant="outline" size="sm" onClick={retry} className="pointer-coarse:min-h-11">
          {t('council.retry', 'Try again')}
        </Button>
      </div>
    );
  }
  if (!reply) {
    if (!pending) return null;
    return (
      <div className={cn('space-y-2', className)} aria-busy="true">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-2/3" />
      </div>
    );
  }

  const { estimate } = reply;
  const typical = formatAmount(copy, estimate.typical);
  const ceiling = formatAmount(copy, estimate.ceiling);
  const size = [
    plural('council.count.agents', estimate.agents, {
      one: '{{count}} agent',
      other: '{{count}} agents',
    }),
    plural('council.count.calls', estimate.typicalCalls, {
      one: 'about {{count}} model call',
      other: 'about {{count}} model calls',
    }),
    t('council.estimate.tokens', '{{typical}} tokens, up to {{ceiling}}', {
      typical: formatTokens(estimate.typicalTokens.input + estimate.typicalTokens.output),
      ceiling: formatTokens(estimate.ceilingTokens.input + estimate.ceilingTokens.output),
    }),
  ].join(' · ');

  return (
    <div className={cn('text-sm', className)} aria-busy={pending} data-testid="council-estimate">
      {estimate.priced && typical && ceiling ? (
        <dl className="space-y-1">
          <div className={ROW_CLASS}>
            <dt className="text-muted-foreground">{t('council.estimate.typical', 'Usually')}</dt>
            <dd className="text-end font-medium text-foreground">{typical}</dd>
          </div>
          <div className={ROW_CLASS}>
            <dt className="text-muted-foreground">
              {t('council.estimate.most', 'At most, then it stops')}
            </dt>
            <dd className="text-end text-foreground">{ceiling}</dd>
          </div>
        </dl>
      ) : (
        <p className="text-foreground">
          {t(
            'council.estimate.unpriced',
            'The estimate is unavailable because a model here has no price.',
          )}
        </p>
      )}
      <div className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground">
        <span className="min-w-0">{size}</span>
        {pending ? <Spinner size="sm" aria-hidden /> : null}
      </div>
      {estimate.shortfall ? (
        <p role="status" className="mt-1.5 text-xs text-warning-text">
          {estimate.shortfall}
        </p>
      ) : null}
    </div>
  );
}
