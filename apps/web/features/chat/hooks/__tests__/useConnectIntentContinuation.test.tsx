import { StrictMode, type ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type IdentityClientModule = typeof import('@/lib/identity/client');

const host = vi.hoisted(() => ({ shell: null as string | null }));
vi.mock('@agiworkforce/local-runtime-contract', () => ({
  getHostBridge: () => (host.shell ? { shell: host.shell } : null),
}));
const identity = vi.hoisted(() => ({
  state: { isLoaded: true, isSignedIn: true, user: { id: 'user-1' } as { id: string } | null },
}));
vi.mock('@/lib/identity/client', async (importOriginal) => ({
  ...(await importOriginal<IdentityClientModule>()),
  useCurrentUser: () => identity.state,
}));

import {
  beginConnectIntent,
  peekConnectIntent,
  readConnectLandingParams,
  resetConnectIntentForTests,
  setConnectIntentAccount,
  type ConnectIntent,
} from '@/features/connectors/lib/connect-intent';
import {
  resetConnectIntentContinuationForTests,
  useConnectIntentContinuation,
  type ConnectIntentContinuationParams,
} from '../useConnectIntentContinuation';

const TRANSCRIPT = [
  { id: 'user-1-msg', role: 'user' },
  { id: 'reply-1', role: 'assistant' },
];
const TARGET = { conversationId: 'conv-1', messageId: 'reply-1' };
const CONTINUE = { completed: true, continueAutomatically: true };

/** Lands on the chat the way a sign-in return does: the page loads with these parameters. */
function landWith(query: Record<string, string>): void {
  window.history.replaceState(null, '', `/chat/conv-1?${new URLSearchParams(query).toString()}`);
  readConnectLandingParams();
}

function mint(connectorId = 'notion'): ConnectIntent {
  setConnectIntentAccount('user-1');
  const intent = beginConnectIntent(connectorId, TARGET);
  if (!intent) throw new Error('no intent');
  return intent;
}

function mount(
  overrides: Partial<ConnectIntentContinuationParams> = {},
  options: { strict?: boolean } = {},
) {
  const regenerate = vi.fn();
  const checkCompleted = vi.fn(async () => CONTINUE);
  const params: ConnectIntentContinuationParams = {
    conversationId: 'conv-1',
    messages: TRANSCRIPT,
    isStreaming: false,
    regenerate,
    checkCompleted,
    ...overrides,
  };
  const wrapper = options.strict
    ? ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>
    : undefined;
  const hook = renderHook(
    (props: ConnectIntentContinuationParams) => useConnectIntentContinuation(props),
    { initialProps: params, ...(wrapper ? { wrapper } : {}) },
  );
  return {
    hook,
    params,
    regenerate: params.regenerate as typeof regenerate,
    checkCompleted: params.checkCompleted as typeof checkCompleted,
  };
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  host.shell = null;
  identity.state = { isLoaded: true, isSignedIn: true, user: { id: 'user-1' } };
  resetConnectIntentForTests();
  resetConnectIntentContinuationForTests();
  window.history.replaceState(null, '', '/chat/conv-1');
});
afterEach(() => {
  resetConnectIntentForTests();
});

