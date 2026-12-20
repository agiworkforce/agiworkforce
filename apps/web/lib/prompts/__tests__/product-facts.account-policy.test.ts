import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { productFactValues } from '../product-facts';

const SOURCES = {
  connectors: [
    { connectorId: 'linear', name: 'Linear' },
    { connectorId: 'notion', name: 'Notion' },
    { connectorId: 'box', name: 'Box' },
  ],
  releasedConnectorIds: ['linear', 'notion'],
  isReleased: (id: string) => id === 'linear' || id === 'notion',
  allReleased: false,
};

// WEB-CHAT-PRODUCT-FACTS-CONNECTOR-POLICY-01
describe('product facts for one account', () => {
  it('does not call an app connectable when the account may not connect it', () => {
    const facts = productFactValues(
      {
        settingsGuidance: 'web',
        connectorAccess: 'granted',
        connectableConnectorIds: new Set(['notion']),
      },
      SOURCES,
    );

    expect(facts.connectorsConnectable).toBe('Notion');
    expect(facts.connectorsComingSoon).toBe('Box');
    expect(facts.connectorNames).toEqual(['Box', 'Notion']);
  });

  it('says nothing connects now when the account may connect none', () => {
    const facts = productFactValues(
      { settingsGuidance: 'web', connectorAccess: 'granted', connectableConnectorIds: new Set() },
      SOURCES,
    );

    expect(facts.connectorsConnectable).toBeUndefined();
    expect(facts.connectorAccess).toBe('unavailable');
  });

  it('keeps the deployment offer when no account set is given', () => {
    const facts = productFactValues(
      { settingsGuidance: 'web', connectorAccess: 'granted' },
      SOURCES,
    );
    expect(facts.connectorsConnectable).toBe('Linear, Notion');
  });
});
