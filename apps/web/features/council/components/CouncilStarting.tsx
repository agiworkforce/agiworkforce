'use client';

import { useUiTranslation } from '@agiworkforce/ui';

import type { CouncilStart } from '../stores/council-start-store';

/** Says where a council stands of which nobody knows yet whether it began. */
export function CouncilStarting({ start }: { start: CouncilStart }) {
  const { t } = useUiTranslation('chat');
  return (
    <p
      role="status"
      className="mb-3 text-sm text-[var(--chat-text-secondary)]"
      data-testid="council-starting"
    >
      {start.stopped
        ? t('council.starting.stopping', 'If the council started, it stops as soon as it answers.')
        : t('council.starting.unknown', 'No answer yet. Asking again…')}
    </p>
  );
}
