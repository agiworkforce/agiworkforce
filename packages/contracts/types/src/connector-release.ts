/**
 * Exact connector IDs govern selective authorization and execution. Coarse
 * availability only enables discovery; it does not release other connectors.
 *
 * @module connector-release
 */

import type { CapabilityDenialReason } from './reason-codes';

export const CONNECTOR_RELEASE_STATES = ['released', 'coming_soon'] as const;

export type ConnectorReleaseState = (typeof CONNECTOR_RELEASE_STATES)[number];

export const CONNECTOR_RELEASE_STATE: ConnectorReleaseState = 'coming_soon';

/**
 * An ID joins this list only after the connector has been connected end to end once
 * (authorization, callback, stored token, one tool call) and that run is in the evidence
 * records. A deployment that already holds a vendor's credentials offers the connector the
 * moment its ID is here.
 */
export const SELECTIVELY_RELEASED_CONNECTOR_IDS = Object.freeze([
  'airtable',
  'canva',
  'clickup',
  'cloudflare',
  'confluence',
  'datadog',
  'gmail',
  'google-calendar',
  'google-contacts',
  'google-drive',
  'jira',
  'linear',
  'monday',
  'notion',
  'posthog',
  'sentry',
  'todoist',
] as const);

const selectivelyReleasedConnectorIds: ReadonlySet<string> = new Set(
  SELECTIVELY_RELEASED_CONNECTOR_IDS,
);

export const CONNECTORS_COMING_SOON_REASON =
  'feature_coming_soon' as const satisfies CapabilityDenialReason;

export const CONNECTORS_COMING_SOON_LABEL = 'Coming soon';

export const CONNECTORS_COMING_SOON_MESSAGE = 'Connectors are coming soon.';

export const CONNECTORS_COMING_SOON_DETAIL =
  'Some apps connect today. More connectors are coming soon.';

export const CONNECTOR_COMING_SOON_NOTICE = 'This connector is coming soon.';

/**
 * A Google connector refused because Google limits how many accounts may sign in to an OAuth
 * app it has not verified yet. Distinct from coming soon: the connector is released, the
 * person's account is fine, and connections they already have keep working.
 */
export const CONNECTOR_GOOGLE_ACCOUNT_CAP_CODE = 'google_account_cap' as const;

export const CONNECTOR_GOOGLE_ACCOUNT_CAP_MESSAGE =
  'Google is still verifying this app and limits new Google sign-ins until it finishes. ' +
  'Nothing is wrong with your account, and Google connections you already have keep working.';

export const CONNECTOR_GOOGLE_ACCOUNT_CAP_UNREADABLE_MESSAGE =
  'New Google connections cannot be started right now. Google connections you already have ' +
  'keep working. Try again in a few minutes.';

export function connectorsReleased(
  state: ConnectorReleaseState = CONNECTOR_RELEASE_STATE,
): boolean {
  return state === 'released';
}

export function connectorReleased(connectorId: unknown): boolean {
  return (
    typeof connectorId === 'string' &&
    connectorId.length > 0 &&
    (connectorsReleased() || selectivelyReleasedConnectorIds.has(connectorId))
  );
}

export function hasReleasedConnectors(): boolean {
  return connectorsReleased() || selectivelyReleasedConnectorIds.size > 0;
}

/**
 * What help text says about connectors as a whole: nothing once every connector is released,
 * that some connect today while only named ones are, and that they are coming soon while none is.
 */
export function connectorsAvailabilityNote(
  state: ConnectorReleaseState = CONNECTOR_RELEASE_STATE,
): string {
  if (connectorsReleased(state)) return '';
  return hasReleasedConnectors() ? CONNECTORS_COMING_SOON_DETAIL : CONNECTORS_COMING_SOON_MESSAGE;
}
