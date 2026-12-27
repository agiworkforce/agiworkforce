'use client';

import { useEffect } from 'react';
import { useTranslation } from '@agiworkforce/ui/i18n';
import { useReadyUpdate } from '../lib/ready-update';

/** One row above the foot of the list while an update waits for a restart. */
export function DesktopUpdateReadyRow() {
  const { t } = useTranslation('common');
  const restart = useReadyUpdate((state) => state.restart);
  const feedback = useReadyUpdate((state) => state.feedback);

  useEffect(() => {
    useReadyUpdate.setState(({ rows }) => ({ rows: rows + 1 }));
    return () => useReadyUpdate.setState(({ rows }) => ({ rows: rows - 1 }));
  }, []);

  if (!restart) return null;
  return (
    <div role="status" className="shrink-0 px-2 pb-1.5">
      <div className="flex h-8 items-center gap-2 px-2.5 text-sm pointer-coarse:h-11">
        <span className="min-w-0 flex-1 truncate text-foreground">
          {t('navUpdateReady', { defaultValue: 'Update ready' })}
        </span>
        <button
          type="button"
          onClick={restart}
          className="flex h-7 shrink-0 items-center rounded-md bg-accent px-2.5 text-foreground outline-none transition-colors hover:bg-[var(--chat-surface-selected)] focus-visible:ring-2 focus-visible:ring-focus-ring pointer-coarse:h-11"
        >
          {t('navUpdateRestart', { defaultValue: 'Restart' })}
        </button>
      </div>
      {feedback && (
        <p
          role={feedback.kind === 'error' ? 'alert' : undefined}
          className={`px-2.5 text-xs ${feedback.kind === 'error' ? 'text-destructive-text' : 'text-muted-foreground'}`}
        >
          {feedback.message}
        </p>
      )}
    </div>
  );
}
