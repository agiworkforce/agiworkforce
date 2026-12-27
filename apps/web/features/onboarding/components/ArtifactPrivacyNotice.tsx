'use client';

import { useEffect, useState } from 'react';
import { Cloud } from '@agiworkforce/icons';
import { NoticeCard } from '@agiworkforce/ui';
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
    <NoticeCard
      className={cn('w-auto', className)}
      icon={Cloud}
      onDismiss={dismiss}
      dismissLabel={ARTIFACT_STORAGE_NOTICE_DISMISS_LABEL}
      title={
        <span className="flex flex-wrap items-center justify-between gap-x-3">
          {ARTIFACT_STORAGE_NOTICE_TITLE}
          <button
            type="button"
            onClick={() => openSettings('privacy')}
            className="rounded-control px-1 text-[13px] font-normal underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:-my-3 pointer-coarse:min-h-11"
          >
            {ARTIFACT_STORAGE_NOTICE_SETTINGS_LABEL}
          </button>
        </span>
      }
    />
  );
}
