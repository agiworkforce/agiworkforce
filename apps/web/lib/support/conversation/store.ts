import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  SUPPORT_CLIENT_ID_PATTERN,
  SUPPORT_EVENT_TYPE_PATTERN,
  SupportAssistantPayloadSchema,
  SupportEventPayloadSchemas,
  isSupportKnownEventType,
  type SupportAssistantPayload,
  type SupportCustomerMessageView,
  type SupportEventMessageView,
  type SupportHandler,
  type SupportProductSurface,
  type SupportStaffMessageView,
  type SupportUnprovenVia,
} from '@agiworkforce/cloud-contracts/support';

import type { KeysetCursor } from '@/lib/identity/pagination';
import { generateReferenceId } from '@/lib/support/handoff/reference-id';
import { redactReportText } from '@/lib/support/handoff/transcript';
import { deskViaSql, unprovenViaSql } from '@/lib/support/tickets/case-words';
import { storableText } from '@/lib/storable-text';

import { SUPPORT_ASSISTANT_TURN_BOUND_SECONDS } from './config';
import { SupportConversationError } from './errors';
import { listSortKey } from './list-cursor';
import { recordReviewItem } from './review';
import {
  MESSAGE_COLUMNS,
  conversationSelect,
  toEventView,
  toMessageView,
  toStaffMessageView,
  type ConversationRow,
  type ConversationSummaryRow,
  type MessageRow,
} from './views';

/**
 * The support conversation store (D-2026-12-13-01, -03). Every customer read
 * names the owner; every write allocates its seq by incrementing message_seq in
 * the statement that inserts the message, so concurrent writers serialise on
 * the conversation row. Lock order everywhere: the conversation row first, then
 * the case.
 */

/** A query handle: the pool or the caller's transaction. */
export type Tx = Pick<DatabaseAdapter, 'query'>;

const BOUND = String(SUPPORT_ASSISTANT_TURN_BOUND_SECONDS);

// --- Reads --------------------------------------------------------------------

/** The owner's conversation, or null for any other owner (never says which). */
export async function getOwnedConversation(
  db: Tx,
  ownerSessionKey: string,
  conversationId: string,
): Promise<ConversationRow | null> {
  const rows = await db.query<ConversationRow>(
    `${conversationSelect('$3')} where s.id = $1 and s.owner_session_key = $2`,
    [conversationId, ownerSessionKey, BOUND],
  );
  return rows[0] ?? null;
}

/** For staff paths and the assistant runner, which authorise before calling. */
export async function getConversationById(
  db: Tx,
  conversationId: string,
): Promise<ConversationRow | null> {
  const rows = await db.query<ConversationRow>(`${conversationSelect('$2')} where s.id = $1`, [
    conversationId,
    BOUND,
  ]);
  return rows[0] ?? null;
}

/** Locks the conversation row. Call it before touching the case in the same transaction. */
export async function lockConversation(
  tx: Tx,
  conversationId: string,
): Promise<{
  id: string;
  handler: SupportHandler;
  status: string;
  owner_session_key: string;
} | null> {
  const rows = await tx.query<{
    id: string;
    handler: SupportHandler;
    status: string;
    owner_session_key: string;
  }>(
    `select id, handler, status, owner_session_key
       from public.support_handoff_sessions
      where id = $1
      for update`,
    [conversationId],
  );
  return rows[0] ?? null;
}

/** A listed conversation, with `last_activity_at` at the database's precision for the page cursor. */
export type ListedConversationRow = ConversationSummaryRow & { activity_sort_key: string };

export async function listOwnedConversations(
  db: Tx,
  ownerSessionKey: string,
  options: { limit: number; cursor: KeysetCursor | null },
): Promise<ListedConversationRow[]> {
  const params: unknown[] = [ownerSessionKey, BOUND, options.limit + 1];
  let after = '';
  if (options.cursor) {
    params.push(options.cursor.sortValue, options.cursor.id);
    after = `and (s.last_activity_at, s.id) < ($4::timestamptz, $5::uuid)`;
  }
  return db.query<ListedConversationRow>(
    `select c.*, ${listSortKey('c.last_activity_at')} as activity_sort_key,
            lm.author as last_message_author, lm.body as last_message_body,
            lm.via as last_message_via
       from (${conversationSelect('$2')}
              where s.owner_session_key = $1 ${after}
              order by s.last_activity_at desc, s.id desc
              limit $3) c
       left join lateral (
         select m.author, m.body, ${unprovenViaSql('m')} as via
           from public.support_handoff_messages m
          where m.session_id = c.id and m.kind = 'message'
          order by m.seq desc
          limit 1
       ) lm on true
      order by c.last_activity_at desc, c.id desc`,
    params,
  );
}

