'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  CONNECTOR_OAUTH_START_PATH,
  IDEMPOTENCY_KEY_HEADER,
  MAIL_SENDS_METADATA_KEY,
  MailCapabilityResponseSchema,
  MailDraftSchema,
  MailSendResponseSchema,
  conversationMailPath,
  findMailPlaceholder,
  mailDraftFingerprintSource,
  mailSendRecordKey,
  parseMailRecipients,
  readMailSendRecords,
  type MailCapability,
  type MailSendErrorCode,
  type MailSendRecord,
  type MailSendRequest,
} from '@agiworkforce/cloud-contracts';
import {
  EmailSendContext,
  buildConnectHref,
  type EmailSendCapability,
} from '@agiworkforce/unified-chat';
import { useChatStore } from '@shared/stores/web-chat-store';

import { addCsrfHeaders } from '@/lib/client/csrf';

type SendCapability = Extract<EmailSendCapability, { state: 'send' }>;
type CardDraft = Parameters<SendCapability['send']>[0];
type CardRef = Parameters<SendCapability['send']>[1];
type SendResult = Awaited<ReturnType<SendCapability['send']>>;
type MessageScope = NonNullable<EmailSendCapability['message']>;
type PriorSend = Awaited<ReturnType<MessageScope['findSend']>>;

const IDEMPOTENCY_KEY_PREFIX = 'agi.mail.web';
const NOTHING_TO_SEND: EmailSendCapability = { state: 'none' };

/** Answers that say for certain the connector was never asked to send. */
const NOT_SENT_CODES: ReadonlySet<string> = new Set<MailSendErrorCode>([
  'mail_not_available',
  'mail_trust_boundary',
  'mail_tool_blocked',
  'mail_reconnect_required',
  'mail_send_failed',
  'mail_card_not_found',
  'mail_unfilled_placeholder',
]);

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function mailDraft(draft: CardDraft): MailSendRequest['draft'] {
  return {
    to: parseMailRecipients(draft.to),
    cc: parseMailRecipients(draft.cc),
    bcc: parseMailRecipients(draft.bcc),
    subject: draft.subject,
    body: draft.body,
  };
}

/**
 * The fingerprint the server records for this draft, or null for a draft the
 * server would refuse, which therefore has no send to find.
 */
async function draftFingerprint(draft: CardDraft): Promise<string | null> {
  const parsed = MailDraftSchema.safeParse(mailDraft(draft));
  return parsed.success ? sha256Hex(mailDraftFingerprintSource(parsed.data)) : null;
}

function readError(payload: unknown): { code: string | null; sentAt: string | null } {
  const error =
    payload && typeof payload === 'object' && 'error' in payload
      ? (payload as { error?: { code?: unknown; sentAt?: unknown } }).error
      : undefined;
  return {
    code: typeof error?.code === 'string' ? error.code : null,
    sentAt: typeof error?.sentAt === 'string' ? error.sentAt : null,
  };
}

/**
 * Anything that does not say the email went, or say for certain that it did
 * not, is reported as possibly sent: telling the person to retry an email
 * that may already be in someone's inbox is the mistake this avoids.
 */
function resultFrom(status: number, payload: unknown, reconnect: () => void): SendResult {
  const { code, sentAt } = readError(payload);
  if (code === 'mail_already_sent' && sentAt) return { outcome: 'already-sent', sentAt };
  if (code === 'mail_reconnect_required') return { outcome: 'reconnect-required', reconnect };
  if (code === 'mail_send_outcome_unknown') return { outcome: 'maybe-sent' };
  if (code !== null && NOT_SENT_CODES.has(code)) return { outcome: 'not-sent' };
  return status >= 400 && status < 500 ? { outcome: 'not-sent' } : { outcome: 'maybe-sent' };
}

