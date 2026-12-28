'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  SUPPORT_CUSTOMER_MESSAGE_MAX_CHARS,
  type SupportConversationView,
  type SupportEscalateRequest,
  type SupportFeedbackRequest,
  type SupportMessageView,
  type SupportResponseCommitment,
} from '@agiworkforce/cloud-contracts/support';
import {
  isBrowserUserActive,
  isBrowserUserWatching,
  subscribeBrowserActivity,
} from '@agiworkforce/client-runtime';
import {
  closeSupportConversation,
  createSupportConversation,
  escalateSupportConversation,
  newSupportClientId,
  readSupportThread,
  sendSupportFeedback,
  sendSupportMessage,
  type SupportAnswer,
  type SupportRequestFailure,
  type SupportResult,
} from '../lib/conversation-client';
import { isDesktopHost } from '@/features/desktop-host/lib/host';
import { subscribeToClerkSessionChange } from '@/lib/clerk-session';
import {
  browserAccount,
  currentAsker,
  namedAsker,
  type Asker,
  type BrowserAccount,
} from '../lib/browser-account';
import { markConversationSeen, markOwnRowsSeen } from '../lib/last-seen';
import { useShownAccount } from './useShownAccount';

export type OutgoingStatus = 'sending' | 'failed';

export interface OutgoingMessage {
  clientMessageId: string;
  body: string;
  status: OutgoingStatus;
  failure: SupportRequestFailure | null;
}

interface WrittenMessage extends OutgoingMessage {
  /** Who was signed in when it was written. */
  author: Asker;
}

/**
 * What of the unsent messages stays when `now` has the browser. Another account's words go, and so
 * do words of which nobody can tell whose they are. A visitor who signs in takes theirs along, and
 * a session that ended leaves them for its return.
 */
function unsentFor(now: Asker, items: WrittenMessage[]): WrittenMessage[] {
  if (now.account == null || items.every((item) => item.author.account === now.account)) {
    return items;
  }
  return items.flatMap((item) => {
    const { account } = namedAsker(item.author, now);
    return account === null || account === now.account ? [{ ...item, author: now }] : [];
  });
}

export type ThreadLoad = 'idle' | 'loading' | 'ready' | 'missing' | 'error';

export interface SupportThreadOptions {
  conversationId: string | null;
  /** Only an open messenger polls; a closed one keeps its state and stops asking. */
  active: boolean;
  surface: 'app' | 'marketing';
  /**
   * A signed single-conversation token from an email link, held in memory only.
   * It grants reading and replying; escalate, feedback and close need the owner.
   */
  accessToken?: string | null;
  onConversationCreated: (conversationId: string) => void;
}

export interface SupportThread {
  conversation: SupportConversationView | null;
  messages: SupportMessageView[];
  outgoing: OutgoingMessage[];
  load: ThreadLoad;
  loadFailure: SupportRequestFailure | null;
  /** The assistant is writing an answer the server has not stored yet. */
  assistantPending: boolean;
  pollFailure: SupportRequestFailure | null;
  send: (body: string) => void;
  retry: (clientMessageId: string) => void;
  discard: (clientMessageId: string) => void;
  reload: () => void;
  escalate: (
    request: SupportEscalateRequest,
  ) => Promise<
    SupportResult<{ commitment: SupportResponseCommitment | null; alreadyOpen: boolean }>
  >;
  feedback: (request: SupportFeedbackRequest) => Promise<SupportResult<unknown>>;
  close: (outcome: 'resolved' | 'no_longer_needed') => Promise<SupportResult<unknown>>;
}

/** Used only until the server's first answer names its own interval. */
const FIRST_POLL_INTERVAL_MS = 4_000;
const MAX_FAILURE_BACKOFF_MS = 60_000;
/** How long after the last message, either way, the thread is read at the server's pace. */
const LIVE_WINDOW_MS = 2 * 60_000;
/** After that, a quiet thread is read less often, then least often once it has been quiet a while. */
const QUIET_POLL_MS = 15_000;
const QUIET_FOR_LONG_MS = 10 * 60_000;
const IDLE_POLL_MS = 30_000;

export interface PollScheduleInput {
  /** The server's interval (D-2026-12-13-09), the fastest the thread is ever read. */
  hintMs: number;
  assistantPending: boolean;
  /** Since the last message arrived or was sent. */
  msSinceActivity: number;
  /** Consecutive failed reads. */
  failures: number;
}

/**
 * When to read the thread next. At the server's pace only while an answer is
 * being written or something was said in the last two minutes; a quiet thread
 * backs off to 15 s, then 30 s. At 100,000 open messengers the difference is
 * the database: a quiet thread costs 2 reads a minute instead of 20.
 */