function threadRows(
  db: Tx,
  conversationId: string,
  options: { after: number; limit: number },
  viaSql: (message: string) => string,
): Promise<MessageRow[]> {
  return db.query<MessageRow>(
    `select ${MESSAGE_COLUMNS}, ${viaSql('m')} as via
       from public.support_handoff_messages m
      where session_id = $1 and seq > $2
      order by seq asc
      limit $3`,
    [conversationId, options.after, options.limit],
  );
}

/** The thread as the account holder reads it. */
export async function listMessageRows(
  db: Tx,
  conversationId: string,
  options: { after: number; limit: number },
): Promise<MessageRow[]> {
  return threadRows(db, conversationId, options, unprovenViaSql);
}

/** The same, with the specialist's user id. */
export async function listConversationMessages(
  db: Tx,
  conversationId: string,
  options: { after: number; limit: number },
): Promise<SupportStaffMessageView[]> {
  return (await listMessageRows(db, conversationId, options)).map(toStaffMessageView);
}

/** The thread as the desk shows it, with what a visitor wrote marked also after a claim. */
export async function listDeskMessages(
  db: Tx,
  conversationId: string,
  options: { after: number; limit: number },
): Promise<SupportStaffMessageView[]> {
  return (await threadRows(db, conversationId, options, deskViaSql)).map(toStaffMessageView);
}

// --- Create -------------------------------------------------------------------

export interface CreateConversationInput {
  ownerSessionKey: string;
  ownerUserId: string | null;
  /** Null for a conversation the server starts itself (a form, an appeal); no replay then. */
  clientConversationId: string | null;
  surface: 'app' | 'marketing';
  /** The subject a form gave; otherwise the first customer message names the conversation. */
  title?: string | null;
  /** Where a signed-out person can be reached (a recovery request has nothing else). */
  contactEmail?: string | null;
  productSurface: SupportProductSurface | null;
  pagePath: string | null;
}

const REFERENCE_ATTEMPTS = 4;

/**
 * Starts a conversation, or returns the one this owner already started with the
 * same client id. Two tabs racing on one id meet at the unique index; the loser
 * reads the winner's row.
 */
export async function createConversation(
  db: Tx,
  input: CreateConversationInput,
): Promise<{ conversationId: string; replayed: boolean }> {
  for (let attempt = 0; attempt < REFERENCE_ATTEMPTS; attempt += 1) {
    try {
      const rows = await db.query<{ id: string }>(
        `insert into public.support_handoff_sessions
           (reference_id, owner_user_id, owner_session_key, client_conversation_id, surface,
            product_surface, page_path, title, contact_email, status, handler)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'active', 'ai')
         on conflict (owner_session_key, client_conversation_id)
           where client_conversation_id is not null
           do nothing
         returning id`,
        [
          generateReferenceId(),
          input.ownerUserId,
          input.ownerSessionKey,
          input.clientConversationId,
          input.surface === 'app' ? 'web-app' : 'marketing',
          input.productSurface,
          input.pagePath,
          normalizeTitle(input.title),
          input.contactEmail?.trim() || null,
        ],
      );
      if (rows[0]) return { conversationId: rows[0].id, replayed: false };
      if (input.clientConversationId === null) continue;
      const existing = await db.query<{ id: string }>(
        `select id from public.support_handoff_sessions
          where owner_session_key = $1 and client_conversation_id = $2`,
        [input.ownerSessionKey, input.clientConversationId],
      );
      if (existing[0]) return { conversationId: existing[0].id, replayed: true };
    } catch (error) {
      // A reference id collision (unique on reference_id) is retried with a new one.
      if (!isUniqueViolation(error, 'reference_id')) throw error;
    }
  }
  throw new Error('Could not allocate a support reference id');
}

function normalizeTitle(title: string | null | undefined): string | null {
  const flat = title?.replace(/\s+/g, ' ').trim() ?? '';
  return flat ? flat.slice(0, 160) : null;
}

