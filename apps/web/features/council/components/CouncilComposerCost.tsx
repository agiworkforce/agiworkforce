'use client';

import { useEffect } from 'react';
import type { CouncilConfig, CouncilSpendLimit } from '@agiworkforce/cloud-contracts';
import { useUiTranslation } from '@agiworkforce/ui';

import { useCouncilEstimate } from '../hooks/use-council-estimate';
import { formatAmount } from '../lib/council-format';

/** What sending the next message to the council is expected to use, said before it is sent. */
export function CouncilComposerCost({
  config,
  objective,
  conversationId,
  projectId,
  onLimit,
}: {
  config: CouncilConfig | null;
  objective: string;
  conversationId: string | null;
  projectId: string | null;
  /** Told where the figures on screen say the council stops, so the start is held to it. */
  onLimit: (limit: CouncilSpendLimit) => void;
}) {
  const copy = useUiTranslation('chat');
  const { t } = copy;
  const { reply, limit } = useCouncilEstimate({
    enabled: true,
    config,
    objective,
    conversationId,
    projectId,
  });
  useEffect(() => {
    if (limit) onLimit(limit);
  }, [limit, onLimit]);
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
          t(
            'council.menu.about',
            'Several models answer together. Very high cost: uses much more of your limit.',
          ),
          typical && ceiling
            ? t('council.composer.expected', 'Usually {{typical}}, at most {{ceiling}}', {
                typical,
                ceiling,
              })
            : null,
        ]
          .filter(Boolean)
          .join(' ')}
      </p>
      {shortfall ? <p className="mt-0.5 text-warning-text">{shortfall}</p> : null}
    </div>
  );
}
