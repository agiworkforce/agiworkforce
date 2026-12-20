import {
  MAIL_SENDS_METADATA_KEY,
  mailSendRecordKey,
  readMailSendRecords,
  type MailSendRecord,
} from '@agiworkforce/cloud-contracts';
import { useChatStore } from '@shared/stores/web-chat-store';

/**
 * Puts the send on the answer in this page, as the server recorded it, so the
 * next turn's history says what happened to the email without waiting for a
 * reload. The server's own record replaces this one on the next load; this page
 * never learns the server's `claimedAt`, so a `pending` record carries the time
 * Send was pressed here. A send known to have gone is never made unknown again.
 */
export function recordMailSendOnMessage(
  conversationId: string,
  messageId: string,
  record: MailSendRecord,
): void {
  const store = useChatStore.getState();
  const rows =
    store.messagesByConversation[conversationId] ??
    (store.activeConversationId === conversationId ? store.messages : []);
  const message = rows.find((row) => row.id === messageId);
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
