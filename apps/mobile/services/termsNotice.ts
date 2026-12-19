import { storage } from '@/lib/mmkv';
import { openWebContentPage } from '@/src/platform/webContentPage';
import { showToast } from '@/src/shared/components/Toast';
import {
  captureCloudAccountEpoch,
  isCloudAccountEpochCurrent,
} from '@/src/features/auth/services/cloudAccountSession';
import { presentWhenIdle } from '@/src/features/onboarding/promptCoordinator';

export const TERMS_NOTICE_HEADER = 'X-AGI-Terms-Notice';
export const TERMS_REQUIRED_FROM_HEADER = 'X-AGI-Terms-Required-From';
const SEEN_KEY_PREFIX = 'terms.notice.seen:';

function seenKeyFor(ownerId: string): string {
  return `${SEEN_KEY_PREFIX}${encodeURIComponent(ownerId)}`;
}

function readSeen(key: string): string | undefined {
  try {
    return storage.getString(key);
  } catch {
    return undefined;
  }
}

/**
 * The gateway names a newer Terms of Service version on a turn from an account
 * that accepted an older one. Continued use accepts it, as with ChatGPT and
 * Claude, so this is told once per version and account, not asked: a toast
 * like the web app's, shown after the answer has finished and nothing else is
 * on screen. A pending material revision also names the date after which it
 * must be accepted.
 */
export function surfaceTermsNotice(headers: { get(name: string): string | null }): void {
  const version = headers.get(TERMS_NOTICE_HEADER)?.trim();
  if (!version) return;
  const account = captureCloudAccountEpoch();
  if (!account) return;
  const seenKey = seenKeyFor(account.ownerId);
  if (readSeen(seenKey) === version) return;
  const requiredFrom = Date.parse(headers.get(TERMS_REQUIRED_FROM_HEADER) ?? '');
  const message = Number.isFinite(requiredFrom)
    ? `Our Terms of Service were updated. Accept them by ${new Date(requiredFrom).toLocaleDateString()} to keep chatting.`
    : 'Our Terms of Service were updated. Using AGI Workforce means you accept them.';

  presentWhenIdle('terms-notice', () => {
    if (!isCloudAccountEpochCurrent(account) || readSeen(seenKey) === version) return;
    try {
      storage.set(seenKey, version);
    } catch {
      return;
    }
    showToast(message, {
      label: 'Read terms',
      onPress: () => {
        void openWebContentPage('/terms');
      },
    });
  });
}