export function nextPollDelay({
  hintMs,
  assistantPending,
  msSinceActivity,
  failures,
}: PollScheduleInput): number {
  const base =
    assistantPending || msSinceActivity < LIVE_WINDOW_MS
      ? hintMs
      : Math.max(hintMs, msSinceActivity < QUIET_FOR_LONG_MS ? QUIET_POLL_MS : IDLE_POLL_MS);
  return failures > 0 ? Math.min(MAX_FAILURE_BACKOFF_MS, base * 2 ** failures) : base;
}

const PENDING_CREATE_KEY = 'agi.support.pending-conversation.v1';

function mergeMessages(
  current: readonly SupportMessageView[],
  incoming: readonly SupportMessageView[],
): SupportMessageView[] {
  if (incoming.length === 0) return current as SupportMessageView[];
  const bySeq = new Map<number, SupportMessageView>();
  for (const message of current) bySeq.set(message.seq, message);
  for (const message of incoming) bySeq.set(message.seq, message);
  return [...bySeq.values()].sort((left, right) => left.seq - right.seq);
}

function pendingConversationId(): string {
  try {
    const existing = window.sessionStorage.getItem(PENDING_CREATE_KEY);
    if (existing) return existing;
    const created = newSupportClientId();
    window.sessionStorage.setItem(PENDING_CREATE_KEY, created);
    return created;
  } catch {
    return newSupportClientId();
  }
}

function clearPendingConversationId(): void {
  try {
    window.sessionStorage.removeItem(PENDING_CREATE_KEY);
  } catch {
    // Storage blocked: the next start simply uses a new id.
  }
}

