'use client';

import type { CouncilConfig } from '@agiworkforce/cloud-contracts';
import { useUiTranslation } from '@agiworkforce/ui';

import { useCouncilEstimate } from '../hooks/use-council-estimate';
import { formatAmount } from '../lib/council-format';

/** What sending the next message to the council is expected to use, said before it is sent. */
export function CouncilComposerCost({
  config,
  objectiveChars,
  conversationId,
}: {
  config: CouncilConfig | null;
  objectiveChars: number;
  conversationId: string | null;
}) {
  const copy = useUiTranslation('chat');
  const { t } = copy;
  const { reply } = useCouncilEstimate({ enabled: true, config, objectiveChars, conversationId });
  const typical = formatAmount(copy, reply?.estimate.typical);
  const ceiling = formatAmount(copy, reply?.estimate.ceiling);
  const shortfall = reply?.estimate.shortfall;
  return (
    <div
      role="status"
      className="mb-2 px-3 text-xs text-muted-foreground"
      data-testid="council-composer-cost"
    >
      <p>
        {[
          t('council.menu.cost', 'Very high cost'),
          typical && ceiling
            ? t('council.composer.expected', 'Usually {{typical}}, at most {{ceiling}}', {
                typical,
                ceiling,
              })
            : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {shortfall ? <p className="mt-0.5 text-warning-text">{shortfall}</p> : null}
    </div>
  );
}
