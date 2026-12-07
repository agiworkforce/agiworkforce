import { beforeEach, describe, expect, it } from 'vitest';

import {
  CONNECTOR_OFFER_DISMISSAL_TTL_MS,
  clearConnectorOfferDismissals,
  connectorOfferDismissed,
  dismissConnectorOffer,
} from '../connector-offer-dismissals';

beforeEach(() => {
  window.localStorage.clear();
});

describe('connector offer dismissals', () => {
  it('remembers Not now for that reply only', () => {
    dismissConnectorOffer('reply-1', 1_000);
    expect(connectorOfferDismissed('reply-1', 1_000)).toBe(true);
    expect(connectorOfferDismissed('reply-2', 1_000)).toBe(false);
  });

  it('forgets a dismissal after thirty days', () => {
    dismissConnectorOffer('reply-1', 0);
    expect(connectorOfferDismissed('reply-1', CONNECTOR_OFFER_DISMISSAL_TTL_MS)).toBe(true);
    expect(connectorOfferDismissed('reply-1', CONNECTOR_OFFER_DISMISSAL_TTL_MS + 1)).toBe(false);
  });

  it('drops expired entries when a new one is written, and keeps the list bounded', () => {
    dismissConnectorOffer('old', 0);
    for (let index = 0; index < 250; index += 1) {
      dismissConnectorOffer(`reply-${index}`, CONNECTOR_OFFER_DISMISSAL_TTL_MS + 10);
    }
    const stored = JSON.parse(
      window.localStorage.getItem('agi.connector-offer.dismissed') ?? '[]',
    ) as unknown[];
    expect(stored).toHaveLength(200);
    expect(JSON.stringify(stored)).not.toContain('"old"');
  });

  it('is cleared on sign-out', () => {
    dismissConnectorOffer('reply-1');
    clearConnectorOfferDismissals();
    expect(connectorOfferDismissed('reply-1')).toBe(false);
  });

  it('ignores a malformed list', () => {
    window.localStorage.setItem('agi.connector-offer.dismissed', '{"not":"a list"}');
    expect(connectorOfferDismissed('reply-1')).toBe(false);
  });
});