export function useSupportThread({
  conversationId,
  active,
  surface,
  accessToken = null,
  onConversationCreated,
}: SupportThreadOptions): SupportThread {
  const [conversation, setConversation] = useState<SupportConversationView | null>(null);
  const [messages, setMessages] = useState<SupportMessageView[]>([]);
  const [outgoing, setOutgoing] = useState<WrittenMessage[]>([]);
  const [load, setLoad] = useState<ThreadLoad>(conversationId ? 'loading' : 'ready');
  const [loadFailure, setLoadFailure] = useState<SupportRequestFailure | null>(null);
  const [pollFailure, setPollFailure] = useState<SupportRequestFailure | null>(null);

  /**
   * How far the thread has been read. Only a read moves it: what a send, a request for a
   * person or a close answers with can lie past rows somebody else wrote in the meantime.
   */
  const cursorRef = useRef(0);
  const intervalRef = useRef(FIRST_POLL_INTERVAL_MS);
  const lastActivityRef = useRef(0);
  const assistantPendingRef = useRef(false);
  const failuresRef = useRef(0);
  const conversationIdRef = useRef(conversationId);
  const messagesRef = useRef<SupportMessageView[]>([]);
  messagesRef.current = messages;
  const onCreatedRef = useRef(onConversationCreated);
  onCreatedRef.current = onConversationCreated;
  const [pollNonce, setPollNonce] = useState(0);
  const createdHereRef = useRef<string | null>(null);
  const { noteShown, noteCleared } = useShownAccount(active, () => {
    startOver();
  });

  useEffect(() => {
    const look = () => setOutgoing((current) => unsentFor(currentAsker(), current));
    look();
    return subscribeToClerkSessionChange(look);
  }, []);

  const applyMessages = useCallback((incoming: readonly SupportMessageView[]) => {
    if (incoming.length === 0) return;
    // When the newest message was written, not when this tab read it: opening
    // an old conversation is not activity.
    for (const message of incoming) {
      const at = Date.parse(message.createdAt);
      if (Number.isFinite(at)) {
        lastActivityRef.current = Math.max(lastActivityRef.current, Math.min(at, Date.now()));
      }
    }
    setMessages((current) => mergeMessages(current, incoming));
    const delivered = new Set(
      incoming.flatMap((message) =>
        message.author === 'user' && message.clientMessageId ? [message.clientMessageId] : [],
      ),
    );
    if (delivered.size > 0) {
      setOutgoing((current) => current.filter((item) => !delivered.has(item.clientMessageId)));
    }
  }, []);

  const applyConversation = useCallback(
    (next: SupportConversationView, account: BrowserAccount) => {
      assistantPendingRef.current = next.assistantPending && next.handler === 'ai';
      noteShown(account);
      setConversation(next);
    },
    [noteShown],
  );

  const forgetRead = useCallback(() => {
    cursorRef.current = 0;
    noteCleared();
    assistantPendingRef.current = false;
    setConversation(null);
    setMessages([]);
  }, [noteCleared]);

  /** Somebody else has the browser: the thread is read again as theirs. */
  const startOver = useCallback(() => {
    forgetRead();
    setLoad('loading');
    setPollNonce((nonce) => nonce + 1);
  }, [forgetRead]);

  // A different conversation starts from nothing: its own cursor, thread and outbox.
  useEffect(() => {
    conversationIdRef.current = conversationId;
    if (conversationId && conversationId === createdHereRef.current) return;
    forgetRead();
    failuresRef.current = 0;
    intervalRef.current = FIRST_POLL_INTERVAL_MS;
    lastActivityRef.current = 0;
    setOutgoing([]);
    setPollFailure(null);
    setLoadFailure(null);
    setLoad(conversationId ? 'loading' : 'ready');
  }, [conversationId, forgetRead]);

  const fetchNew = useCallback(
    async (id: string, signal: AbortSignal): Promise<boolean> => {
      let hasMore = true;
      while (hasMore) {
        const result = await readSupportThread(id, cursorRef.current, signal, accessToken);
        if (signal.aborted || conversationIdRef.current !== id) return false;
        if (!result.ok) {
          if (result.failure.kind === 'account_changed') {
            startOver();
            return false;
          }
          if (result.failure.kind === 'not_found') {
            // Whoever asks now may not be who read it, so none of it stays on the screen.
            forgetRead();
            setLoad('missing');
            setLoadFailure(result.failure);
            return false;
          }
          failuresRef.current += 1;
          setPollFailure(result.failure);
          setLoad((current) => (current === 'loading' ? 'error' : current));
          setLoadFailure((current) => current ?? result.failure);
          return false;
        }
        const page = result.data;
        failuresRef.current = 0;
        setPollFailure(null);
        setLoadFailure(null);
        intervalRef.current = page.pollIntervalMs > 0 ? page.pollIntervalMs : intervalRef.current;
        cursorRef.current = Math.max(cursorRef.current, page.nextAfter);
        applyConversation(page.conversation, result.asker.account);
        applyMessages(page.messages);
        setLoad('ready');
        hasMore = page.hasMore && page.messages.length > 0;
      }
      return true;
    },
    [accessToken, applyConversation, applyMessages, forgetRead, startOver],
  );

  // Cursor polling (D-2026-12-13-09): only while the messenger is open and the
  // tab is visible, at the server's interval, backing off after failures. A
  // quiet thread nobody is looking at is read again on the next touch.
  useEffect(() => {
    if (!conversationId || !active) return;
    const id = conversationId;
    const controller = new AbortController();
    let timer: number | null = null;
    let reading = false;
    let stopped = false;

    const leftOpen = () =>
      !assistantPendingRef.current &&
      Date.now() - lastActivityRef.current >= QUIET_FOR_LONG_MS &&
      !isBrowserUserWatching();

    const schedule = () => {
      reading = false;
      if (stopped) return;
      if (timer !== null) window.clearTimeout(timer);
      timer = null;
      if (document.visibilityState === 'hidden' || leftOpen()) return;
      const delay = nextPollDelay({
        hintMs: intervalRef.current,
        assistantPending: assistantPendingRef.current,
        msSinceActivity: Date.now() - lastActivityRef.current,
        failures: failuresRef.current,
      });
      timer = window.setTimeout(tick, delay);
    };

    const tick = () => {
      timer = null;
      reading = true;
      void fetchNew(id, controller.signal)
        .catch(() => undefined)
        .finally(schedule);
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (reading) return;
        if (timer !== null) window.clearTimeout(timer);
        tick();
      } else if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    };

    tick();
    const stopActivity = subscribeBrowserActivity(() => {
      if (isBrowserUserActive() && timer === null && !reading) tick();
    });
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onVisibility);
    return () => {
      stopped = true;
      controller.abort();
      if (timer !== null) window.clearTimeout(timer);
      stopActivity();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onVisibility);
    };
  }, [conversationId, active, fetchNew, pollNonce]);

  // What the customer has seen, so the conversation list can mark new replies.
  useEffect(() => {
    if (!active || !conversation) return;
    markConversationSeen(conversation.id, cursorRef.current);
  }, [active, conversation]);

  const ensureConversation = useCallback(
    async (asker: Asker): Promise<SupportAnswer<string>> => {
      const existing = conversationIdRef.current;
      if (existing) return { ok: true, data: existing, asker };
      const pagePath = window.location.pathname;
      const created = await createSupportConversation(
        {
          clientConversationId: pendingConversationId(),
          surface,
          productSurface: isDesktopHost() ? 'desktop' : 'web',
          ...(pagePath.length <= 500 ? { pagePath } : {}),
        },
        asker,
      );
      if (!created.ok) return created;
      clearPendingConversationId();
      const id = created.data.conversation.id;
      createdHereRef.current = id;
      conversationIdRef.current = id;
      applyConversation(created.data.conversation, created.asker.account);
      onCreatedRef.current(id);
      return { ok: true, data: id, asker: created.asker };
    },
    [applyConversation, surface],
  );

  const deliver = useCallback(
    async ({ clientMessageId, body, author }: WrittenMessage) => {
      setOutgoing((current) =>
        current.map((item) =>
          item.clientMessageId === clientMessageId
            ? { ...item, status: 'sending', failure: null }
            : item,
        ),
      );
      const markFailed = (reason: SupportRequestFailure) => {
        const failure: SupportRequestFailure =
          reason.kind === 'account_changed' && browserAccount() === null
            ? { kind: 'unauthorized' }
            : reason;
        setOutgoing((current) =>
          current.map((item) =>
            item.clientMessageId === clientMessageId
              ? { ...item, status: 'failed', failure }
              : item,
          ),
        );
      };

      const ensured = await ensureConversation(author);
      if (!ensured.ok) {
        markFailed(ensured.failure);
        return;
      }
      const id = ensured.data;

      const sent = await sendSupportMessage(
        id,
        { clientMessageId, body },
        accessToken,
        ensured.asker,
      );
      if (sent.ok) markOwnRowsSeen(id, [sent.data.message, ...sent.data.replies]);
      if (conversationIdRef.current !== id) return;
      if (!sent.ok) {
        markFailed(sent.failure);
        return;
      }
      const response = sent.data;
      applyConversation(response.conversation, sent.asker.account);
      applyMessages([response.message, ...response.replies]);
      setOutgoing((current) => current.filter((item) => item.clientMessageId !== clientMessageId));
      setLoad('ready');
      setPollNonce((nonce) => nonce + 1);
    },
    [accessToken, applyConversation, applyMessages, ensureConversation],
  );

  const send = useCallback(
    (raw: string) => {
      const body = raw.trim().slice(0, SUPPORT_CUSTOMER_MESSAGE_MAX_CHARS);
      if (!body) return;
      lastActivityRef.current = Date.now();
      const written: WrittenMessage = {
        clientMessageId: newSupportClientId(),
        body,
        status: 'sending',
        failure: null,
        author: currentAsker(),
      };
      setOutgoing((current) => [...current, written]);
      void deliver(written);
    },
    [deliver],
  );

  const outgoingRef = useRef(outgoing);
  outgoingRef.current = outgoing;

  const retry = useCallback(
    (clientMessageId: string) => {
      const unsent = unsentFor(currentAsker(), outgoingRef.current);
      setOutgoing(unsent);
      const item = unsent.find((entry) => entry.clientMessageId === clientMessageId);
      if (!item || item.status === 'sending') return;
      void deliver(item);
    },
    [deliver],
  );

  const discard = useCallback((clientMessageId: string) => {
    setOutgoing((current) => current.filter((item) => item.clientMessageId !== clientMessageId));
  }, []);

  const reload = useCallback(() => {
    failuresRef.current = 0;
    setLoad((current) => (current === 'error' || current === 'missing' ? 'loading' : current));
    setPollNonce((nonce) => nonce + 1);
  }, []);

  const escalate = useCallback(
    async (request: SupportEscalateRequest) => {
      const ensured = await ensureConversation(currentAsker());
      if (!ensured.ok) return ensured;
      const result = await escalateSupportConversation(ensured.data, request, ensured.asker);
      if (!result.ok) return result;
      const { message, events } = result.data;
      const written = message ? [message, ...events] : events;
      markOwnRowsSeen(ensured.data, written);
      applyConversation(result.data.conversation, result.asker.account);
      applyMessages(written);
      setPollNonce((nonce) => nonce + 1);
      return {
        ok: true as const,
        data: { commitment: result.data.commitment, alreadyOpen: result.data.alreadyOpen },
      };
    },
    [applyConversation, applyMessages, ensureConversation],
  );

  const feedback = useCallback(async (request: SupportFeedbackRequest) => {
    const id = conversationIdRef.current;
    if (!id) return { ok: false as const, failure: { kind: 'not_found' as const } };
    return sendSupportFeedback(id, request);
  }, []);

  const close = useCallback(
    async (outcome: 'resolved' | 'no_longer_needed') => {
      const id = conversationIdRef.current;
      if (!id) return { ok: false as const, failure: { kind: 'not_found' as const } };
      const result = await closeSupportConversation(id, { outcome });
      if (!result.ok) return result;
      markOwnRowsSeen(id, result.data.events);
      applyConversation(result.data.conversation, result.asker.account);
      applyMessages(result.data.events);
      setPollNonce((nonce) => nonce + 1);
      return result;
    },
    [applyConversation, applyMessages],
  );

  const assistantPending = conversation?.assistantPending === true && conversation.handler === 'ai';

  return {
    conversation,
    messages,
    outgoing,
    load,
    loadFailure,
    assistantPending,
    pollFailure,
    send,
    retry,
    discard,
    reload,
    escalate,
    feedback,
    close,
  };
}
