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
