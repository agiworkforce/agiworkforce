/** On `<html>` while the inactivity limit hides the account; the rule for it is in `globals.css`. */
export const ACCOUNT_COVERED_ATTRIBUTE = 'data-account-covered';

/**
 * Decides before the first paint of a page loaded again whether the account stays hidden. It says
 * what `usedUpSessionId` says, from the same note and the same cookies: a page has no code of its
 * own that early. A plain string, so that nothing can ever be written into it.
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
    document.documentElement.setAttribute('data-account-covered', '');
  } catch {
    // Without storage no earlier page could leave word that the limit is up.
  }
})();`;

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
