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
        ? t(
            'council.starting.stopping',
            'If the council has started, it is stopped as soon as it answers.',
          )
        : t(
            'council.starting.unknown',
            'No answer came back, so it is not known yet whether the council started. Asking again…',
          )}
    </p>
  );
}
