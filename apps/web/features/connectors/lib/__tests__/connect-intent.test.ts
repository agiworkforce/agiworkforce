import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => ({ shell: null as string | null }));
vi.mock('@agiworkforce/local-runtime-contract', () => ({
  getHostBridge: () => (host.shell ? { shell: host.shell } : null),
}));

import {
  beginConnectIntent,
  captureConnectIntentReturn,
  consumeConnectIntentReturn,
  consumeConnectLandingOutcome,
  peekConnectIntent,
  readConnectLandingParams,
  resetConnectIntentForTests,
  setConnectIntentAccount,
  subscribeConnectIntentReturn,
  supersedeConnectIntent,
  takeConnectIntent,
  withConnectIntentParam,
} from '../connect-intent';

const TARGET = { conversationId: 'conv-1', messageId: 'msg-1' };
const TEN_MINUTES = 10 * 60 * 1000;

beforeEach(() => {
  host.shell = null;
  resetConnectIntentForTests();
  setConnectIntentAccount('user-1');
});
afterEach(() => resetConnectIntentForTests());

describe('connect intent', () => {
  it('mints a 32-hex nonce bound to the message and connector, kept in this tab', () => {
    const intent = beginConnectIntent('notion', TARGET, 1_000);
    expect(intent).not.toBeNull();
    if (!intent) return;
    expect(intent.nonce).toMatch(/^[0-9a-f]{32}$/);
    expect(peekConnectIntent(1_000)).toEqual({
      ...TARGET,
      userId: 'user-1',
      connectorId: 'notion',
      nonce: intent.nonce,
      createdAt: 1_000,
    });
    expect(window.sessionStorage.getItem('agi.connector-connect-intent')).toContain(intent.nonce);
  });

  it('expires after ten minutes and is cleared on read', () => {
    beginConnectIntent('notion', TARGET, 0);
    expect(peekConnectIntent(TEN_MINUTES)).not.toBeNull();
    expect(peekConnectIntent(TEN_MINUTES + 1)).toBeNull();
    expect(peekConnectIntent(0)).toBeNull();
  });

  it('is taken once, and only with its own nonce', () => {
    const intent = beginConnectIntent('notion', TARGET);
    expect(takeConnectIntent('f'.repeat(32))).toBeNull();
    expect(takeConnectIntent(intent?.nonce ?? '')?.messageId).toBe('msg-1');
    expect(takeConnectIntent(intent?.nonce ?? '')).toBeNull();
  });

  it('a newer press replaces the older intent', () => {
    const first = beginConnectIntent('notion', TARGET);
    const second = beginConnectIntent('linear', { conversationId: 'conv-1', messageId: 'msg-2' });
    expect(takeConnectIntent(first?.nonce ?? '')).toBeNull();
    expect(takeConnectIntent(second?.nonce ?? '')?.connectorId).toBe('linear');
  });

  it('a connection started elsewhere for the same connector supersedes it', () => {
    beginConnectIntent('notion', TARGET);
    supersedeConnectIntent('linear');
    expect(peekConnectIntent()).not.toBeNull();
    supersedeConnectIntent('notion');
    expect(peekConnectIntent()).toBeNull();
  });

  it('lives in memory in the desktop window, never in storage', () => {
    host.shell = 'electron';
    const intent = beginConnectIntent('notion', TARGET);
    expect(window.sessionStorage.getItem('agi.connector-connect-intent')).toBeNull();
    expect(peekConnectIntent()?.nonce).toBe(intent?.nonce);
  });

  it('adds the nonce to the return path, keeping its query and hash', () => {
    expect(withConnectIntentParam('/chat/c1?x=1#m', 'ab'.repeat(16))).toBe(
      `/chat/c1?x=1&connect_intent=${'ab'.repeat(16)}#m`,
    );
  });

  it('notes a return once per nonce and hands it to a late subscriber', () => {
    const nonce = 'cd'.repeat(16);
    const listener = vi.fn();
    const params = new URLSearchParams({
      connector: 'notion',
      status: 'connected',
      connect_intent: nonce,
    });
    captureConnectIntentReturn(params);
    captureConnectIntentReturn(params);
    const unsubscribe = subscribeConnectIntentReturn(listener);
    expect(consumeConnectIntentReturn()).toEqual({
      nonce,
      connectorId: 'notion',
      status: 'connected',
    });
    expect(consumeConnectIntentReturn()).toBeNull();
    captureConnectIntentReturn(params);
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });

  it('ignores a return without a well-formed nonce', () => {
    captureConnectIntentReturn(new URLSearchParams({ status: 'connected', connect_intent: 'x' }));
    expect(consumeConnectIntentReturn()).toBeNull();
  });

  it('starts no continuation without a signed-in account', () => {
    setConnectIntentAccount(null);
    expect(beginConnectIntent('notion', TARGET)).toBeNull();
    expect(peekConnectIntent()).toBeNull();
  });

  it('a sign-out or a different account clears the intent', () => {
    beginConnectIntent('notion', TARGET);
    setConnectIntentAccount('user-1');
    expect(peekConnectIntent()).not.toBeNull();
    setConnectIntentAccount('user-2');
    expect(peekConnectIntent()).toBeNull();
    setConnectIntentAccount('user-1');
    beginConnectIntent('notion', TARGET);
    setConnectIntentAccount(null);
    expect(peekConnectIntent()).toBeNull();
  });

  it('removes the sign-in result and the nonce from the address on landing, keeping the rest', () => {
    const nonce = 'ef'.repeat(16);
    window.history.replaceState(
      null,
      '',
      `/chat/c1?tab=files&connector=notion&status=connected&connect_intent=${nonce}#m`,
    );
    readConnectLandingParams();
    expect(`${window.location.pathname}${window.location.search}${window.location.hash}`).toBe(
      '/chat/c1?tab=files#m',
    );
    expect(consumeConnectLandingOutcome()?.get('status')).toBe('connected');
    expect(consumeConnectLandingOutcome()).toBeNull();
    expect(consumeConnectIntentReturn()).toEqual({
      nonce,
      connectorId: 'notion',
      status: 'connected',
    });
  });

  it('leaves a bare status that belongs to another flow alone', () => {
    window.history.replaceState(null, '', '/billing?status=success');
    readConnectLandingParams();
    expect(window.location.search).toBe('?status=success');
    expect(consumeConnectLandingOutcome()).toBeNull();
  });
});
