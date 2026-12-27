import { SITE_DISPLAY_NAME } from '@/lib/seo/site';

/** On `<html>` while the inactivity limit hides the account; the rule for it is in `globals.css`. */
export const ACCOUNT_COVERED_ATTRIBUTE = 'data-account-covered';

/**
 * The title of the tab names the open chat, so it goes with the account. It waits on `window`, where
 * the script below and the page itself both find it.
 */
interface HiddenTitle {
  __agiHiddenTitle?: string;
}

/**
 * Decides before the first paint of a page loaded again whether the account stays hidden. It says
 * what `usedUpSessionId` says, from the same note and the same cookies: a page has no code of its
 * own that early. The server can send the title long after this has run, so it is watched for.
 * Nothing but this site's own name is ever written into the string.
 */
export const ACCOUNT_COVER_SCRIPT = `(() => {
  const signedIn = /(?:^|;\\s*)(?:__session(?:_[^=;]*)?=[^;]|__client_uat(?:_[^=;]*)?=0*[1-9])/;
  const token = /(?:^|;\\s*)__session=([^;]*)/;
  const sessionNamed = (cookies) => {
    try {
      const claims = token.exec(cookies)[1].split('.')[1];
      return JSON.parse(atob(claims.replace(/-/g, '+').replace(/_/g, '/'))).sid;
    } catch {
      return null; // No cookie names a session: the note alone decides.
    }
  };
  try {
    const usedUp = JSON.parse(localStorage.getItem('agi.session-note'))?.usedUpSessionId;
    if (typeof usedUp !== 'string' || !signedIn.test(document.cookie)) return;
    const current = sessionNamed(document.cookie);
    if (current && current !== usedUp) return;
    const root = document.documentElement;
    root.setAttribute('data-account-covered', '');
    const neutral = ${JSON.stringify(SITE_DISPLAY_NAME)};
    const hideTitle = () => {
      if (!root.hasAttribute('data-account-covered')) return titles.disconnect();
      if (!document.title || document.title === neutral) return;
      window.__agiHiddenTitle = document.title;
      document.title = neutral;
    };
    const titles = new MutationObserver(hideTitle);
    titles.observe(root, { childList: true, subtree: true, characterData: true });
    hideTitle();
  } catch {
    // Without storage no earlier page could leave word that the limit is up.
  }
})();`;

let titles: MutationObserver | null = null;

function hideTitle(): void {
  if (!document.title || document.title === SITE_DISPLAY_NAME) return;
  (window as HiddenTitle).__agiHiddenTitle = document.title;
  document.title = SITE_DISPLAY_NAME;
}

/** Hides the account, and the title of the tab with it, which the page can set again at any time. */
export function coverAccount(): void {
  document.documentElement.toggleAttribute(ACCOUNT_COVERED_ATTRIBUTE, true);
  hideTitle();
  titles ??= new MutationObserver(hideTitle);
  titles.observe(document.head, { childList: true, subtree: true, characterData: true });
}

/** The title comes back only with the account: after a log out it is for the next page to set. */
export function uncoverAccount({ accountStays }: { accountStays: boolean }): void {
  titles?.disconnect();
  document.documentElement.removeAttribute(ACCOUNT_COVERED_ATTRIBUTE);
  const hidden = (window as HiddenTitle).__agiHiddenTitle;
  delete (window as HiddenTitle).__agiHiddenTitle;
  if (accountStays && hidden !== undefined && document.title === SITE_DISPLAY_NAME)
    document.title = hidden;
}

export function accountIsCovered(): boolean {
  return (
    typeof document !== 'undefined' &&
    document.documentElement.hasAttribute(ACCOUNT_COVERED_ATTRIBUTE)
  );
}

/**
 * For what the cover cannot hide, sound and an open microphone: runs `stop` at once when the
 * account is covered already, and each time it becomes so.
 */
export function whenAccountCovered(stop: () => void): () => void {
  const check = () => {
    if (accountIsCovered()) stop();
  };
  check();
  const observer = new MutationObserver(check);
  observer.observe(document.documentElement, { attributeFilter: [ACCOUNT_COVERED_ATTRIBUTE] });
  return () => observer.disconnect();
}
