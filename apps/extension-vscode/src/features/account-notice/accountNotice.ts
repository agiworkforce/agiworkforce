/**
 * What the sidebar says about an account the server refuses, and where its one
 * action goes. The words come from the shared contract so a suspension reads the
 * same here as on the web.
 */

import { ACCOUNT_DENIAL_HELP_PATH, accountDenialNotice } from '@agiworkforce/cloud-contracts';
import { boundedRefusalText } from '../../utils/accountRefusal';
import { safeRecoveryHref } from '../sidebar-webview/errorPresentation';
import type { AccountStanding } from './accountStanding';

/** What the webview draws in place of the composer. */
export interface AccountNoticePayload {
  title: string;
  /** The server's sentence, bounded to one short line. */
  message: string;
  actionLabel: string;
  /**
   * `open-recovery` opens the page that resolves the refusal. `sign-out` is for
   * an account that no longer exists, where the only way on is another account.
   */
  action: 'open-recovery' | 'sign-out';
}

export function accountNoticePayload(standing: AccountStanding): AccountNoticePayload {
  const { title, action } = accountDenialNotice(standing.reason);
  return {
    title,
    message: boundedRefusalText(standing.message) ?? title,
    actionLabel: action,
    action: standing.reason === 'deleted' ? 'sign-out' : 'open-recovery',
  };
}

/**
 * The page the action opens, or undefined when the notice's action is not a
 * page. A path is joined to the configured web origin; an absolute URL from the
 * device routes must already be on that origin. Anything else falls back to the
 * help page, because a refusal this build cannot place still needs a way on.
 */
export function accountNoticeRecoveryUrl(
  standing: AccountStanding,
  webOrigin: string,
): string | undefined {
  if (standing.reason === 'deleted') return undefined;
  const origin = new URL(webOrigin).origin;
  let candidate: string | undefined;
  if (standing.recovery?.kind === 'path') {
    candidate = new URL(standing.recovery.path, origin).toString();
  } else if (standing.recovery?.kind === 'url') {
    try {
      const url = new URL(standing.recovery.url);
      if (url.origin === origin) candidate = url.toString();
    } catch {
      candidate = undefined;
    }
  }
  return (
    safeRecoveryHref(candidate) ?? safeRecoveryHref(new URL(ACCOUNT_DENIAL_HELP_PATH, origin).href)
  );
}