function isUniqueViolation(error: unknown, constraintFragment: string): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { code, constraint, message } = error as {
    code?: unknown;
    constraint?: unknown;
    message?: unknown;
  };
  if (code !== '23505') return false;
  const where = `${typeof constraint === 'string' ? constraint : ''} ${
    typeof message === 'string' ? message : ''
  }`;
  return where.includes(constraintFragment);
}

// --- Writes -------------------------------------------------------------------

function assertClientId(clientId: string): void {
  if (!SUPPORT_CLIENT_ID_PATTERN.test(clientId)) {
    throw new SupportConversationError('client_id_reused', 'That message id is not valid.');
  }
}

async function findByClientId(
  tx: Tx,
  conversationId: string,
  clientMessageId: string,
): Promise<MessageRow | null> {
  const rows = await tx.query<MessageRow>(
    `select ${MESSAGE_COLUMNS}
       from public.support_handoff_messages
      where session_id = $1 and client_message_id = $2`,
    [conversationId, clientMessageId],
  );
  return rows[0] ?? null;
}

/** What a customer typed as the thread holds it: no secret, and no character PostgreSQL refuses. */
function customerText(body: string): string {
  return redactReportText(storableText(body).trim());
}

const REPEATED_SEND_WINDOW_SECONDS = 120;

/**
 * The id of the customer's last message when a send without an id of its own can only be
 * that message sent again: the same words, moments ago, with nothing said and no case
 * finished since. A repeat after an answer or a closure is a message of its own. The
 * caller holds the conversation's lock.
 */
export async function findRepeatedCustomerSend(
  tx: Tx,
  input: { conversationId: string; body: string },
): Promise<string | null> {
  const rows = await tx.query<{ client_message_id: string | null }>(
    `select m.client_message_id
       from public.support_handoff_messages m
      where m.session_id = $1 and m.author = 'user' and m.kind = 'message' and m.body = $2
        and m.created_at > now() - make_interval(secs => $3::double precision)
        and not exists (
          select 1 from public.support_handoff_messages later
           where later.session_id = m.session_id and later.seq > m.seq
             and (later.kind = 'message'
                  or (later.event_type = 'case_status_changed'
                      and later.payload->>'to' in ('resolved', 'closed'))))
      order by m.seq desc
      limit 1`,
    [input.conversationId, customerText(input.body), String(REPEATED_SEND_WINDOW_SECONDS)],
  );
  return rows[0]?.client_message_id ?? null;
}

export interface CustomerMessageResult {
  message: SupportCustomerMessageView;
  replayed: boolean;
  /** The conversation was closed and this message reopened it. */
  reopened: boolean;
}

/**
 * Stores a customer message in the owner's conversation. Call inside a
 * transaction: the conversation row is locked first, so a retried send with the
 * same client id sees the first one and returns it (a different body under the
 * same id is refused). A closed conversation is reopened by the message.
 */
export async function appendCustomerMessage(
  tx: Tx,
  input: {
    conversationId: string;
    ownerSessionKey: string;
    clientMessageId: string;
    body: string;
    /** Set when nobody signed in wrote it: recorded so it is never shown as the account holder's. */
    via?: SupportUnprovenVia | null;
  },
): Promise<CustomerMessageResult> {
  assertClientId(input.clientMessageId);
  const locked = await tx.query<{ status: string }>(
    `select status from public.support_handoff_sessions
      where id = $1 and owner_session_key = $2
      for update`,
    [input.conversationId, input.ownerSessionKey],
  );
  const conversation = locked[0];
  if (!conversation) {
    throw new SupportConversationError('conversation_not_found', 'Support conversation not found');
  }

  const body = customerText(input.body);
  const existing = await findByClientId(tx, input.conversationId, input.clientMessageId);
  if (existing) {
    if (existing.author !== 'user' || existing.body !== body) {
      throw new SupportConversationError(
        'client_id_reused',
        'That message id was already used for a different message.',
      );
    }
    return { message: toCustomerView(existing), replayed: true, reopened: false };
  }

  const reopened = conversation.status !== 'active';
  const rows = await tx.query<MessageRow>(
    `with s as (
       update public.support_handoff_sessions
          set message_seq = message_seq + 1,
              last_customer_seq = message_seq + 1,
              last_customer_message_at = now(),
              last_activity_at = now(),
              updated_at = now(),
              status = 'active',
              closed_at = null,
              title = coalesce(title, left(regexp_replace($3, '\\s+', ' ', 'g'), 160))
        where id = $1
        returning id, message_seq
     )
     insert into public.support_handoff_messages
       (session_id, seq, author, kind, body, client_message_id, payload)
     select s.id, s.message_seq, 'user', 'message', $3, $2, $4::jsonb from s
     returning ${MESSAGE_COLUMNS}`,
    [
      input.conversationId,
      input.clientMessageId,
      body,
      JSON.stringify(input.via ? { via: input.via } : {}),
    ],
  );
  const row = rows[0];
  if (!row) throw new Error('The customer message was not stored');
  return { message: toCustomerView(row), replayed: false, reopened };
}

