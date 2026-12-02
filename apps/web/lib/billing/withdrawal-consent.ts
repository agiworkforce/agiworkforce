import { CANONICAL_POLICY_ROUTES } from '@/lib/legal-constants';
import { absoluteUrl } from '@/lib/seo/site';

/**
 * Every wording checkout has shown, keyed by the version stored with each consent
 * (`withdrawal_consent_version` on the payment). A stored consent refers to its version's
 * text, so a wording is never edited or removed: a change adds a version.
 * 2026-12-02: plan usage is a share of the period, never credits (D-2026-12-01-09), so the
 * wording names plan usage and purchased credits apart.
 */
export const WITHDRAWAL_CONSENT_STATEMENTS = {
  '2026-09-27':
    'I ask for immediate access. I understand that if I withdraw within 14 days, my refund is reduced in proportion to the credits I have used.',
  '2026-12-02':
    'I ask for immediate access. I understand that if I withdraw within 14 days, my refund is reduced in proportion to what I have used of my plan’s usage for the period or of the credits I bought.',
} as const;

export type WithdrawalConsentVersion = keyof typeof WITHDRAWAL_CONSENT_STATEMENTS;

export const WITHDRAWAL_CONSENT_VERSION: WithdrawalConsentVersion = '2026-12-02';
export const WITHDRAWAL_CONSENT_VERSION_KEY = 'withdrawal_consent_version';
export const WITHDRAWAL_CONSENT_AT_KEY = 'withdrawal_consent_at';

export const WITHDRAWAL_CONSENT_STATEMENT =
  WITHDRAWAL_CONSENT_STATEMENTS[WITHDRAWAL_CONSENT_VERSION];

export function withdrawalConsentMessage(): string {
  return (
    `I agree to the [Terms of Service](${absoluteUrl(CANONICAL_POLICY_ROUTES.terms)}). ` +
    `${WITHDRAWAL_CONSENT_STATEMENT} ` +
    `See the [refund policy](${absoluteUrl(CANONICAL_POLICY_ROUTES.refunds)}).`
  );
}

export function withdrawalConsentMetadata(): Record<string, string> {
  return { [WITHDRAWAL_CONSENT_VERSION_KEY]: WITHDRAWAL_CONSENT_VERSION };
}
