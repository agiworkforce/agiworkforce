import { addCsrfHeaders, clearCsrfToken } from '@/lib/client/csrf';
import { isCsrfRejection } from '@/lib/client/csrf-rejection';
import { SessionNotRenewedError, sendForSession } from '@/lib/identity/session-fetch';
import {
  SUPPORT_ACTIONS_ISSUE_PATH,
  SUPPORT_CLAIMABLE_CONVERSATIONS_PATH,
  SUPPORT_CONVERSATIONS_PATH,
  SUPPORT_CONVERSATION_ACCESS_HEADER,
  supportConversationClaimPath,
  supportConversationClosePath,
  supportConversationEscalatePath,
  supportConversationFeedbackPath,
  supportConversationMessagesPath,
  supportConversationPath,
  supportErrorReason,
  type SupportActionIssueResponse,
  type SupportClaimConversationResponse,
  type SupportClaimableConversationsResponse,
  type SupportCloseRequest,
  type SupportCloseResponse,
  type SupportConversationCreateRequest,
  type SupportConversationCreateResponse,
  type SupportConversationListResponse,
  type SupportConversationThreadResponse,
  type SupportErrorReason,
  type SupportEscalateRequest,
  type SupportEscalateResponse,
  type SupportFeedbackRequest,
  type SupportFeedbackResponse,
  type SupportSendMessageRequest,
  type SupportSendMessageResponse,
} from '@agiworkforce/cloud-contracts/support';
import { inAppPath } from '@agiworkforce/types';
import { currentAsker, namedAsker, type Asker } from './browser-account';
import { fetchSupportSignedIn } from './support-client';

/**
 * Why a request did not succeed, in the terms the messenger acts on. `offline`
 * means the request never reached the server, so a retry with the same client
 * id is safe; every other kind is the server's answer.
 */
export type SupportRequestFailure =
  | { kind: 'offline' }
  | { kind: 'rate_limited'; retryAfterMs: number | null }
  | { kind: 'not_found' }
  | {
      kind: 'conflict';
      reason: SupportErrorReason | null;
      message: string | null;
      control?: { label: string; href: string };
    }
  | { kind: 'gone'; message: string | null }
  | { kind: 'invalid'; reason: SupportErrorReason | null; message: string | null }
  | { kind: 'unauthorized' }
  /** Somebody signed in or out meanwhile: refused before it was sent, or the answer is not theirs. */
  | { kind: 'account_changed' }
  | { kind: 'server'; status: number };

export type SupportResult<T> =
  { ok: true; data: T } | { ok: false; failure: SupportRequestFailure };

/** With whom the server gave it to. */
export type SupportAnswer<T> =
  { ok: true; data: T; asker: Asker } | { ok: false; failure: SupportRequestFailure };

class AccountChangedError extends Error {}

async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

function controlOf(body: unknown): { label: string; href: string } | null {
  if (typeof body !== 'object' || body === null) return null;
  const control = (body as { control?: unknown }).control;
  if (typeof control !== 'object' || control === null) return null;
  const { label, href } = control as { label?: unknown; href?: unknown };
  if (typeof label !== 'string' || typeof href !== 'string') return null;
  const path = inAppPath(href);
  return path ? { label, href: path } : null;
}

function errorParts(body: unknown): { reason: SupportErrorReason | null; message: string | null } {
  if (typeof body !== 'object' || body === null) return { reason: null, message: null };
  const record = body as { error?: unknown; details?: unknown; message?: unknown };
  const nested =
    typeof record.error === 'object' && record.error !== null
      ? (record.error as { details?: unknown; message?: unknown })
      : null;
  const reason = supportErrorReason(nested?.details) ?? supportErrorReason(record.details);
  const rawMessage =
    nested?.message ?? (typeof record.error === 'string' ? record.error : record.message);
  return {
    reason,
    message: typeof rawMessage === 'string' && rawMessage.trim() ? rawMessage.trim() : null,
  };
}

function retryAfterMs(response: Response): number | null {
  const header = response.headers.get('retry-after');
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const at = Date.parse(header);
  return Number.isFinite(at) ? Math.max(0, at - Date.now()) : null;
}

