'use client';

import { useEffect, useState } from 'react';
import { Alert, Button } from '@agiworkforce/ui';
import { cn } from '@shared/lib/utils';

import { useSettingsModal } from '@/features/settings/components/SettingsModalProvider';

import {
  ARTIFACT_PRIVACY_NOTICE_STORAGE_KEY,
  ARTIFACT_STORAGE_NOTICE_DISMISS_LABEL,
  ARTIFACT_STORAGE_NOTICE_SETTINGS_LABEL,
  ARTIFACT_STORAGE_NOTICE_TITLE,
} from '../lib/artifact-storage-notice-copy';

function hasSeenNotice(): boolean {
  try {
    return window.localStorage.getItem(ARTIFACT_PRIVACY_NOTICE_STORAGE_KEY) === '1';
  } catch {
    return true;
  }
}

function markNoticeSeen(): void {
  try {
    window.localStorage.setItem(ARTIFACT_PRIVACY_NOTICE_STORAGE_KEY, '1');
  } catch {
    // A blocked store just means the notice reappears next open.
  }
}

export function ArtifactPrivacyNotice({ className }: { className?: string } = {}) {
  const [dismissed, setDismissed] = useState(true);
  const { openSettings } = useSettingsModal();

  useEffect(() => {
    setDismissed(hasSeenNotice());
  }, []);

  if (dismissed) return null;

  const dismiss = () => {
    markNoticeSeen();
    setDismissed(true);
  };

  return (
    <Alert className={cn('w-auto px-3 py-2', className)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <p className="min-w-0 truncate text-sm font-medium">{ARTIFACT_STORAGE_NOTICE_TITLE}</p>
        <Button type="button" size="sm" variant="outline" className="h-7" onClick={dismiss}>
          {ARTIFACT_STORAGE_NOTICE_DISMISS_LABEL}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="link"
          className="h-7 px-0 text-xs text-muted-foreground"
          onClick={() => openSettings('privacy')}
        >
          {ARTIFACT_STORAGE_NOTICE_SETTINGS_LABEL}
        </Button>
      </div>
    </Alert>
  );
}
