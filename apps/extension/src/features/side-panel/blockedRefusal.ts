import { t } from '../../i18n';

type RefusalKey =
  | 'spSiteBlockedByYou'
  | 'spSiteAccessLocalPageNext'
  | 'spSiteReadBlockedByOrganization'
  | 'spAllSitesNeededNext'
  | 'spAllSitesLimitedNext';

function matchesMessage(text: string | undefined | null, key: RefusalKey): boolean {
  if (typeof text !== 'string' || text.length === 0) return false;
  const parts = t(key, ['\u0000']).split('\u0000');
  if (parts.length === 1) return parts[0]!.trim().length > 0 && text.includes(parts[0]!.trim());
  return (
    parts.length === 2 &&
    parts.every((part) => part.trim().length === 0 || text.includes(part.trim()))
  );
}

/**
 * Whether an error is the refusal of a site the person blocked ("You blocked AGI on x ..."). Trying
 * again cannot work until the site is unblocked, so such an error offers the setting, not Retry,
 * wherever it was raised: a tool, a page question or a stream.
 */
export function isBlockedSiteRefusal(text: string | undefined | null): boolean {
  return matchesMessage(text, 'spSiteBlockedByYou');
}

/**
 * What an error that refuses a site offers instead of Retry. A site the person blocked, or a local
 * page they have not approved, is fixed in Extension settings. A site the organization keeps out
 * cannot be changed by the person at all, so it offers nothing. Null for any other error.
 */
export function siteRefusalAction(
  text: string | undefined | null,
): 'open-settings' | 'none' | null {
  if (
    isBlockedSiteRefusal(text) ||
    matchesMessage(text, 'spSiteAccessLocalPageNext') ||
    matchesMessage(text, 'spAllSitesNeededNext') ||
    matchesMessage(text, 'spAllSitesLimitedNext')
  )
    return 'open-settings';
  if (matchesMessage(text, 'spSiteReadBlockedByOrganization')) return 'none';
  return null;
}
