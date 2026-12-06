/**
 * Enterprise single sign-on needs an enterprise connection on a paid identity
 * tier, which is always-on paid infrastructure. It ships as Coming soon
 * (decision D-2026-12-01-12): every page that names it carries the label and
 * the server refuses to configure it until the founder turns it on by changing
 * this state.
 *
 * @module sso-release
 */

import type { CapabilityDenialReason } from './reason-codes';

export const ENTERPRISE_SSO_RELEASE_STATES = ['released', 'coming_soon'] as const;

export type EnterpriseSsoReleaseState = (typeof ENTERPRISE_SSO_RELEASE_STATES)[number];

export const ENTERPRISE_SSO_RELEASE_STATE: EnterpriseSsoReleaseState = 'coming_soon';

export const ENTERPRISE_SSO_COMING_SOON_REASON =
  'feature_coming_soon' as const satisfies CapabilityDenialReason;

export const ENTERPRISE_SSO_COMING_SOON_CODE = 'sso_coming_soon';

export const ENTERPRISE_SSO_COMING_SOON_LABEL = 'Coming soon';

export const ENTERPRISE_SSO_COMING_SOON_MESSAGE = 'Single sign-on is coming soon.';

export const ENTERPRISE_SSO_COMING_SOON_DETAIL =
  'Single sign-on for your workspace is coming soon. Members keep signing in as they do today.';

export function enterpriseSsoReleased(
  state: EnterpriseSsoReleaseState = ENTERPRISE_SSO_RELEASE_STATE,
): boolean {
  return state === 'released';
}
