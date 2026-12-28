import {
  EMPTY_SUPPORT_ASSISTANT_PAYLOAD,
  SUPPORT_CASE_CUSTOMER_LABEL,
  SupportAssistantPayloadSchema,
  isSupportUnprovenVia,
  supportCaseCustomerStatus,
  supportConversationStatus,
  type SupportCaseCategory,
  type SupportCaseView,
  type SupportConversationStoredStatus,
  type SupportConversationSummary,
  type SupportConversationView,
  type SupportEventMessageView,
  type SupportHandler,
  type SupportMessageAuthor,
  type SupportMessageView,
  type SupportStaffMessageView,
  type SupportUnprovenVia,
  type SupportWaitingOn,
  type TicketStatus,
} from '@agiworkforce/cloud-contracts/support';

/** One row of support_handoff_messages as the conversation service selects it. */
export interface MessageRow {
  seq: string | number;
  author: SupportMessageAuthor;
  kind: 'message' | 'event';
  event_type: string | null;
  author_user_id: string | null;
  author_display_name: string | null;
  client_message_id: string | null;
  payload: Record<string, unknown> | null;
  body: string;
  created_at: string | Date;
  /** `unprovenViaSql`, where the row is read back; one just written has it in its payload. */
  via?: string | null;
}

export const MESSAGE_COLUMNS = `seq, author, kind, event_type, author_user_id, author_display_name,
  client_message_id, payload, body, created_at`;

/** A conversation with its case, as CONVERSATION_SELECT returns it. */
export interface ConversationRow {
  id: string;
  reference_id: string;
  owner_user_id: string | null;
  owner_session_key: string;
  title: string | null;
  status: SupportConversationStoredStatus;
  handler: SupportHandler;
  message_seq: string | number;
  surface: string;
  page_path: string | null;
  product_surface: string | null;
  contact_email: string | null;
  created_at: string | Date;
  last_activity_at: string | Date;
  assistant_pending: boolean;
  /** A lease outlived its bound: the next read posts assistant_unavailable. */
  assistant_turn_stale: boolean;
  /** The assistant owes an answer and no turn is running: a hand-back, or a send that lost its claim. */
  assistant_due: boolean;
  ticket_id: string | null;
  ticket_status: TicketStatus | null;
  ticket_assigned: boolean | null;
  assignee_display_name: string | null;
  ticket_category: SupportCaseCategory | null;
  ticket_waiting_on: SupportWaitingOn | null;
  ticket_response_due_at: string | Date | null;
  ticket_created_at: string | Date | null;
  ticket_resolved_at: string | Date | null;
  ticket_closed_at: string | Date | null;
}

export interface ConversationSummaryRow extends ConversationRow {
  last_message_author: SupportMessageAuthor | null;
  last_message_body: string | null;
  last_message_via: SupportUnprovenVia | null;
}

/**
 * The assistant counts as pending while its lease is younger than the bound;
 * `$bound` is the parameter index of the bound in seconds. A person given a finished case is not
 * announced, so an assignment line older than the assignment names somebody who had it before.
 */
export function conversationSelect(bound: string): string {
  return `select s.id, s.reference_id, s.owner_user_id, s.owner_session_key, s.title, s.status,
         s.handler, s.message_seq, s.surface, s.page_path, s.product_surface, s.contact_email,
         s.created_at, s.last_activity_at,
         (s.handler = 'ai' and s.ai_turn_token is not null
           and s.ai_turn_started_at > now() - make_interval(secs => ${bound}::double precision))
           as assistant_pending,
         (s.ai_turn_token is not null
           and s.ai_turn_started_at <= now() - make_interval(secs => ${bound}::double precision))
           as assistant_turn_stale,
         (s.handler = 'ai' and s.status = 'active' and s.ai_turn_token is null
           and s.last_customer_seq > s.ai_answered_seq) as assistant_due,
         t.id as ticket_id, t.status as ticket_status,
         t.assigned_to_user_id is not null as ticket_assigned,
         case when t.assigned_to_user_id is null then null else (
           select coalesce(e.payload ->> 'assigneeDisplayName', e.author_display_name)
             from public.support_handoff_messages e
            where e.session_id = s.id
              and ((e.kind = 'event' and e.event_type = 'case_assigned'
                     and e.created_at >= t.assigned_at)
                   or (e.author = 'agent' and e.author_user_id = t.assigned_to_user_id))
            order by e.seq desc
            limit 1
         ) end as assignee_display_name,
         t.category as ticket_category, t.waiting_on as ticket_waiting_on,
         t.response_due_at as ticket_response_due_at, t.created_at as ticket_created_at,
         t.resolved_at as ticket_resolved_at, t.closed_at as ticket_closed_at
    from public.support_handoff_sessions s
    left join public.support_tickets t on t.handoff_session_id = s.id`;
}

