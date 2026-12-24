'use client';

import { Spinner, useUiTranslation } from '@agiworkforce/ui';
import { useStreamPhaseStore } from '../../stores/stream-phase-store';

export function StreamPhaseNotice({
  messageId,
  workTask = false,
}: {
  messageId: string;
  workTask?: boolean;
}) {
  const phase = useStreamPhaseStore((state) => state.phases[messageId]);
  const { t } = useUiTranslation('chat');
  if (!phase) return null;
  const stopping = phase === 'stopping';
  return (
    <p
      {...(stopping ? {} : { role: 'status' })}
      className="mt-2 flex items-center gap-2 text-sm text-muted-foreground"
    >
      <Spinner size="sm" aria-hidden="true" />
      {stopping
        ? workTask
          ? t('streaming.stoppingTask', 'Stopping the task…')
          : t('streaming.stopping', 'Stopping…')
        : t('streaming.reconnecting', 'Reconnecting…')}
    </p>
  );
}