function toCustomerView(row: MessageRow): SupportCustomerMessageView {
  const view = toMessageView(row);
  if (view.author !== 'user') throw new Error('Expected a customer message row');
  return view;
}

/**
 * A specialist's public reply. Idempotent on clientMessageId; the same id with a
 * different body is refused. The caller has authorised the specialist and locked
 * the conversation (lockConversation) before the case.
 */
export async function appendAgentMessage(
  tx: Tx,
  input: {
    conversationId: string;
    authorUserId: string;
    authorDisplayName: string;
    clientMessageId: string;
    body: string;
  },
): Promise<{ message: SupportStaffMessageView; replayed: boolean }> {
  assertClientId(input.clientMessageId);
  const conversation = await lockConversation(tx, input.conversationId);
  if (!conversation) {
    throw new SupportConversationError('conversation_not_found', 'Support conversation not found');
  }
  const body = input.body.trim();
  const existing = await findByClientId(tx, input.conversationId, input.clientMessageId);
  if (existing) {
    if (
      existing.author !== 'agent' ||
      existing.body !== body ||
      existing.author_user_id !== input.authorUserId
    ) {
      throw new SupportConversationError(
        'client_id_reused',
        'That message id was already used for a different message.',
      );
    }
    return { message: toStaffMessageView(existing), replayed: true };
  }
  const displayName = input.authorDisplayName.trim().slice(0, 80) || null;
  const rows = await tx.query<MessageRow>(
    `with s as (
       update public.support_handoff_sessions
          set message_seq = message_seq + 1,
              last_staff_message_at = now(),
              last_activity_at = now(),
              updated_at = now()
        where id = $1
        returning id, message_seq
     )
     insert into public.support_handoff_messages
       (session_id, seq, author, kind, author_user_id, author_display_name, body,
        client_message_id, payload)
     select s.id, s.message_seq, 'agent', 'message', $2, $3, $4, $5, '{}'::jsonb from s
     returning ${MESSAGE_COLUMNS}`,
    [input.conversationId, input.authorUserId, displayName, body, input.clientMessageId],
  );
  const row = rows[0];
  if (!row) throw new Error('The specialist reply was not stored');
  return { message: toStaffMessageView(row), replayed: false };
}

export interface ConversationEventInput {
  conversationId: string;
  eventType: string;
  /** The customer-visible status line, written by the server. */
  body: string;
  payload: Record<string, unknown>;
}

/**
 * Posts a status event into the thread. A known event type's payload must fit
 * its schema (SupportEventPayloadSchemas); events are customer-visible, so the
 * payload never carries staff-only detail.
 */
export async function appendConversationEvent(
  tx: Tx,
  input: ConversationEventInput,
): Promise<SupportEventMessageView> {
  if (!SUPPORT_EVENT_TYPE_PATTERN.test(input.eventType)) {
    throw new Error(`Invalid support event type: ${input.eventType}`);
  }
  let payload: Record<string, unknown> = input.payload;
  if (isSupportKnownEventType(input.eventType)) {
    const parsed = SupportEventPayloadSchemas[input.eventType].safeParse(input.payload);
    if (!parsed.success) {
      throw new Error(`The ${input.eventType} event payload does not fit its schema`);
    }
    payload = parsed.data as Record<string, unknown>;
  }
  const body = input.body.trim();
  if (!body) throw new Error('A support event needs a status line');
  const rows = await tx.query<MessageRow>(
    `with s as (
       update public.support_handoff_sessions
          set message_seq = message_seq + 1,
              last_activity_at = now(),
              updated_at = now()
        where id = $1
        returning id, message_seq
     )
     insert into public.support_handoff_messages
       (session_id, seq, author, kind, event_type, body, payload)
     select s.id, s.message_seq, 'system', 'event', $2, $3, $4::jsonb from s
     returning ${MESSAGE_COLUMNS}`,
    [input.conversationId, input.eventType, body, JSON.stringify(payload)],
  );
  const row = rows[0];
  if (!row) {
    throw new SupportConversationError('conversation_not_found', 'Support conversation not found');
  }
  return toEventView(row);
}

