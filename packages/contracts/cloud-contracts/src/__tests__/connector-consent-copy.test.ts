import { describe, expect, it } from 'vitest';
import {
  CONNECTOR_ACCESS_SENTENCES,
  CONNECTOR_CONSENT_ALLOW,
  CONNECTOR_CONSENT_DENY,
  CONNECTOR_CONSENT_HEADING,
  DISCOVERED_CONNECTOR_ACCESS_SENTENCE,
  GOOGLE_CONNECTOR_IDS,
  connectorAccessSentence,
  connectorConsentPoints,
  connectorConsentTitle,
  connectorRiskClass,
} from '../index';

describe('connector consent copy', () => {
  it('names the connector in the consent question and offers Allow and Deny', () => {
    expect(connectorConsentTitle('Gmail')).toBe('Connect Gmail?');
    expect([CONNECTOR_CONSENT_ALLOW, CONNECTOR_CONSENT_DENY]).toEqual(['Allow', 'Deny']);
    expect(CONNECTOR_CONSENT_HEADING).toBe('Before you connect');
  });

  const consentText = (connectorId: string) =>
    connectorConsentPoints(connectorId)
      .map((point) => point.body)
      .join(' ');

  it.each(GOOGLE_CONNECTOR_IDS)(
    'tells %s what happens to Google data, as the code does it',
    (id) => {
      const text = consentText(id);
      expect(text).toContain('Disconnecting also removes what it sent to your chats.');
      expect(text).not.toContain('does not remove what past chats already hold');
      expect(text).toContain('is sent to the AI provider that answers you');
      expect(text).toContain('providers whose terms bar training on it');
    },
  );

  it('keeps the promise about Google data away from a connector it is not true for', () => {
    const text = consentText('notion');
    expect(text).toContain('does not remove what past chats already hold');
    expect(text).toContain('is sent to the AI provider that answers you');
    expect(text).not.toContain('Google');
  });

  it('promises a custom server only what the code does for a Google address', () => {
    const text = consentText('custom-1234');
    expect(text).toContain('unless you signed in to a server at a Google address');
    expect(text).toContain('What a server at a Google address returns goes only to providers');
    expect(text).not.toContain('Google data');
  });

  it('states the access class, or how a discovered server lists its tools', () => {
    expect(connectorAccessSentence('read-only')).toBe(CONNECTOR_ACCESS_SENTENCES['read-only']);
    expect(connectorAccessSentence('high-impact')).toContain('sensitive data');
    expect(connectorAccessSentence(undefined)).toBe(DISCOVERED_CONNECTOR_ACCESS_SENTENCE);
  });

  it('reads a known connector risk class by id, never from an inherited name', () => {
    expect(connectorRiskClass('gmail')).toBe('read-write');
    expect(connectorRiskClass('google-contacts')).toBe('read-only');
    expect(connectorRiskClass('stripe')).toBe('high-impact');
    expect(connectorRiskClass('constructor')).toBeNull();
    expect(connectorRiskClass('unknown-server')).toBeNull();
    expect(connectorAccessSentence(connectorRiskClass('unknown-server'))).toBe(
      DISCOVERED_CONNECTOR_ACCESS_SENTENCE,
    );
  });
});
