import { isMessengerAvailable, openSupportMessenger } from './messenger-store';
import { isSupportWidgetEnabled } from './widget-flag';

/**
 * The account menu's Get help: opens the support messenger in place. Where no
 * messenger is mounted (switched off, or an embedded page) it falls back to the
 * help centre route the caller names.
 */
export function openGetHelp(fallback: () => void): void {
  if (!isSupportWidgetEnabled() || !isMessengerAvailable()) {
    fallback();
    return;
  }
  openSupportMessenger();
}