const HANDLER_LINE: Readonly<Record<SupportHandler, string>> = {
  ai: 'The support assistant is answering again.',
  human_requested: 'Waiting for a support specialist.',
  human: 'A support specialist is handling this conversation.',
};

export interface SetHandlerInput {
  conversationId: string;
  to: SupportHandler;
  /** Refuse unless the handler is currently one of these. */
  expectedFrom?: readonly SupportHandler[];
  /** The staff member who changed it; null for the customer or the system. */
  changedBy: string | null;
  /** Post a handler_changed event (default true). */
  postEvent?: boolean;
  /** Overrides the default status line. */
  body?: string;
}

/**
 * Moves who answers. Leaving `ai` also ends any assistant turn in flight, so a
 * reply it produces afterwards is discarded by the insert guard rather than
 * shown under a specialist; the question it was answering stays unanswered.
 * Going back to `ai` leaves a customer message nobody answered as the
 * assistant's to answer, and nothing older.
 */
export async function setConversationHandler(
  tx: Tx,
  input: SetHandlerInput,
): Promise<{
  changed: boolean;
  from: SupportHandler;
  to: SupportHandler;
  event: SupportEventMessageView | null;
}> {
  const conversation = await lockConversation(tx, input.conversationId);
  if (!conversation) {
    throw new SupportConversationError('conversation_not_found', 'Support conversation not found');
  }
  const from = conversation.handler;
  if (input.expectedFrom && !input.expectedFrom.includes(from)) {
    throw new SupportConversationError(
      'invalid_transition',
      'The conversation is no longer in the state this change expected.',
    );
  }
  if (from === input.to) return { changed: false, from, to: input.to, event: null };

  await tx.query(
    `update public.support_handoff_sessions s
        set handler = $2,
            handler_changed_at = now(),
            handler_changed_by = $3,
            ai_turn_token = case when $2 = 'ai' then ai_turn_token else null end,
            ai_turn_started_at = case when $2 = 'ai' then ai_turn_started_at else null end,
            ai_turn_through_seq = case when $2 = 'ai' then ai_turn_through_seq else null end,
            ai_answered_seq = case
              when $2 = 'ai' and not exists (
                select 1 from public.support_handoff_messages m
                 where m.session_id = s.id and m.author = 'user' and m.kind = 'message'
                   and m.seq > greatest(s.ai_answered_seq, coalesce((
                         select max(a.seq) from public.support_handoff_messages a
                          where a.session_id = s.id and a.author = 'agent'), 0)))
                then last_customer_seq
              else ai_answered_seq end,
            updated_at = now()
      where id = $1`,
    [input.conversationId, input.to, input.changedBy],
  );

  const event =
    input.postEvent === false
      ? null
      : await appendConversationEvent(tx, {
          conversationId: input.conversationId,
          eventType: 'handler_changed',
          body: input.body ?? HANDLER_LINE[input.to],
          payload: { from, to: input.to },
        });
  return { changed: true, from, to: input.to, event };
}

/** Marks the conversation closed and records how it ended. */
export async function closeConversation(
  tx: Tx,
  input: {
    conversationId: string;
    resolution: 'ai_confirmed' | 'ai_unconfirmed' | 'human' | 'abandoned' | 'duplicate';
  },
): Promise<void> {
  await tx.query(
    `update public.support_handoff_sessions
        set status = 'closed',
            closed_at = now(),
            resolution = $2,
            resolution_at = now(),
            ai_turn_token = null,
            ai_turn_started_at = null,
            ai_turn_through_seq = null,
            ai_answered_seq = last_customer_seq,
            updated_at = now()
      where id = $1`,
    [input.conversationId, input.resolution],
  );
}

// --- Anonymous to account -----------------------------------------------------

/** Conversations an anonymous session started that no account holds yet. */
export async function listClaimableConversations(
  db: Tx,
  anonymousSessionKey: string,
): Promise<ConversationSummaryRow[]> {
  const rows = await listOwnedConversations(db, anonymousSessionKey, { limit: 50, cursor: null });
  return rows.filter((row) => row.owner_user_id === null);
}

