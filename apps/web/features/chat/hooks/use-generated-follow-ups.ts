'use client';

import { useEffect, useRef, useState } from 'react';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS } from '@agiworkforce/unified-chat/follow-ups';

const NO_SUGGESTIONS: readonly string[] = [];

function useIdleReveal(messageId: string | undefined, ready: boolean, typing: boolean): boolean {
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const cancelledRef = useRef<string | null>(null);

  useEffect(() => {
    if (!ready) {
      cancelledRef.current = null;
      setRevealedId(null);
    }
  }, [ready]);

  useEffect(() => {
    if (!typing || !messageId || !ready) return;
    cancelledRef.current = messageId;
    setRevealedId(null);
  }, [typing, messageId, ready]);

  useEffect(() => {
    if (!ready || !messageId || typing) return;
    if (cancelledRef.current === messageId) return;
    const timer = setTimeout(() => setRevealedId(messageId), FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [ready, messageId, typing]);

  return ready && messageId !== undefined && revealedId === messageId && !typing;
}

/**
 * Ask the server for the follow-ups grounded in one answer, at most once per
 * turn. The server caches its own result on the message, so a reload
 * costs a read rather than a second generation; the ref below keeps a single
 * mounted transcript from asking twice for the same turn. Nothing is asked
 * for, and nothing is shown, until the reader has been idle for the follow-up
 * delay after the answer settled; typing in the composer drops the answer's
 * suggestions for good, and leaving the chat cancels the wait. `declined`
 * reports that the server judged the answer to raise nothing to ask next, so
 * no stand-in question should be shown for it either.
 */
export function useGeneratedFollowUps(params: {
  conversationId: string | null | undefined;
  messageId: string | undefined;
  enabled: boolean;
  cached?: readonly string[] | undefined;
  typing?: boolean;
  generate?: boolean;
}): { suggestions: readonly string[]; pending: boolean; revealed: boolean; declined: boolean } {
  const {
    conversationId,
    messageId,
    enabled: ready,
    cached,
    typing = false,
    generate = true,
  } = params;
  const revealed = useIdleReveal(messageId, ready, typing);
  const enabled = revealed && generate;
  const [suggestions, setSuggestions] = useState<readonly string[]>(cached ?? NO_SUGGESTIONS);
  const [pendingMessageId, setPendingMessageId] = useState<string | null>(null);
  const [declinedMessageId, setDeclinedMessageId] = useState<string | null>(null);
  const requestedRef = useRef<string | null>(null);

  useEffect(() => {
    setSuggestions(cached ?? NO_SUGGESTIONS);
  }, [cached, messageId]);

  useEffect(() => {
    if (!enabled || !conversationId || !messageId) return;
    if (cached) return;
    if (requestedRef.current === messageId) return;
    requestedRef.current = messageId;
    setPendingMessageId(messageId);

    const controller = new AbortController();
    let settled = false;
    void (async () => {
      try {
        const response = await fetch(
          `/api/chat/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/follow-ups`,
          {
            method: 'POST',
            headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
            signal: controller.signal,
          },
        );
        if (!response.ok) return;
        const body = (await response.json()) as { suggestions?: unknown; declined?: unknown };
        const next = Array.isArray(body.suggestions)
          ? body.suggestions.filter((entry): entry is string => typeof entry === 'string')
          : [];
        if (next.length > 0) setSuggestions(next);
        else if (body.declined === true) setDeclinedMessageId(messageId);
      } catch {
        // The static matcher still renders; a failed nicety must not surface
        // as an error over an answer the reader already has.
      } finally {
        settled = true;
        if (!controller.signal.aborted) setPendingMessageId(null);
      }
    })();

    return () => {
      controller.abort();
      if (settled) return;
      if (requestedRef.current === messageId) requestedRef.current = null;
      setPendingMessageId(null);
    };
  }, [cached, conversationId, enabled, messageId]);

  return {
    suggestions,
    revealed,
    pending: enabled && messageId !== undefined && pendingMessageId === messageId,
    declined: messageId !== undefined && declinedMessageId === messageId,
  };
}
