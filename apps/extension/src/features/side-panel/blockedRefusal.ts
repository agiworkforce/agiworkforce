import { t } from '../../i18n';

/**
 * Whether an error is the refusal of a site the person blocked ("You blocked AGI on x ..."). Trying
 * again cannot work until the site is unblocked, so such an error offers the setting, not Retry,
 * wherever it was raised: a tool, a page question or a stream.
 */
export function isBlockedSiteRefusal(text: string | undefined | null): boolean {
  if (typeof text !== 'string' || text.length === 0) return false;
  const parts = t('spSiteBlockedByYou', ['\u0000']).split('\u0000');
  return (
    parts.length === 2 &&
    parts.every((part) => part.trim().length === 0 || text.includes(part.trim()))
  );
}