/**
 * Adds one conversation this browser started while signed out to the account
 * that is signed in now, on the customer's explicit request. The anonymous
 * contact address is cleared (the account's own address is used from now on),
 * every emailed link is revoked, the case gains the account, and the thread
 * records the claim. Returns 'claimed', 'already' when this account holds it,
 * or null when it is not this browser's anonymous conversation.
 */
export async function claimAnonymousConversation(
  db: Pick<DatabaseAdapter, 'transaction'>,
  input: { conversationId: string; anonymousSessionKey: string | null; userId: string },
): Promise<'claimed' | 'already' | null> {
  return db.transaction(async (tx) => {
    const locked = await tx.query<{ owner_session_key: string; owner_user_id: string | null }>(
      `select owner_session_key, owner_user_id
         from public.support_handoff_sessions
        where id = $1
        for update`,
      [input.conversationId],
    );
    const row = locked[0];
    if (!row) return null;
    if (row.owner_user_id === input.userId && row.owner_session_key === input.userId) {
      return 'already';
    }
    if (
      !input.anonymousSessionKey ||
      row.owner_user_id !== null ||
      row.owner_session_key !== input.anonymousSessionKey
    ) {
      return null;
    }
    await tx.query(
      `update public.support_handoff_sessions
          set owner_session_key = $2,
              owner_user_id = $2,
              client_conversation_id = null,
              contact_email = null,
              access_epoch = access_epoch + 1,
              updated_at = now()
        where id = $1`,
      [input.conversationId, input.userId],
    );
    await tx.query(
      `update public.support_tickets
          set user_id = $2, updated_at = now()
        where handoff_session_id = $1 and user_id is null`,
      [input.conversationId, input.userId],
    );
    await appendConversationEvent(tx, {
      conversationId: input.conversationId,
      eventType: 'conversation_claimed',
      body: 'You added this conversation to your account.',
      payload: {},
    });
    return 'claimed';
  });
}

// --- The assistant's turn -----------------------------------------------------

export interface TurnLease {
  token: string;
  throughSeq: number;
}

/**
 * Claims the assistant turn for every customer message not yet answered, unless
 * a live turn holds it. Compare-and-set on the row: at most one live lease.
 */
export async function claimAssistantTurn(
  db: Tx,
  conversationId: string,
  options: {
    /**
     * For a claim no customer message is making (a poll, a specialist handing the case back):
     * messages nobody signed in wrote into an account's conversation are left for a person,
     * because their sender was never shown to be the account holder.
     */
    unattended?: boolean;
  } = {},
): Promise<TurnLease | null> {
  const rows = await db.query<{ ai_turn_token: string; ai_turn_through_seq: string | number }>(
    `update public.support_handoff_sessions s
        set ai_turn_token = gen_random_uuid(),
            ai_turn_started_at = now(),
            ai_turn_through_seq = last_customer_seq,
            updated_at = now()
      where id = $1
        and handler = 'ai'
        and status = 'active'
        and last_customer_seq > ai_answered_seq
        and (ai_turn_token is null
             or ai_turn_started_at <= now() - make_interval(secs => $2::double precision))
        and not ($3::boolean and s.owner_user_id is not null and exists (
              select 1 from public.support_handoff_messages m
               where m.session_id = s.id and m.author = 'user' and m.seq > s.ai_answered_seq
                 and ${unprovenViaSql('m')} is not null))
      returning ai_turn_token, ai_turn_through_seq`,
    [conversationId, BOUND, options.unattended === true],
  );
  const row = rows[0];
  return row ? { token: row.ai_turn_token, throughSeq: Number(row.ai_turn_through_seq) } : null;
}

/**
 * Inserts the assistant's reply only while this lease is still the live one
 * and the assistant still handles the conversation (D-2026-12-13-03), and in the
 * same statement counts the messages it covers as answered. Returns null when the guard refused it: a specialist took over, the turn expired, or
 * the conversation closed.
 */