const PREVIEW_CHARS = 160;

function iso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function isoOrNull(value: string | Date | null): string | null {
  return value === null ? null : iso(value);
}

export function toCaseView(row: ConversationRow): SupportCaseView | null {
  if (!row.ticket_id || !row.ticket_status || !row.ticket_created_at) return null;
  const assigned = row.ticket_assigned === true;
  const customerStatus = supportCaseCustomerStatus(row.ticket_status, assigned);
  const label = SUPPORT_CASE_CUSTOMER_LABEL[customerStatus];
  return {
    ticketId: row.ticket_id,
    referenceId: row.reference_id,
    status: row.ticket_status,
    customerStatus,
    statusLabel: label.label,
    statusDetail: label.detail,
    assigned,
    assigneeDisplayName: assigned ? row.assignee_display_name : null,
    category: row.ticket_category ?? 'other',
    waitingOn: row.ticket_waiting_on ?? 'support',
    responseDueAt: isoOrNull(row.ticket_response_due_at),
    openedAt: iso(row.ticket_created_at),
    resolvedAt: isoOrNull(row.ticket_resolved_at),
    closedAt: isoOrNull(row.ticket_closed_at),
  };
}

export function toConversationView(row: ConversationRow): SupportConversationView {
  return {
    id: row.id,
    referenceId: row.reference_id,
    title: row.title,
    status: supportConversationStatus(row.status),
    handler: row.handler,
    createdAt: iso(row.created_at),
    lastActivityAt: iso(row.last_activity_at),
    lastSeq: Number(row.message_seq),
    assistantPending: row.assistant_pending === true,
    case: toCaseView(row),
  };
}

export function toConversationSummary(row: ConversationSummaryRow): SupportConversationSummary {
  const body = row.last_message_body?.replace(/\s+/g, ' ').trim() ?? null;
  return {
    ...toConversationView(row),
    lastMessagePreview: body
      ? body.length > PREVIEW_CHARS
        ? `${body.slice(0, PREVIEW_CHARS - 1)}…`
        : body
      : null,
    lastMessageAuthor: row.last_message_author,
    lastMessageVia: row.last_message_via,
  };
}

/**
 * The customer's view of a thread row. A stored assistant payload that no
 * longer fits the contract is shown without its extras rather than as
 * unchecked structure, and no row ever carries the author's user id.
 */
export function toMessageView(row: MessageRow): SupportMessageView {
  const seq = Number(row.seq);
  const createdAt = iso(row.created_at);
  if (row.kind === 'event') {
    return {
      seq,
      createdAt,
      body: row.body,
      author: 'system',
      kind: 'event',
      eventType: row.event_type ?? 'event',
      authorDisplayName: null,
      clientMessageId: null,
      payload: row.payload ?? {},
    } satisfies SupportEventMessageView;
  }
  switch (row.author) {
    case 'user': {
      const via = row.via ?? row.payload?.['via'];
      return {
        seq,
        createdAt,
        body: row.body,
        author: 'user',
        kind: 'message',
        eventType: null,
        authorDisplayName: null,
        clientMessageId: row.client_message_id,
        payload: isSupportUnprovenVia(via) ? { via } : {},
      };
    }
    case 'ai': {
      const payload = SupportAssistantPayloadSchema.safeParse(row.payload);
      return {
        seq,
        createdAt,
        body: row.body,
        author: 'ai',
        kind: 'message',
        eventType: null,
        authorDisplayName: null,
        clientMessageId: null,
        payload: payload.success ? payload.data : EMPTY_SUPPORT_ASSISTANT_PAYLOAD,
      };
    }
    case 'agent':
      return {
        seq,
        createdAt,
        body: row.body,
        author: 'agent',
        kind: 'message',
        eventType: null,
        authorDisplayName: row.author_display_name,
        clientMessageId: null,
        payload: {},
      };
    case 'system':
      return {
        seq,
        createdAt,
        body: row.body,
        author: 'system',
        kind: 'message',
        eventType: null,
        authorDisplayName: null,
        clientMessageId: null,
        payload: {},
      };
  }
}

export function toStaffMessageView(row: MessageRow): SupportStaffMessageView {
  return {
    ...toMessageView(row),
    authorUserId: row.author === 'agent' ? row.author_user_id : null,
  };
}

export function toEventView(row: MessageRow): SupportEventMessageView {
  const view = toMessageView(row);
  if (view.kind !== 'event') throw new Error('Expected a status event row');
  return view;
}