describe('useConnectIntentContinuation on web', () => {
  it('continues the reply once after its own card’s sign-in returns connected', async () => {
    const intent = mint();
    landWith({ connector: 'notion', status: 'connected', connect_intent: intent.nonce });
    expect(window.location.search).toBe('');

    const { regenerate, checkCompleted, hook, params } = mount();
    await waitFor(() => expect(regenerate).toHaveBeenCalledWith('reply-1'));
    expect(checkCompleted).toHaveBeenCalledWith(intent);
    expect(peekConnectIntent()).toBeNull();

    hook.rerender({ ...params, messages: [...TRANSCRIPT] });
    await settle();
    expect(regenerate).toHaveBeenCalledTimes(1);
  });

  it('fires at most once under StrictMode double effects', async () => {
    const intent = mint();
    landWith({ connector: 'notion', status: 'connected', connect_intent: intent.nonce });
    const { regenerate } = mount({}, { strict: true });
    await waitFor(() => expect(regenerate).toHaveBeenCalled());
    await settle();
    expect(regenerate).toHaveBeenCalledTimes(1);
  });

  it('does not fire again after a page refresh', async () => {
    const intent = mint();
    landWith({ connector: 'notion', status: 'connected', connect_intent: intent.nonce });
    const first = mount();
    await waitFor(() => expect(first.regenerate).toHaveBeenCalledTimes(1));
    first.hook.unmount();

    // A reload starts with fresh modules and re-reads an address the browser
    // may have restored; only the tab's storage survives, and it no longer
    // holds the intent.
    expect(window.sessionStorage.getItem('agi.connector-connect-intent')).toBeNull();
    resetConnectIntentForTests();
    resetConnectIntentContinuationForTests();
    landWith({ connector: 'notion', status: 'connected', connect_intent: intent.nonce });
    const second = mount();
    await settle();
    expect(second.checkCompleted).not.toHaveBeenCalled();
    expect(second.regenerate).not.toHaveBeenCalled();
  });

  it('never fires from an address alone', async () => {
    landWith({ connector: 'notion', status: 'connected', connect_intent: 'ab'.repeat(16) });
    const { regenerate, checkCompleted } = mount();
    await settle();
    expect(checkCompleted).not.toHaveBeenCalled();
    expect(regenerate).not.toHaveBeenCalled();
  });

  it('never fires from a return carrying another tab’s nonce', async () => {
    mint();
    landWith({ connector: 'notion', status: 'connected', connect_intent: 'ab'.repeat(16) });
    const { regenerate, checkCompleted } = mount();
    await settle();
    expect(checkCompleted).not.toHaveBeenCalled();
    expect(regenerate).not.toHaveBeenCalled();
    expect(peekConnectIntent()).not.toBeNull();
  });

  it('does not fire for a stale intent after another account signs in to the same tab', async () => {
    const intent = mint();
    identity.state = { isLoaded: true, isSignedIn: true, user: { id: 'user-2' } };
    landWith({ connector: 'notion', status: 'connected', connect_intent: intent.nonce });
    const { regenerate, checkCompleted } = mount();
    await settle();
    expect(checkCompleted).not.toHaveBeenCalled();
    expect(regenerate).not.toHaveBeenCalled();
    expect(peekConnectIntent()).toBeNull();
  });

  it('clears the intent on sign-out', async () => {
    mint();
    identity.state = { isLoaded: true, isSignedIn: false, user: null };
    mount();
    await settle();
    expect(peekConnectIntent()).toBeNull();
  });

  it('does not fire when the server says this card’s sign-in did not complete, as after a Settings connect', async () => {
    const intent = mint();
    landWith({ connector: 'notion', status: 'connected', connect_intent: intent.nonce });
    const { regenerate, checkCompleted } = mount({
      checkCompleted: vi.fn(async () => ({ completed: false, continueAutomatically: false })),
    });
    await waitFor(() => expect(checkCompleted).toHaveBeenCalled());
    await settle();
    expect(regenerate).not.toHaveBeenCalled();
    expect(peekConnectIntent()).toBeNull();
  });

  it('never repeats an earlier write: a reply that changed something waits for Retry', async () => {
    const intent = mint();
    landWith({ connector: 'notion', status: 'connected', connect_intent: intent.nonce });
    const { regenerate, checkCompleted } = mount({
      checkCompleted: vi.fn(async () => ({ completed: true, continueAutomatically: false })),
    });
    await waitFor(() => expect(checkCompleted).toHaveBeenCalled());
    await settle();
    expect(regenerate).not.toHaveBeenCalled();
    expect(peekConnectIntent()).toBeNull();
  });

  it('clears the intent without asking the server when the sign-in was declined', async () => {
    const intent = mint();
    landWith({ connector: 'notion', status: 'denied', connect_intent: intent.nonce });
    const { regenerate, checkCompleted } = mount();
    await settle();
    expect(checkCompleted).not.toHaveBeenCalled();
    expect(regenerate).not.toHaveBeenCalled();
    expect(peekConnectIntent()).toBeNull();
  });

  it('does not fire for a connector other than the one the card asked for', async () => {
    const intent = mint();
    landWith({ connector: 'linear', status: 'connected', connect_intent: intent.nonce });
    const { regenerate, checkCompleted } = mount();
    await settle();
    expect(checkCompleted).not.toHaveBeenCalled();
    expect(regenerate).not.toHaveBeenCalled();
  });

  it('does not re-run a reply that is no longer the last one', async () => {
    const intent = mint();
    landWith({ connector: 'notion', status: 'connected', connect_intent: intent.nonce });
    const { regenerate, checkCompleted } = mount({
      messages: [
        ...TRANSCRIPT,
        { id: 'user-2-msg', role: 'user' },
        { id: 'reply-2', role: 'assistant' },
      ],
    });
    await waitFor(() => expect(checkCompleted).toHaveBeenCalled());
    await settle();
    expect(regenerate).not.toHaveBeenCalled();
    expect(peekConnectIntent()).toBeNull();
  });

  it('does not fire in a different conversation', async () => {
    const intent = mint();
    landWith({ connector: 'notion', status: 'connected', connect_intent: intent.nonce });
    const { regenerate, checkCompleted } = mount({ conversationId: 'conv-2' });
    await waitFor(() => expect(checkCompleted).toHaveBeenCalled());
    await settle();
    expect(regenerate).not.toHaveBeenCalled();
  });

  it('waits for a running reply to finish before continuing', async () => {
    const intent = mint();
    landWith({ connector: 'notion', status: 'connected', connect_intent: intent.nonce });
    const { hook, params, regenerate, checkCompleted } = mount({ isStreaming: true });
    await waitFor(() => expect(checkCompleted).toHaveBeenCalled());
    await settle();
    expect(regenerate).not.toHaveBeenCalled();
    hook.rerender({ ...params, isStreaming: false });
    await waitFor(() => expect(regenerate).toHaveBeenCalledTimes(1));
  });
});

describe('useConnectIntentContinuation in the desktop window', () => {
  it('checks on each focus and fires once the server confirms', async () => {
    host.shell = 'electron';
    mint();
    const checkCompleted = vi
      .fn()
      .mockResolvedValueOnce({ completed: false, continueAutomatically: false })
      .mockResolvedValue(CONTINUE);
    const { regenerate } = mount({ checkCompleted });

    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await waitFor(() => expect(checkCompleted).toHaveBeenCalledTimes(1));
    await settle();
    expect(regenerate).not.toHaveBeenCalled();
    expect(peekConnectIntent()).not.toBeNull();

    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await waitFor(() => expect(regenerate).toHaveBeenCalledWith('reply-1'));

    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await settle();
    expect(checkCompleted).toHaveBeenCalledTimes(2);
    expect(regenerate).toHaveBeenCalledTimes(1);
  });

  it('does nothing on focus when no card was pressed, as after a Settings connect', async () => {
    host.shell = 'electron';
    const { regenerate, checkCompleted } = mount();
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await settle();
    expect(checkCompleted).not.toHaveBeenCalled();
    expect(regenerate).not.toHaveBeenCalled();
  });
});