export async function appendAssistantMessage(
  tx: Tx,
  input: {
    conversationId: string;
    lease: TurnLease;
    body: string;
    payload: SupportAssistantPayload;
  },
): Promise<MessageRow | null> {
  const payload = SupportAssistantPayloadSchema.parse(input.payload);
  const rows = await tx.query<MessageRow>(
    `with s as (
       update public.support_handoff_sessions
          set message_seq = message_seq + 1,
              ai_answered_seq = greatest(ai_answered_seq, $6),
              last_ai_message_at = now(),
              last_activity_at = now(),
              updated_at = now()
        where id = $1
          and handler = 'ai'
          and ai_turn_token = $2
          and ai_turn_started_at > now() - make_interval(secs => $5::double precision)
        returning id, message_seq
     )
     insert into public.support_handoff_messages (session_id, seq, author, kind, body, payload)
     select s.id, s.message_seq, 'ai', 'message', $3, $4::jsonb from s
     returning ${MESSAGE_COLUMNS}`,
    [
      input.conversationId,
      input.lease.token,
      input.body,
      JSON.stringify(payload),
      BOUND,
      input.lease.throughSeq,
    ],
  );
  return rows[0] ?? null;
}

/**
 * Ends this lease: the customer messages it covered count as answered. Returns
 * a fresh lease when newer customer messages arrived meanwhile, so the next
 * turn answers them; null otherwise.
 */
export async function releaseAssistantTurn(
  db: Tx,
  input: { conversationId: string; lease: TurnLease },
): Promise<TurnLease | null> {
  const rows = await db.query<{
    ai_turn_token: string | null;
    ai_turn_through_seq: string | number | null;
  }>(
    `update public.support_handoff_sessions
        set ai_answered_seq = greatest(ai_answered_seq, $3),
            ai_turn_token = case
              when handler = 'ai' and status = 'active' and last_customer_seq > $3
                then gen_random_uuid() end,
            ai_turn_started_at = case
              when handler = 'ai' and status = 'active' and last_customer_seq > $3
                then now() end,
            ai_turn_through_seq = case
              when handler = 'ai' and status = 'active' and last_customer_seq > $3
                then last_customer_seq end,
            updated_at = now()
      where id = $1 and ai_turn_token = $2
      returning ai_turn_token, ai_turn_through_seq`,
    [input.conversationId, input.lease.token, input.lease.throughSeq],
  );
  const row = rows[0];
  return row?.ai_turn_token
    ? { token: row.ai_turn_token, throughSeq: Number(row.ai_turn_through_seq) }
    : null;
}

/** Ends a lease without answering what it covers, so the next read or send claims it afresh. */
export async function handBackAssistantTurn(
  db: Tx,
  input: { conversationId: string; lease: TurnLease },
): Promise<void> {
  await db.query(
    `update public.support_handoff_sessions
        set ai_turn_token = null, ai_turn_started_at = null, ai_turn_through_seq = null,
            updated_at = now()
      where id = $1 and ai_turn_token = $2`,
    [input.conversationId, input.lease.token],
  );
}

export const ASSISTANT_UNAVAILABLE_LINE =
  'The assistant could not answer this time. Ask again, or ask for a person.';

/**
 * Ends a lease that failed (or one whose bound passed, found by a read) and
 * tells the customer, in one statement: the event is inserted only by the
 * caller that cleared the token, so two polls post it once.
 */
export async function failAssistantTurn(
  db: Tx,
  input: { conversationId: string; token: string | null; retryable: boolean },
): Promise<MessageRow | null> {
  const rows = await db.query<MessageRow>(
    `with prior as (
       select id, ai_turn_through_seq
         from public.support_handoff_sessions
        where id = $1
          and ai_turn_token is not null
          and ($2::uuid is null or ai_turn_token = $2::uuid)
          and ($2::uuid is not null
               or ai_turn_started_at <= now() - make_interval(secs => $5::double precision))
        for update
     ),
     s as (
       update public.support_handoff_sessions h
          set ai_answered_seq = greatest(h.ai_answered_seq, prior.ai_turn_through_seq),
              message_seq = h.message_seq + 1,
              last_activity_at = now(),
              updated_at = now(),
              ai_turn_token = null,
              ai_turn_started_at = null,
              ai_turn_through_seq = null
         from prior
        where h.id = prior.id
          and h.ai_turn_token is not null
        returning h.id, h.message_seq, prior.ai_turn_through_seq as answering_seq
     )
     insert into public.support_handoff_messages
       (session_id, seq, author, kind, event_type, body, payload)
     select s.id, s.message_seq, 'system', 'event', 'assistant_unavailable', $3,
            jsonb_build_object('answeringSeq', s.answering_seq, 'retryable', $4::boolean)
       from s
     returning ${MESSAGE_COLUMNS}`,
    [input.conversationId, input.token, ASSISTANT_UNAVAILABLE_LINE, input.retryable, BOUND],
  );
  return rows[0] ?? null;
}

