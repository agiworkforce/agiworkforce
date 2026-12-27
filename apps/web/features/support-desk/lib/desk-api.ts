import {
  SUPPORT_STAFF_CONVERSATIONS_PATH,
  SUPPORT_STAFF_REVIEW_PATH,
  SUPPORT_STAFF_TICKETS_PATH,
  supportErrorReason,
  supportStaffTicketNotesPath,
  supportStaffConversationPath,
  supportStaffReviewItemPath,
  supportStaffTicketPath,
  supportStaffTicketRepliesPath,
  supportStaffTicketReturnToAssistantPath,
  supportStaffTicketTakeoverPath,
  type SupportConversationListState,
  type SupportDeskCaseDetail,
  type SupportDeskCasePatch,
  type SupportDeskInboxPage,
  type SupportDeskInboxQuery,
  type SupportDeskMutationResponse,
  type SupportDeskNoteResponse,
  type SupportDeskReply,
  type SupportErrorReason,
  type SupportHandler,
  type SupportReviewDecision,
  type SupportReviewDecisionResponse,
  type SupportReviewKind,
  type SupportReviewListResponse,
  type SupportReviewStatus,
  type SupportStaffConversationDetail,
  type SupportStaffConversationsResponse,
} from '@agiworkforce/cloud-contracts/support';

import { addCsrfHeaders } from '@/lib/client/csrf';
import type { DeskCasePoll } from '@/lib/support/tickets/desk-poll';
import { apiErrorMessage } from '@/shared/utils/api-error';

/** A refusal from a desk route, carrying the support reason the server named. */
export class DeskRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly reason: SupportErrorReason | null,
  ) {
    super(message);
    this.name = 'DeskRequestError';
  }
}

export function isStaleVersion(error: unknown): boolean {
  return error instanceof DeskRequestError && error.reason === 'stale_version';
}

/** The customer wrote after the last message this desk had, so a resolving reply was refused. */
export function isUnseenMessage(error: unknown): boolean {
  return error instanceof DeskRequestError && error.reason === 'unseen_customer_message';
}

async function deskRequest<T>(url: string, init: RequestInit, fallback: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { cache: 'no-store', ...init });
  } catch {
    throw new DeskRequestError(
      init?.method ? 'You appear to be offline. Nothing was sent.' : 'You appear to be offline.',
      0,
      null,
    );
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const details =
      body && typeof body === 'object'
        ? ((body as { error?: { details?: unknown } }).error?.details ?? null)
        : null;
    throw new DeskRequestError(
      apiErrorMessage(body, fallback),
      response.status,
      supportErrorReason(details),
    );
  }
  return body as T;
}

async function write<T>(
  url: string,
  method: string,
  payload: unknown,
  fallback: string,
): Promise<T> {
  return deskRequest<T>(
    url,
    {
      method,
      headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    },
    fallback,
  );
}

export function inboxUrl(query: Partial<SupportDeskInboxQuery>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  const search = params.toString();
  return search ? `${SUPPORT_STAFF_TICKETS_PATH}?${search}` : SUPPORT_STAFF_TICKETS_PATH;
}

export function fetchInbox(query: Partial<SupportDeskInboxQuery>): Promise<SupportDeskInboxPage> {
  return deskRequest(inboxUrl(query), {}, 'The inbox could not be loaded.');
}

export function fetchCase(ticketId: string): Promise<SupportDeskCaseDetail> {
  return deskRequest(supportStaffTicketPath(ticketId), {}, 'The case could not be loaded.');
}

/** New thread rows after `after`, and the case's version and last change. */
export function pollCase(ticketId: string, after: number): Promise<DeskCasePoll> {
  return deskRequest(
    `${supportStaffTicketPath(ticketId)}?after=${Math.max(1, after)}`,
    {},
    'The case could not be refreshed.',
  );
}

export function sendReply(
  ticketId: string,
  reply: SupportDeskReply,
): Promise<SupportDeskMutationResponse> {
  return write(supportStaffTicketRepliesPath(ticketId), 'POST', reply, 'The reply was not sent.');
}

export function addNote(
  ticketId: string,
  note: { clientNoteId: string; body: string },
): Promise<SupportDeskNoteResponse> {
  return write(supportStaffTicketNotesPath(ticketId), 'POST', note, 'The note was not saved.');
}

export function patchCase(
  ticketId: string,
  patch: SupportDeskCasePatch,
): Promise<SupportDeskMutationResponse> {
  return write(supportStaffTicketPath(ticketId), 'PATCH', patch, 'The case was not changed.');
}

export function takeOver(
  ticketId: string,
  expectedVersion: number,
): Promise<SupportDeskMutationResponse> {
  return write(
    supportStaffTicketTakeoverPath(ticketId),
    'POST',
    { expectedVersion },
    'The conversation was not taken over.',
  );
}

export function returnToAssistant(
  ticketId: string,
  expectedVersion: number,
): Promise<SupportDeskMutationResponse> {
  return write(
    supportStaffTicketReturnToAssistantPath(ticketId),
    'POST',
    { expectedVersion },
    'The conversation was not returned to the assistant.',
  );
}

/** A client id for one send: kept with the draft so a retry is the same message. */
export function newClientId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function fetchReviewItems(query: {
  status: SupportReviewStatus;
  kind: SupportReviewKind | null;
  cursor: string | null;
}): Promise<SupportReviewListResponse> {
  const params = new URLSearchParams({ status: query.status });
  if (query.kind) params.set('kind', query.kind);
  if (query.cursor) params.set('cursor', query.cursor);
  return deskRequest(
    `${SUPPORT_STAFF_REVIEW_PATH}?${params}`,
    {},
    'The review list could not be loaded.',
  );
}

export function markReviewed(
  itemId: string,
  decision: SupportReviewDecision,
): Promise<SupportReviewDecisionResponse> {
  return write(
    supportStaffReviewItemPath(itemId),
    'POST',
    decision,
    'The item could not be marked reviewed.',
  );
}

/** The whole thread: a conversation longer than one read is asked for again from its last row. */
export async function fetchStaffConversation(
  conversationId: string,
): Promise<SupportStaffConversationDetail> {
  const page = (after: number): Promise<SupportStaffConversationDetail> =>
    deskRequest(
      `${supportStaffConversationPath(conversationId)}${after > 0 ? `?after=${after}` : ''}`,
      {},
      'The conversation could not be loaded.',
    );
  let detail = await page(0);
  while (detail.nextAfter < detail.conversation.messageSeq) {
    const next = await page(detail.nextAfter);
    if (next.messages.length === 0) break;
    detail = { ...next, messages: [...detail.messages, ...next.messages] };
  }
  return detail;
}

export function fetchStaffConversations(query: {
  state: SupportConversationListState;
  handler: SupportHandler | null;
  cursor: string | null;
}): Promise<SupportStaffConversationsResponse> {
  const params = new URLSearchParams({ state: query.state });
  if (query.handler) params.set('handler', query.handler);
  if (query.cursor) params.set('cursor', query.cursor);
  return deskRequest(
    `${SUPPORT_STAFF_CONVERSATIONS_PATH}?${params}`,
    {},
    'The conversations could not be loaded.',
  );
}
