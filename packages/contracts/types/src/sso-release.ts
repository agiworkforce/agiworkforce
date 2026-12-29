/**
 * Enterprise single sign-on needs an enterprise connection on a paid identity
 * tier, which is always-on paid infrastructure. It ships as Coming soon
 * (decision D-2026-12-01-12): every page that names it carries the label and
 * the server refuses to switch a connection on until the founder turns it on by
 * changing this state. A connection that is off may exist: verifying a domain,
 * which directory provisioning needs, goes through one.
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

export const ENTERPRISE_SSO_RELEASED_MESSAGE = 'Single sign-on is included in the Enterprise plan.';

export function enterpriseSsoReleased(
  state: EnterpriseSsoReleaseState = ENTERPRISE_SSO_RELEASE_STATE,
): boolean {
  return state === 'released';
}

/**
 * The one sentence a public page prints about single sign-on, true in either state. A page prints
 * this and types nothing of its own (`apps/web/app/__tests__/sso-claims.test.ts`).
 */
export function enterpriseSsoAvailabilityNote(
  state: EnterpriseSsoReleaseState = ENTERPRISE_SSO_RELEASE_STATE,
): string {
  return enterpriseSsoReleased(state)
    ? ENTERPRISE_SSO_RELEASED_MESSAGE
    : ENTERPRISE_SSO_COMING_SOON_MESSAGE;
}

/** Single sign-on as an entry in a list or a form. */
export function enterpriseSsoListLabel(
  state: EnterpriseSsoReleaseState = ENTERPRISE_SSO_RELEASE_STATE,
): string {
  return enterpriseSsoReleased(state)
    ? 'Single sign-on'
    : `Single sign-on (${ENTERPRISE_SSO_COMING_SOON_LABEL.toLowerCase()})`;
}