async function readCapability(
  conversationId: string,
  signal: AbortSignal,
): Promise<MailCapability | null> {
  const response = await fetch(conversationMailPath(conversationId), {
    credentials: 'include',
    cache: 'no-store',
    signal,
  });
  if (!response.ok) return null;
  const parsed = MailCapabilityResponseSchema.safeParse(await response.json().catch(() => null));
  return parsed.success ? parsed.data.capability : null;
}

function currentReturnPath(): string {
  return `${window.location.pathname}${window.location.search}`;
}

function reconnectUrl(connectorId: string): string {
  return `${CONNECTOR_OAUTH_START_PATH}?${new URLSearchParams({ connectorId }).toString()}`;
}

function receiptKey(messageId: string, blockIndex: number, fingerprint: string): string {
  return `${messageId}:${mailSendRecordKey(blockIndex, fingerprint)}`;
}

/**
 * Puts the send on the answer in this page, as the server recorded it, so the
 * next turn's history says what happened to the email without waiting for a
 * reload. The server's own record replaces this one on the next load; this page
 * never learns the server's `claimedAt`, so a `pending` record carries the time
 * Send was pressed here. A send known to have gone is never made unknown again.
 */
function recordSendOnMessage(conversationId: string, card: CardRef, record: MailSendRecord): void {
  const store = useChatStore.getState();
  const rows =
    store.messagesByConversation[conversationId] ??
    (store.activeConversationId === conversationId ? store.messages : []);
  const message = rows.find((row) => row.id === card.messageId);
  if (!message) return;
  const sends = Object.fromEntries(
    readMailSendRecords(message.metadata).map((stored) => [
      mailSendRecordKey(stored.blockIndex, stored.fingerprint),
      stored,
    ]),
  );
  const key = mailSendRecordKey(record.blockIndex, record.fingerprint);
  if (record.status === 'pending' && sends[key]?.status === 'sent') return;
  sends[key] = record;
  const metadata = { ...message.metadata, [MAIL_SENDS_METADATA_KEY]: sends };
  store.updateMessage(message.id, { metadata }, conversationId);
}

/**
 * Sends confirmed in this page, so a card that remounts before the chat is
 * reloaded still shows Sent; the stored record covers every later load.
 */
type SendReceipts = Map<string, string>;
const MailSendReceiptsContext = createContext<SendReceipts | null>(null);