async function failureFor(response: Response): Promise<SupportRequestFailure> {
  const body = await readJson(response);
  const { reason, message } = errorParts(body);
  switch (response.status) {
    case 401:
      return { kind: 'unauthorized' };
    case 404:
      return { kind: 'not_found' };
    case 409: {
      const control = controlOf(body);
      return control
        ? { kind: 'conflict', reason, message, control }
        : { kind: 'conflict', reason, message };
    }
    case 410:
      return { kind: 'gone', message };
    case 400:
    case 403:
    case 413:
    case 422:
      return { kind: 'invalid', reason, message };
    case 429:
      return { kind: 'rate_limited', retryAfterMs: retryAfterMs(response) };
    default:
      return { kind: 'server', status: response.status };
  }
}

/** An error carrying a status is the server's answer, so the request was refused and not lost. */
function failureBeforeSending(error: unknown): SupportRequestFailure {
  if (error instanceof AccountChangedError) return { kind: 'account_changed' };
  if (error instanceof SessionNotRenewedError) {
    return navigator.onLine === false ? { kind: 'offline' } : { kind: 'server', status: 503 };
  }
  const status =
    typeof error === 'object' && error !== null ? (error as { status?: unknown }).status : null;
  if (typeof status !== 'number') return { kind: 'offline' };
  return status === 429 ? { kind: 'rate_limited', retryAfterMs: null } : { kind: 'server', status };
}

/** What a visitor is told of a conversation or an account page that is not theirs. */
function readsAsSignedOut(response: Response): boolean {
  return response.status === 401 || response.status === 404;
}

/**
 * Sends for one asker, `init.asker` or else whoever is signed in now, and for nobody after them:
 * once the cookie names another one, nothing goes out any more and an answer is not passed on.
 */
async function request<T>(
  path: string,
  init: {
    method?: 'GET' | 'POST';
    body?: unknown;
    signal?: AbortSignal | undefined;
    accessToken?: string | null | undefined;
    asker?: Asker | undefined;
  } = {},
): Promise<SupportAnswer<T>> {
  const method = init.method ?? 'GET';
  let asker = init.asker ?? currentAsker();
  const askerIsHere = (): boolean => {
    const now = currentAsker();
    asker = namedAsker(asker, now);
    if (now.account !== undefined) return asker.account === now.account;
    return asker.account !== undefined || asker.signIn === now.signIn;
  };
  const send = async (): Promise<Response> => {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (init.accessToken) headers[SUPPORT_CONVERSATION_ACCESS_HEADER] = init.accessToken;
    const options: RequestInit = { method, credentials: 'same-origin', cache: 'no-store' };
    if (method !== 'GET') {
      options.headers = await addCsrfHeaders({ ...headers, 'Content-Type': 'application/json' });
      options.body = JSON.stringify(init.body ?? {});
    } else {
      options.headers = headers;
    }
    if (init.signal) options.signal = init.signal;
    if (!askerIsHere()) throw new AccountChangedError();
    return fetch(path, options);
  };
  const sendWithLiveCsrf = async (): Promise<Response> => {
    const response = await send();
    if (method === 'GET' || !(await isCsrfRejection(response))) return response;
    clearCsrfToken();
    return send();
  };
  const read = async (): Promise<SupportResult<T>> => {
    if (!askerIsHere()) throw new AccountChangedError();
    const { response, settled, asVisitor } = await sendForSession(
      sendWithLiveCsrf,
      readsAsSignedOut,
      { neverAsVisitor: method !== 'GET' && !init.accessToken },
    );
    const givenByToken = Boolean(init.accessToken) && response.ok;
    if (
      !settled &&
      !givenByToken &&
      (asVisitor || (await fetchSupportSignedIn(init.signal)) !== true)
    ) {
      return { ok: false, failure: { kind: 'server', status: response.status } };
    }
    if (!response.ok) return { ok: false, failure: await failureFor(response) };
    const data = await readJson(response);
    if (data === null) return { ok: false, failure: { kind: 'server', status: response.status } };
    return { ok: true, data: data as T };
  };
  let result: SupportResult<T>;
  try {
    result = await read();
  } catch (error) {
    if (init.signal?.aborted) throw error;
    return { ok: false, failure: failureBeforeSending(error) };
  }
  if (!askerIsHere()) return { ok: false, failure: { kind: 'account_changed' } };
  return result.ok ? { ...result, asker } : result;
}

export function listSupportConversations(
  options: { cursor?: string | null; signal?: AbortSignal } = {},
): Promise<SupportAnswer<SupportConversationListResponse>> {
  const query = options.cursor ? `?cursor=${encodeURIComponent(options.cursor)}` : '';
  return request(`${SUPPORT_CONVERSATIONS_PATH}${query}`, { signal: options.signal });
}