/** A read path calls this first: a lease past its bound becomes assistant_unavailable once. */
export async function expireStaleAssistantTurn(db: Tx, conversationId: string): Promise<boolean> {
  return (await failAssistantTurn(db, { conversationId, token: null, retryable: true })) !== null;
}

// --- Contact and feedback -----------------------------------------------------

/** Records where a signed-out customer can be reached; a signed-in customer's comes from the account. */
export async function setContactEmail(
  tx: Tx,
  input: { conversationId: string; email: string },
): Promise<void> {
  // A changed address revokes every link sent to the old one.
  await tx.query(
    `update public.support_handoff_sessions
        set contact_email = $2,
            access_epoch = access_epoch + case
              when contact_email is distinct from $2 then 1 else 0 end,
            updated_at = now()
      where id = $1`,
    [input.conversationId, input.email.trim()],
  );
}

export type FeedbackInput =
  | { kind: 'answer'; messageSeq: number; helpful: boolean; comment: string | null }
  | { kind: 'resolution'; helpful: boolean; comment: string | null }
  | { kind: 'csat'; rating: number; comment: string | null };

/**
 * One row per kind and target; a second submit updates it. An answer rating
 * must name an assistant message of this conversation, a CSAT rating needs a
 * finished case, and a "this resolved it" on a conversation the assistant
 * handled alone is the evidence analytics count as an assistant resolution.
 */
export async function recordFeedback(
  tx: Tx,
  input: { conversationId: string; feedback: FeedbackInput },
): Promise<void> {
  const conversation = await lockConversation(tx, input.conversationId);
  if (!conversation) {
    throw new SupportConversationError('conversation_not_found', 'Support conversation not found');
  }
  const ticket = await tx.query<{ id: string; status: string }>(
    `select id, status from public.support_tickets where handoff_session_id = $1`,
    [input.conversationId],
  );
  const ticketId = ticket[0]?.id ?? null;
  const feedback = input.feedback;

  if (feedback.kind === 'answer') {
    const target = await tx.query<{ seq: string }>(
      `select seq from public.support_handoff_messages
        where session_id = $1 and seq = $2 and author = 'ai'`,
      [input.conversationId, feedback.messageSeq],
    );
    if (!target[0]) {
      throw new SupportConversationError(
        'invalid_transition',
        'Only an assistant reply in this conversation can be rated.',
      );
    }
  }
  if (feedback.kind === 'csat' && !['resolved', 'closed'].includes(ticket[0]?.status ?? '')) {
    throw new SupportConversationError(
      'invalid_transition',
      'A rating is asked for once the case is resolved.',
    );
  }

  await tx.query(
    `insert into public.support_feedback
       (session_id, ticket_id, kind, message_seq, helpful, rating, comment)
     values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (session_id, kind, (coalesce(message_seq, -1)))
     do update set helpful = excluded.helpful,
                   rating = excluded.rating,
                   comment = excluded.comment,
                   ticket_id = excluded.ticket_id`,
    [
      input.conversationId,
      ticketId,
      feedback.kind,
      feedback.kind === 'answer' ? feedback.messageSeq : null,
      feedback.kind === 'csat' ? null : feedback.helpful,
      feedback.kind === 'csat' ? feedback.rating : null,
      feedback.comment,
    ],
  );

  // An unhelpful answer, or a "this did not resolve it", is queued for staff review.
  if (feedback.kind === 'answer' && !feedback.helpful) {
    await recordReviewItem(tx, {
      conversationId: input.conversationId,
      messageSeq: feedback.messageSeq,
      kind: 'negative_feedback',
      reason: 'answer_not_helpful',
    });
  }
  if (feedback.kind === 'resolution' && !feedback.helpful) {
    await recordReviewItem(tx, {
      conversationId: input.conversationId,
      messageSeq: null,
      kind: 'negative_feedback',
      reason: 'not_resolved',
    });
  }

  if (feedback.kind === 'resolution' && ticketId === null) {
    await tx.query(
      `update public.support_handoff_sessions
          set resolution = case when $2 then 'ai_confirmed' else null end,
              resolution_at = case when $2 then now() else null end,
              updated_at = now()
        where id = $1 and (resolution is null or resolution = 'ai_confirmed')`,
      [input.conversationId, feedback.helpful],
    );
  }
}