export function useMailSendCapability(
  conversationId: string | null,
  receipts?: SendReceipts,
): EmailSendCapability | null {
  const [capability, setCapability] = useState<{
    conversationId: string;
    value: MailCapability | null;
  } | null>(null);

  useEffect(() => {
    if (!conversationId) return;
    const controller = new AbortController();
    readCapability(conversationId, controller.signal)
      .then((value) => setCapability({ conversationId, value }))
      .catch(() => {
        if (!controller.signal.aborted) setCapability({ conversationId, value: null });
      });
    return () => controller.abort();
  }, [conversationId]);

  return useMemo<EmailSendCapability | null>(() => {
    const value = capability?.conversationId === conversationId ? capability.value : null;
    if (!conversationId || !value) return null;
    if (value.state === 'coming_soon') {
      return { state: 'connect', connectorName: value.connectorName };
    }
    if (value.state === 'connect') {
      return {
        state: 'connect',
        connectorName: value.connectorName,
        connect: () =>
          window.location.assign(buildConnectHref(value.connectUrl, currentReturnPath())),
      };
    }
    const remember = async (draft: CardDraft, card: CardRef, sentAt: string) => {
      const fingerprint = await draftFingerprint(draft);
      if (!fingerprint) return;
      receipts?.set(receiptKey(card.messageId, card.blockIndex, fingerprint), sentAt);
      recordSendOnMessage(conversationId, card, {
        status: 'sent',
        blockIndex: card.blockIndex,
        fingerprint,
        connectorId: value.connectorId,
        to: parseMailRecipients(draft.to),
        claimedAt: sentAt,
        sentAt,
      });
    };
    const rememberUnknown = async (draft: CardDraft, card: CardRef, pressedAt: string) => {
      const fingerprint = await draftFingerprint(draft);
      if (!fingerprint) return;
      recordSendOnMessage(conversationId, card, {
        status: 'pending',
        blockIndex: card.blockIndex,
        fingerprint,
        connectorId: value.connectorId,
        to: parseMailRecipients(draft.to),
        claimedAt: pressedAt,
      });
    };
    return {
      state: 'send',
      connectorName: value.connectorName,
      accountLabel: value.accountLabel ?? null,
      findPlaceholder: (draft) => findMailPlaceholder(draft),
      send: async (draft, card) => {
        const request: MailSendRequest = {
          connectorId: value.connectorId,
          confirmed: true,
          card,
          draft: mailDraft(draft),
        };
        const body = JSON.stringify(request);
        const pressedAt = new Date().toISOString();
        let response: Response;
        let payload: unknown;
        try {
          response = await fetch(conversationMailPath(conversationId), {
            method: 'POST',
            credentials: 'include',
            headers: await addCsrfHeaders({
              'Content-Type': 'application/json',
              [IDEMPOTENCY_KEY_HEADER]: `${IDEMPOTENCY_KEY_PREFIX}.${await sha256Hex(body)}`,
            }),
            body,
          });
          payload = await response.json().catch(() => null);
        } catch {
          await rememberUnknown(draft, card, pressedAt);
          return { outcome: 'maybe-sent' };
        }
        const sent = response.ok ? MailSendResponseSchema.safeParse(payload) : null;
        const result: SendResult = sent?.success
          ? { outcome: 'sent', sentAt: sent.data.sentAt }
          : resultFrom(response.status, payload, () =>
              window.location.assign(
                buildConnectHref(reconnectUrl(value.connectorId), currentReturnPath()),
              ),
            );
        if (result.outcome === 'sent' || result.outcome === 'already-sent') {
          await remember(draft, card, result.sentAt);
        } else if (result.outcome === 'maybe-sent') {
          await rememberUnknown(draft, card, pressedAt);
        }
        return result;
      },
    };
  }, [capability, conversationId, receipts]);
}

export function ConversationMailSendScope({
  conversationId,
  children,
}: {
  conversationId: string | null;
  children: ReactNode;
}) {
  const receipts = useRef<SendReceipts>(new Map()).current;
  const capability = useMailSendCapability(conversationId, receipts);
  return (
    <MailSendReceiptsContext.Provider value={receipts}>
      <EmailSendContext.Provider value={capability}>{children}</EmailSendContext.Provider>
    </MailSendReceiptsContext.Provider>
  );
}

/**
 * Gives the email cards of one saved answer its id and the sends recorded on
 * it, so a reload or a second device shows Sent for a draft that already went.
 */
export function MessageMailSendScope({
  messageId,
  metadata,
  children,
}: {
  messageId: string;
  metadata: unknown;
  children: ReactNode;
}) {
  const conversation = useContext(EmailSendContext);
  const receipts = useContext(MailSendReceiptsContext);
  const records = useMemo(() => readMailSendRecords(metadata), [metadata]);
  const findSend = useCallback(
    async (blockIndex: number, draft: CardDraft): Promise<PriorSend> => {
      const fingerprint = await draftFingerprint(draft);
      if (!fingerprint) return null;
      const stored = records.find(
        (record) => record.blockIndex === blockIndex && record.fingerprint === fingerprint,
      );
      if (stored?.status === 'sent') return { status: 'sent', sentAt: stored.sentAt ?? null };
      const confirmed = receipts?.get(receiptKey(messageId, blockIndex, fingerprint));
      if (confirmed) return { status: 'sent', sentAt: confirmed };
      return stored ? { status: 'pending', sentAt: null } : null;
    },
    [messageId, records, receipts],
  );
  const value = useMemo<EmailSendCapability>(
    () => ({ ...(conversation ?? NOTHING_TO_SEND), message: { messageId, findSend } }),
    [conversation, messageId, findSend],
  );
  return <EmailSendContext.Provider value={value}>{children}</EmailSendContext.Provider>;
}
