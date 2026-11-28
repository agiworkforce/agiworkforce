'use client';

import { useEffect, useState } from 'react';
import { Alert, AlertDescription, AlertTitle, Button } from '@agiworkforce/ui';
import { cn } from '@shared/lib/utils';

import { useSettingsModal } from '@/features/settings/components/SettingsModalProvider';

import {
  ARTIFACT_PRIVACY_NOTICE_STORAGE_KEY,
  ARTIFACT_STORAGE_NOTICE_DISMISS_LABEL,
  ARTIFACT_STORAGE_NOTICE_SAVED,
  ARTIFACT_STORAGE_NOTICE_SETTINGS_LABEL,
  ARTIFACT_STORAGE_NOTICE_SHARED,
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
    <Alert className={cn('w-auto px-3 py-2.5', className)}>
      <AlertTitle className="text-sm">{ARTIFACT_STORAGE_NOTICE_TITLE}</AlertTitle>
      <AlertDescription className="flex flex-col gap-2 text-xs">
        <p>
          <span>{ARTIFACT_STORAGE_NOTICE_SAVED}</span> <span>{ARTIFACT_STORAGE_NOTICE_SHARED}</span>
        </p>
        <div className="flex items-center gap-3">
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
      </AlertDescription>
    </Alert>
  );
}
