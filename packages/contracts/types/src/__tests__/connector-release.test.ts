import { describe, expect, it } from 'vitest';

import {
  CONNECTOR_RELEASE_STATE,
  CONNECTORS_COMING_SOON_DETAIL,
  SELECTIVELY_RELEASED_CONNECTOR_IDS,
  connectorReleased,
  connectorsAvailabilityNote,
  connectorsReleased,
  hasReleasedConnectors,
} from '../connector-release';

describe('selective connector release', () => {
  it('keeps full-launch consumers locked while exposing a bounded subset for discovery', () => {
    expect(CONNECTOR_RELEASE_STATE).toBe('coming_soon');
    expect(connectorsReleased()).toBe(false);
    expect(hasReleasedConnectors()).toBe(true);
    expect(SELECTIVELY_RELEASED_CONNECTOR_IDS).toHaveLength(9);
    expect(new Set(SELECTIVELY_RELEASED_CONNECTOR_IDS).size).toBe(9);
    expect(Object.isFrozen(SELECTIVELY_RELEASED_CONNECTOR_IDS)).toBe(true);
  });

  it('says some apps connect today while only named connectors are released', () => {
    expect(connectorsAvailabilityNote()).toBe(CONNECTORS_COMING_SOON_DETAIL);
    expect(connectorsAvailabilityNote('coming_soon')).toBe(CONNECTORS_COMING_SOON_DETAIL);
    expect(connectorsAvailabilityNote('released')).toBe('');
  });

  it.each(SELECTIVELY_RELEASED_CONNECTOR_IDS)('releases the exact %s ID', (connectorId) => {
    expect(connectorReleased(connectorId)).toBe(true);
    expect(connectorReleased(connectorId.toUpperCase())).toBe(false);
    expect(connectorReleased(` ${connectorId}`)).toBe(false);
    expect(connectorReleased(`${connectorId} `)).toBe(false);
    expect(connectorReleased(`dir-${connectorId}`)).toBe(false);
    expect(connectorReleased(`custom-${connectorId}`)).toBe(false);
  });

  // Built and tested but never connected end to end, so a deployment that holds their
  // credentials must not offer them yet. ClickUp, Confluence, Jira and PostHog came off
  // the release list on 2026-12-20: skipped, or failed a read in the proving session.
  // Notion, Sentry and Todoist came off on 2027-01-01: that session did not finish them. Canva came
  // off on 2027-01-02: it answers production's callback address with "Invalid redirect URI".
  it.each([
    'asana',
    'canva',
    'clickup',
    'confluence',
    'jira',
    'notion',
    'posthog',
    'sentry',
    'todoist',
    'docusign',
    'dropbox',
    'github',
    'github-mcp',
    'hubspot',
    'microsoft-365',
    'onedrive',
    'outlook',
    'sharepoint',
    'slack',
    'stripe',
    'teams',
  ])('holds %s back until it has been connected once', (connectorId) => {
    expect(connectorReleased(connectorId)).toBe(false);
  });

  it.each([
    'google-mail',
    'drive',
    'calendar',
    'contacts',
    'box',
    'figma',
    'huggingface',
    'intercom',
    'paypal',
    'plaid',
    'salesforce',
    'bank-accounts',
    'square',
    'vercel',
    'io.notion/mcp',
    'org-notion',
    'unknown',
    '',
    null,
    undefined,
    {},
  ])('does not widen release for %j', (connectorId) => {
    expect(connectorReleased(connectorId)).toBe(false);
  });
});
