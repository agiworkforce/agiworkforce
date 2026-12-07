import { describe, expect, it } from 'vitest';

import {
  CONNECTOR_CONNECT_INTENT_PATH,
  connectIntentOfReturnPath,
  connectorConnectIntentPath,
  encodeConnectorOfferHeader,
  isConnectorConnectIntentNonce,
  readConnectorOffer,
  readConnectorOfferHeader,
} from '../connector-offer';

const NONCE = 'a1'.repeat(16);

describe('connector offer header', () => {
  it('round-trips an offer', () => {
    const offer = [
      { id: 'notion', state: 'connect' as const },
      { id: 'gmail', state: 'coming_soon' as const },
    ];
    expect(readConnectorOfferHeader(encodeConnectorOfferHeader(offer))).toEqual(offer);
  });

  it('refuses malformed, oversized, duplicate and unknown-state offers', () => {
    expect(readConnectorOfferHeader(null)).toBeNull();
    expect(readConnectorOfferHeader('not json')).toBeNull();
    expect(readConnectorOfferHeader('[]')).toBeNull();
    expect(readConnectorOfferHeader(JSON.stringify([{ id: 'notion', state: 'send' }]))).toBeNull();
    expect(readConnectorOfferHeader(JSON.stringify([{ id: '../x', state: 'connect' }]))).toBeNull();
    expect(
      readConnectorOffer([
        { id: 'notion', state: 'connect' },
        { id: 'notion', state: 'upgrade' },
      ]),
    ).toBeNull();
    expect(
      readConnectorOffer(['a', 'b', 'c', 'd'].map((id) => ({ id, state: 'connect' }))),
    ).toBeNull();
    expect(readConnectorOffer([{ id: 'notion', state: 'connect', href: '/x' }])).toBeNull();
    expect(readConnectorOfferHeader('x'.repeat(2_000))).toBeNull();
  });
});

describe('connect intent', () => {
  it('accepts only a 32-character lowercase hex nonce', () => {
    expect(isConnectorConnectIntentNonce(NONCE)).toBe(true);
    expect(isConnectorConnectIntentNonce(NONCE.toUpperCase())).toBe(false);
    expect(isConnectorConnectIntentNonce(NONCE.slice(1))).toBe(false);
    expect(isConnectorConnectIntentNonce(undefined)).toBe(false);
  });

  it('reads the nonce a stored return path carries, and nothing else', () => {
    expect(connectIntentOfReturnPath(`/chat/abc?x=1&connect_intent=${NONCE}`)).toBe(NONCE);
    expect(connectIntentOfReturnPath(`/chat/abc?connect_intent=${NONCE}#end`)).toBe(NONCE);
    expect(connectIntentOfReturnPath('/chat/abc')).toBeNull();
    expect(connectIntentOfReturnPath(`/chat/abc#connect_intent=${NONCE}`)).toBeNull();
    expect(connectIntentOfReturnPath('/chat/abc?connect_intent=zz')).toBeNull();
  });

  it('builds the confirmation path', () => {
    expect(
      connectorConnectIntentPath({
        connectorId: 'notion',
        nonce: NONCE,
        conversationId: 'c1',
        messageId: 'm1',
      }),
    ).toBe(
      `${CONNECTOR_CONNECT_INTENT_PATH}?connectorId=notion&connect_intent=${NONCE}&conversationId=c1&messageId=m1`,
    );
  });
});