export function createSupportConversation(
  body: SupportConversationCreateRequest,
  asker?: Asker,
): Promise<SupportAnswer<SupportConversationCreateResponse>> {
  return request(SUPPORT_CONVERSATIONS_PATH, { method: 'POST', body, asker });
}

export function readSupportThread(
  conversationId: string,
  after: number,
  signal?: AbortSignal,
  accessToken?: string | null,
): Promise<SupportAnswer<SupportConversationThreadResponse>> {
  return request(`${supportConversationPath(conversationId)}?after=${String(after)}`, {
    signal,
    accessToken,
  });
}

export function sendSupportMessage(
  conversationId: string,
  body: SupportSendMessageRequest,
  accessToken?: string | null,
  asker?: Asker,
): Promise<SupportAnswer<SupportSendMessageResponse>> {
  return request(supportConversationMessagesPath(conversationId), {
    method: 'POST',
    body,
    accessToken,
    asker,
  });
}

export function escalateSupportConversation(
  conversationId: string,
  body: SupportEscalateRequest,
  asker?: Asker,
): Promise<SupportAnswer<SupportEscalateResponse>> {
  return request(supportConversationEscalatePath(conversationId), {
    method: 'POST',
    body,
    asker,
  });
}

export function sendSupportFeedback(
  conversationId: string,
  body: SupportFeedbackRequest,
): Promise<SupportResult<SupportFeedbackResponse>> {
  return request(supportConversationFeedbackPath(conversationId), { method: 'POST', body });
}

export function closeSupportConversation(
  conversationId: string,
  body: SupportCloseRequest,
): Promise<SupportAnswer<SupportCloseResponse>> {
  return request(supportConversationClosePath(conversationId), { method: 'POST', body });
}

/** Conversations this browser started while signed out, which the account may add. */
export function listClaimableSupportConversations(
  signal?: AbortSignal,
): Promise<SupportAnswer<SupportClaimableConversationsResponse>> {
  return request(SUPPORT_CLAIMABLE_CONVERSATIONS_PATH, { signal });
}

/** Adds one of those conversations to the account of `asker`; only on the customer's request. */
export function claimSupportConversation(
  conversationId: string,
  asker: Asker,
): Promise<SupportResult<SupportClaimConversationResponse>> {
  return request(supportConversationClaimPath(conversationId), {
    method: 'POST',
    body: {},
    asker,
  });
}

/** The single-use confirmation for an action card, minted for the signed-in owner when opened. */
export function issueSupportAction(
  conversationId: string,
  proposalId: string,
): Promise<SupportResult<SupportActionIssueResponse>> {
  return request(SUPPORT_ACTIONS_ISSUE_PATH, {
    method: 'POST',
    body: { conversationId, proposalId },
  });
}

const CLIENT_ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';

/** A url-safe id the server accepts as clientMessageId or clientConversationId. */
export function newSupportClientId(): string {
  const bytes = new Uint8Array(22);
  crypto.getRandomValues(bytes);
  let id = '';
  for (const byte of bytes) id += CLIENT_ID_ALPHABET[byte & 63];
  return id;
}

function waitText(ms: number): string {
  const seconds = Math.max(1, Math.ceil(ms / 1000));
  if (seconds < 120) return `${String(seconds)} seconds`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 120) return `${String(minutes)} minutes`;
  return `${String(Math.ceil(minutes / 60))} hours`;
}

/** The sentence the messenger shows for a failure, with what to do next. */
export function describeSupportFailure(
  failure: SupportRequestFailure,
  subject: 'conversation' | 'list' = 'conversation',
): string {
  if (subject === 'list' && ['not_found', 'account_changed', 'server'].includes(failure.kind)) {
    return 'Your conversations could not be loaded just now.';
  }
  switch (failure.kind) {
    case 'offline':
      return 'You appear to be offline. Check your connection and try again.';
    case 'rate_limited':
      return failure.retryAfterMs !== null
        ? `Too many messages in a short time. Try again in ${waitText(failure.retryAfterMs)}.`
        : 'Too many messages in a short time. Wait a moment and try again.';
    case 'not_found':
      return 'This conversation is no longer available.';
    case 'gone':
      return failure.message ?? 'That offer is no longer available.';
    case 'unauthorized':
      return 'Your session has ended. Sign in again to see your conversations.';
    case 'conflict':
    case 'invalid':
      return failure.message ?? 'That could not be sent. Check the message and try again.';
    case 'account_changed':
    case 'server':
      return 'Support could not be reached just now. Try again in a moment.';
  }
}
