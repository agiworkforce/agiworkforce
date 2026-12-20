'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CONNECTOR_CONNECT_INTENT_PATH,
  ConnectorConnectIntentResponseSchema,
  type ConnectorConnectIntentRequest,
  type ConnectorConnectIntentResponse,
} from '@agiworkforce/cloud-contracts';

import {
  clearConnectIntent,
  connectIntentInMemory,
  consumeConnectIntentReturn,
  peekConnectIntent,
  setConnectIntentAccount,
  subscribeConnectIntentReturn,
  takeConnectIntent,
  type ConnectIntent,
  type ConnectIntentReturn,
} from '@/features/connectors/lib/connect-intent';
import { clearConnectorOfferDismissals } from '@/features/connectors/lib/connector-offer-dismissals';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { useCurrentUser } from '@/lib/identity/client';

const CONNECTED_STATUS = 'connected';
const NOT_COMPLETED: ConnectorConnectIntentResponse = {
  completed: false,
  continueAutomatically: false,
};

export async function readConnectIntentCompleted(
  intent: ConnectIntent,
): Promise<ConnectorConnectIntentResponse> {
  try {
    const body: ConnectorConnectIntentRequest = {
      connectorId: intent.connectorId,
      nonce: intent.nonce,
      conversationId: intent.conversationId,
      messageId: intent.messageId,
    };
    const response = await fetch(CONNECTOR_CONNECT_INTENT_PATH, {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(body),
    });
    if (!response.ok) return NOT_COMPLETED;
    const parsed = ConnectorConnectIntentResponseSchema.safeParse(await response.json());
    return parsed.success ? parsed.data : NOT_COMPLETED;
  } catch {
    return NOT_COMPLETED;
  }
}

export interface ConnectIntentContinuationParams {
  conversationId: string | null;
  messages: ReadonlyArray<{ id: string; role: string }>;
  isStreaming: boolean;
  /** Re-runs the reply from the user message it answered. */
  regenerate: (messageId: string) => void;
  checkCompleted?: (intent: ConnectIntent) => Promise<ConnectorConnectIntentResponse>;
}

/** Nonces this page already continued, so a re-render or a second mount cannot fire twice. */
const continuedNonces = new Set<string>();

export function resetConnectIntentContinuationForTests(): void {
  continuedNonces.clear();
}

/**
 * Continues a reply once the app its Connect card asked for is connected,
 * on the person's own press and nothing else:
 *
 * - the intent must be the one this tab (or desktop window) minted on that
 *   press for the account still signed in, matched by its nonce, never by an
 *   address alone; the address is cleaned when the page loads;
 * - the server must confirm that this user's own authorization carrying that
 *   nonce completed with a grant, so a connection from Settings, another tab
 *   or another device does not count;
 * - the server must also find that the reply made no write or outward send
 *   before it stopped; otherwise connecting leaves the reply for the person's
 *   own Retry, so nothing is repeated unasked;
 * - the intent is deleted before the reply is re-run, so it fires at most
 *   once, and only while that reply is still the last one in its chat:
 *   re-running an earlier reply would roll back everything after it.
 *
 * In a browser the sign-in returns to the chat with the nonce in the address.
 * The desktop window sends sign-in to the system browser and is never
 * navigated, so it checks again each time the window regains focus until the
 * intent expires.
 */
export function useConnectIntentContinuation({
  conversationId,
  messages,
  isStreaming,
  regenerate,
  checkCompleted = readConnectIntentCompleted,
}: ConnectIntentContinuationParams): void {
  const { isLoaded, isSignedIn, user } = useCurrentUser();
  const accountId = isSignedIn ? (user?.id ?? null) : null;
  const [ready, setReady] = useState<ConnectIntent | null>(null);
  const checking = useRef(false);
  const checkRef = useRef(checkCompleted);
  checkRef.current = checkCompleted;
  const accountRef = useRef<string | null>(null);
  accountRef.current = isLoaded ? accountId : null;

  useEffect(() => {
    if (!isLoaded) return;
    setConnectIntentAccount(accountId);
    if (!accountId) {
      clearConnectIntent();
      clearConnectorOfferDismissals();
    }
  }, [isLoaded, accountId]);

  const confirm = useCallback(async (intent: ConnectIntent, finalAnswer: boolean) => {
    if (checking.current) return;
    if (!accountRef.current || intent.userId !== accountRef.current) return;
    checking.current = true;
    try {
      const answer = await checkRef.current(intent);
      if (!answer.completed) {
        if (finalAnswer) takeConnectIntent(intent.nonce);
        return;
      }
      const taken = takeConnectIntent(intent.nonce);
      if (taken && answer.continueAutomatically) setReady(taken);
    } finally {
      checking.current = false;
    }
  }, []);

  const onReturn = useCallback(
    (value: ConnectIntentReturn) => {
      const intent = peekConnectIntent();
      if (!intent || intent.nonce !== value.nonce || intent.connectorId !== value.connectorId) {
        return;
      }
      if (value.status !== CONNECTED_STATUS) {
        clearConnectIntent();
        return;
      }
      void confirm(intent, true);
    },
    [confirm],
  );

  useEffect(() => {
    if (!isLoaded || !accountId) return;
    const unsubscribe = subscribeConnectIntentReturn((value) => {
      consumeConnectIntentReturn();
      onReturn(value);
    });
    const pending = consumeConnectIntentReturn();
    if (pending) onReturn(pending);
    return unsubscribe;
  }, [isLoaded, accountId, onReturn]);

  useEffect(() => {
    if (!connectIntentInMemory()) return;
    const onFocus = () => {
      const intent = peekConnectIntent();
      if (intent) void confirm(intent, false);
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [confirm]);

  useEffect(() => {
    if (!ready) return;
    if (!conversationId || messages.length === 0) return;
    if (ready.conversationId !== conversationId || ready.userId !== accountId) {
      setReady(null);
      return;
    }
    if (isStreaming) return;
    setReady(null);
    const last = messages[messages.length - 1];
    if (!last || last.id !== ready.messageId || last.role !== 'assistant') return;
    if (continuedNonces.has(ready.nonce)) return;
    continuedNonces.add(ready.nonce);
    regenerate(ready.messageId);
  }, [ready, conversationId, messages, isStreaming, regenerate, accountId]);
}
