import { useEffect } from 'react';
import Constants from 'expo-constants';
import { storage, whenMmkvReady } from '@/lib/mmkv';
import { openUntrustedUrlInAppBrowser } from '@/lib/safeOpenURL';
import { webContentPageUrl } from '@/src/platform/webContentPage';
import { showToast } from '@/src/shared/components/Toast';
import { presentWhenIdle } from '@/src/features/onboarding/promptCoordinator';

const LAST_SEEN_VERSION_KEY = 'agi-last-seen-app-version';

export function releaseNotesUrl(): string {
  return webContentPageUrl('/release-notes');
}

export function noticeForVersion(lastSeen: string | undefined, current: string): string | null {
  if (lastSeen === undefined || lastSeen === current) return null;
  return `AGI Mobile updated to ${current}.`;
}

export function useReleaseUpdateNotice(): void {
  useEffect(() => {
    const current = Constants.expoConfig?.version;
    if (!current) return;
    whenMmkvReady(() => {
      const message = noticeForVersion(storage.getString(LAST_SEEN_VERSION_KEY), current);
      if (!message) {
        storage.set(LAST_SEEN_VERSION_KEY, current);
        return;
      }
      presentWhenIdle('release-update', () => {
        storage.set(LAST_SEEN_VERSION_KEY, current);
        showToast(message, {
          label: "What's new",
          onPress: () => void openUntrustedUrlInAppBrowser(releaseNotesUrl()),
        });
      });
    });
  }, []);
}
