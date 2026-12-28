import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  FINISHED_TICKET_STATUSES,
  SUPPORT_CASE_CATEGORY_LABEL,
  SupportCaseHandoverSchema,
  canDeskTransition,
  supportCaseCustomerStatus,
  type SupportCaseCategory,
  type SupportCaseHandover,
  type SupportDeskCasePatch,
  type SupportDiagnostics,
  type SupportEscalationReason,
  type SupportEventMessageView,
  type SupportHandler,
  type SupportProductSurface,
  type SupportResponseCommitment,
  type SupportStaffMessageView,
  type SupportUnprovenVia,
  type SupportWaitingOn,
  type TicketPriority,
  type TicketStatus,
} from '@agiworkforce/cloud-contracts/support';

import { logger } from '@/lib/logger';
import { sliceWholeCodePoints } from '@/lib/server/chat-file-preparation/text-stream';
import {
  priorityRank,
  resolveSupportPriority,
  withCategoryFloor,
} from '@/lib/support/handoff/priority';
import { queueSupportNotification } from '@/lib/support/notifications/outbox';
import { canNotifyCustomerByEmail } from '@/lib/support/notifications/recipient';
import {
  responseCommitment,
  responseDueAt,
  type SupportResponsePolicy,
} from '@/lib/support/sla/policy';
import { loadResponsePolicy } from '@/lib/support/sla/settings';
import { storableJson } from '@/lib/storable-text';
import { storable } from '@/lib/support/stored-text';

import {
  appendAgentMessage,
  appendConversationEvent,
  bumpConversationAccessEpoch,
  lockConversation,
  setConversationHandler,
} from '@/lib/support/conversation';
import { UNPROVEN_REQUESTER_REASONS } from './case-words';
import { listAssignableStaff } from './desk-store';
import { handoverIssue, readHandover } from './handover';

/**
 * The case service (D-2026-12-13-02): one support case per conversation, its
 * lifecycle, assignment, response deadlines and history. Every function takes the
 * caller's transaction and locks the conversation and then the case row, so two specialists (or a
 * specialist and the customer) acting at once serialise on it; a staff change names
 * the version it read and fails as stale when the case moved under it.
 *
 * Messages and status events go into the conversation only through the
 * conversation service; this module writes the case tables.
 */

export type Tx = Pick<DatabaseAdapter, 'query'>;

export type CaseActor =
  | {
      kind: 'customer';
      userId: string | null;
      /** Set when nobody signed in did it: the history then names no account as its author. */
      via?: SupportUnprovenVia | null;
    }
  | { kind: 'ai' }
  | { kind: 'staff'; userId: string }
  | { kind: 'system' };

export class CaseNotFoundError extends Error {
  constructor() {
    super('No such support case');
    this.name = 'CaseNotFoundError';
  }
}

export class StaleCaseVersionError extends Error {
  constructor(readonly currentVersion: number) {
    super('The case changed since it was read');
    this.name = 'StaleCaseVersionError';
  }
}

/** The customer wrote after the last message the specialist had on screen. */
export class UnseenCustomerMessageError extends Error {
  constructor(readonly currentVersion: number) {
    super('The customer wrote again before this was sent');
    this.name = 'UnseenCustomerMessageError';
  }
}

export class InvalidCaseTransitionError extends Error {
  constructor(
    readonly from: TicketStatus,
    readonly to: TicketStatus,
  ) {
    super(`A case cannot move from ${from} to ${to}`);
    this.name = 'InvalidCaseTransitionError';
  }
}

export class AssigneeNotEligibleError extends Error {
  constructor() {
    super('That person cannot be assigned support cases');
    this.name = 'AssigneeNotEligibleError';
  }
}

/**
 * Access recovery and account appeals are answered by a person only: the requester may
 * not be the account holder (they reach the conversation through an emailed link), so
 * the assistant, which acts with the account's tools, never takes such a case back.
 */
export class PersonOnlyCaseError extends Error {
  constructor() {
    super('Only a person answers this case');
    this.name = 'PersonOnlyCaseError';
  }
}

/** Changing who answers tells the customer that somebody does, which is untrue of a finished case. */
export class FinishedCaseError extends Error {
  constructor() {
    super('Nobody takes over or hands back a finished case');
    this.name = 'FinishedCaseError';
  }
}

export class ConversationNotFoundError extends Error {
  constructor() {
    super('No such support conversation');
    this.name = 'ConversationNotFoundError';
  }
}

/** Who owes the next message once a case is in a status. */
export function waitingOnFor(status: TicketStatus): SupportWaitingOn {
  switch (status) {
    case 'open':
    case 'in_progress':
      return 'support';
    case 'awaiting_customer':
      return 'customer';
    case 'resolved':
    case 'closed':
      return 'none';
  }
}

interface CaseLockRow {
  id: string;
  handoff_session_id: string;
  user_id: string | null;
  status: TicketStatus;
  priority: TicketPriority;
  category: SupportCaseCategory;
  assigned_to_user_id: string | null;
  waiting_on: SupportWaitingOn;
  response_due_at: string | null;
  first_response_at: string | null;
  handover: unknown;
  tags: string[];
  version: number;
  escalation_reason: string | null;
  reference_id: string;
  handler: SupportHandler;
  owner_user_id: string | null;
  contact_email: string | null;
  last_customer_message_at: string | null;
  last_customer_seq: string | number;
  last_staff_message_at: string | null;
  reopened_count: number;
  created_at: string;
}

const LOCK_CASE = `
  select t.id, t.handoff_session_id, t.user_id, t.status, t.priority, t.category,
         t.assigned_to_user_id, t.waiting_on, t.response_due_at, t.first_response_at,
         t.handover, t.tags, t.version, t.escalation_reason, t.created_at,
         t.last_customer_message_at, t.last_staff_message_at, t.reopened_count,
         s.reference_id, s.handler, s.owner_user_id, s.contact_email, s.last_customer_seq
    from public.support_tickets t
    join public.support_handoff_sessions s on s.id = t.handoff_session_id`;

/**
 * Locks in the order the conversation service uses (conversation row, then the case),
 * so a staff write and a customer send cannot deadlock on each other.
 */
async function lockCaseById(tx: Tx, ticketId: string): Promise<CaseLockRow> {
  const found = await tx.query<{ handoff_session_id: string }>(
    'select handoff_session_id from public.support_tickets where id = $1',
    [ticketId],
  );
  const conversationId = found[0]?.handoff_session_id;
  if (!conversationId) throw new CaseNotFoundError();
  await lockConversation(tx, conversationId);
  const rows = await tx.query<CaseLockRow>(`${LOCK_CASE} where t.id = $1 for update of t`, [
    ticketId,
  ]);
  const row = rows[0];
  if (!row || row.handoff_session_id !== conversationId) throw new CaseNotFoundError();
  return row;
}

/** The caller has already locked the conversation row. */
async function lockCaseByConversation(tx: Tx, conversationId: string): Promise<CaseLockRow | null> {
  const rows = await tx.query<CaseLockRow>(
    `${LOCK_CASE} where t.handoff_session_id = $1 for update of t`,
    [conversationId],
  );
  return rows[0] ?? null;
}

function assertVersion(row: CaseLockRow, expected: number): void {
  if (row.version !== expected) throw new StaleCaseVersionError(row.version);
}

function actorKind(actor: CaseActor): 'customer' | 'ai' | 'staff' | 'system' {
  return actor.kind;
}

function actorUserId(actor: CaseActor): string | null {
  switch (actor.kind) {
    case 'staff':
      return actor.userId;
    case 'customer':
      return actor.via ? null : actor.userId;
    default:
      return null;
  }
}

/**
 * A finished case ends every emailed link to its conversation (F1): a link minted
 * before the case was resolved or closed stops working, so a link that leaked cannot
 * read what is posted later. No link is minted while the case is finished, and a
 * reopen bumps the epoch again, so only links minted after the reopen work.
 */
async function endAccessLinks(tx: Tx, conversationId: string): Promise<void> {
  await bumpConversationAccessEpoch(tx, conversationId);
}

/** A row in the staff-only case history. Never message text or a note body. */
export async function recordCaseEvent(
  tx: Tx,
  ticketId: string,
  actor: CaseActor,
  eventType: string,
  detail: Record<string, unknown> = {},
): Promise<void> {
  const via = actor.kind === 'customer' ? actor.via : null;
  await tx.query(
    `insert into public.support_ticket_events (ticket_id, actor_kind, actor_user_id, event_type, detail)
     values ($1, $2, $3, $4, $5::jsonb)`,
    [
      ticketId,
      actorKind(actor),
      actorUserId(actor),
      eventType,
      JSON.stringify(via ? { ...detail, via } : detail),
    ],
  );
}

/** A new version, so an open desk reads the case again and shows what changed beside it. */
export async function touchCase(tx: Tx, ticketId: string): Promise<void> {
  await tx.query(
    'update public.support_tickets set version = version + 1, updated_at = now() where id = $1',
    [ticketId],
  );
}

/** The specialist's first name, as the customer sees it. Never an email or an id. */
export async function staffFirstName(tx: Tx, userId: string): Promise<string> {
  const rows = await tx.query<{ display_name: string | null }>(
    'select display_name from public.profiles where id = $1',
    [userId],
  );
  const first = rows[0]?.display_name?.trim().split(/\s+/)[0];
  if (first && !first.includes('@') && first.length <= 80) return first;
  return 'Support';
}

/** Every path that opens a case hands over here, whatever it had cleared or cut before. */
function mergeHandover(
  current: unknown,
  given: SupportCaseHandover | undefined,
): SupportCaseHandover {
  const prior = readHandover(current);
  if (!given) return prior;
  const next = storable({ ...given, issue: handoverIssue(given.issue) });
  const unique = <T>(items: T[], key: (item: T) => string, max: number): T[] => {
    const seen = new Set<string>();
    return items
      .filter((item) => {
        const k = key(item);
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .slice(-max);
  };
  return SupportCaseHandoverSchema.parse({
    issue: next.issue || prior.issue,
    findings: unique(
      [...prior.findings, ...next.findings],
      (f) => `${f.label}\u0000${f.value}`,
      20,
    ),
    stepsTried: unique([...prior.stepsTried, ...next.stepsTried], (s) => s, 20),
    actionsTaken: unique([...prior.actionsTaken, ...next.actionsTaken], (s) => s, 20),
    references: { ...prior.references, ...next.references },
  });
}

export const STAFF_JOINED_TEXT = 'A specialist from the support team joined this conversation.';

function commitmentView(
  priority: TicketPriority,
  openedAt: Date,
  policy: SupportResponsePolicy,
  canEmailCustomer: boolean,
): SupportResponseCommitment {
  const commitment = responseCommitment({ priority, openedAt, policy, canEmailCustomer });
  return { text: commitment.text, earliestAt: commitment.earliestAt, dueAt: commitment.dueAt };
}

// --- Open or reopen ---------------------------------------------------------------

export interface OpenOrReopenCaseInput {
  conversationId: string;
  escalationReason: SupportEscalationReason;
  category?: SupportCaseCategory;
  priority?: TicketPriority;
  handover?: SupportCaseHandover;
  productSurface?: SupportProductSurface | null;
  /**
   * The account the case is about when the requester is not signed in to it (access
   * recovery, a signed-out appeal). Staff must verify the requester before acting.
   */
  subjectUserId?: string | null;
  /** A diagnostics export the customer reviewed and chose to attach; replaces an earlier one. */
  diagnostics?: SupportDiagnostics | null;
  actor: CaseActor;
  /** Overrides now, for tests. */
  now?: Date;
}

export interface OpenedCase {
  ticketId: string;
  reference: string;
  created: boolean;
  reopened: boolean;
  /** The case was already open and waiting on support; nothing new was posted. */
  alreadyOpen: boolean;
  commitment: SupportResponseCommitment | null;
  /** Thread rows this call posted, ascending. */
  events: SupportEventMessageView[];
}

interface ConversationLockRow {
  id: string;
  reference_id: string;
  owner_user_id: string | null;
  contact_email: string | null;
  handler: SupportHandler;
  title: string | null;
  last_customer_message_at: string | null;
  support_tier: string | null;
  product_surface: SupportProductSurface | null;
}

/**
 * Opens the conversation's case, or reopens it when it was resolved or closed, and
 * tells the customer the response commitment. Idempotent per conversation: a case
 * that is already open and waiting on support is returned untouched apart from the
 * handover, which gains any new findings.
 */
export async function openOrReopenCase(tx: Tx, input: OpenOrReopenCaseInput): Promise<OpenedCase> {
  const now = input.now ?? new Date();
  const conversations = await tx.query<ConversationLockRow>(
    `select id, reference_id, owner_user_id, contact_email, handler, title,
            last_customer_message_at, support_tier, product_surface
       from public.support_handoff_sessions
      where id = $1
      for update`,
    [input.conversationId],
  );
  const conversation = conversations[0];
  if (!conversation) throw new ConversationNotFoundError();

  const existing = await lockCaseByConversation(tx, input.conversationId);
  const policy = await loadResponsePolicy();
  const canEmail = await canNotifyCustomerByEmail(tx, input.conversationId);
  const events: SupportEventMessageView[] = [];

  // A specialist stepping in needs no promise to the customer and no alert to the
  // team: the specialist is already there and takes the conversation next.
  const staffInitiated = input.escalationReason === 'staff_initiated';
  const announce = (commitment: SupportResponseCommitment) =>
    staffInitiated
      ? { body: STAFF_JOINED_TEXT, commitment: null }
      : { body: commitment.text, commitment };

  const moveHandlerToHumanRequested = async () => {
    const nobodyHasIt = conversation.handler === 'human' && existing?.assigned_to_user_id === null;
    if ((conversation.handler !== 'ai' && !nobodyHasIt) || staffInitiated) return;
    const changed = await setConversationHandler(tx, {
      conversationId: conversation.id,
      to: 'human_requested',
      expectedFrom: [conversation.handler],
      changedBy: actorUserId(input.actor),
    });
    if (changed.event) events.push(changed.event);
  };

  if (!existing) {
    const accountId = conversation.owner_user_id ?? input.subjectUserId ?? null;
    const category = input.category ?? 'other';
    const account = (await resolveSupportPriority(tx, accountId)).priority;
    // The caller's priority can raise the one the account's plan is promised, never lower it.
    const requested =
      input.priority && priorityRank(input.priority) < priorityRank(account)
        ? input.priority
        : account;
    const priority = withCategoryFloor(requested, category);
    const handover = mergeHandover({}, input.handover);
    const dueAt = responseDueAt(now, priority, policy).toISOString();
    const profile = accountId
      ? (
          await tx.query<{ display_name: string | null; email: string | null }>(
            'select display_name, email from public.profiles where id = $1',
            [accountId],
          )
        )[0]
      : undefined;
    const subject =
      conversation.title?.trim() || `${SUPPORT_CASE_CATEGORY_LABEL[category]} request`;
    const inserted = await tx.query<{ id: string }>(
      `insert into public.support_tickets
         (user_id, name, email, subject, message, status, priority, support_tier,
          handoff_session_id, category, product_surface, escalation_reason, handover,
          waiting_on, first_response_due_at, response_due_at, last_customer_message_at,
          diagnostics)
       values ($1, $2, $3, $4, $5, 'open', $6, $7, $8, $9, $10, $11, $12::jsonb,
               'support', $13, $13, $14, $15::jsonb)
       returning id`,
      [
        accountId,
        profile?.display_name?.trim() || 'Customer',
        conversation.contact_email ?? profile?.email ?? '',
        sliceWholeCodePoints(subject, 200),
        handover.issue || subject,
        priority,
        conversation.support_tier,
        conversation.id,
        category,
        input.productSurface ?? conversation.product_surface ?? null,
        input.escalationReason,
        JSON.stringify(handover),
        dueAt,
        conversation.last_customer_message_at,
        input.diagnostics ? storableJson(input.diagnostics) : null,
      ],
    );
    const ticketId = (inserted[0] as { id: string }).id;
    const commitment = commitmentView(priority, now, policy, canEmail);
    await moveHandlerToHumanRequested();
    events.push(
      await appendConversationEvent(tx, {
        conversationId: conversation.id,
        eventType: 'case_opened',
        body: announce(commitment).body,
        payload: {
          referenceId: conversation.reference_id,
          commitment: announce(commitment).commitment,
        },
      }),
    );
    await recordCaseEvent(tx, ticketId, input.actor, 'case_opened', {
      reason: input.escalationReason,
      priority,
      category,
      dueAt,
    });
    if (!staffInitiated)
      await queueSupportNotification(tx, {
        conversationId: conversation.id,
        ticketId,
        eventType: 'staff_case_opened',
        dedupeKey: `staff_case_opened:${ticketId}:${0}`,
      });
    logger.info({ ticketId, reason: input.escalationReason }, '[support-case] opened');
    return {
      ticketId,
      reference: conversation.reference_id,
      created: true,
      reopened: false,
      alreadyOpen: false,
      commitment: announce(commitment).commitment,
      events,
    };
  }

  const handover = mergeHandover(existing.handover, input.handover);
  if (input.diagnostics) {
    await tx.query(`update public.support_tickets set diagnostics = $2::jsonb where id = $1`, [
      existing.id,
      storableJson(input.diagnostics),
    ]);
  }

  if (FINISHED_TICKET_STATUSES.includes(existing.status)) {
    const reopenedCategory =
      existing.category === 'other' && input.category ? input.category : existing.category;
    const reopenedPriority = withCategoryFloor(existing.priority, reopenedCategory);
    const dueAt = responseDueAt(now, reopenedPriority, policy).toISOString();
    const reopenedTo: TicketStatus = existing.assigned_to_user_id ? 'in_progress' : 'open';
    const updated = await tx.query<{ reopened_count: number }>(
      `update public.support_tickets
          set status = $2, waiting_on = 'support', response_due_at = $3,
              reopened_count = reopened_count + 1, reopened_at = $4, resolved_at = null,
              closed_at = null, escalation_reason = case when escalation_reason = any($8::text[]) then escalation_reason else $5 end,
              handover = $6::jsonb,
              category = $7, priority = $9,
              updated_at = $4, version = version + 1
        where id = $1
        returning reopened_count`,
      [
        existing.id,
        reopenedTo,
        dueAt,
        now.toISOString(),
        input.escalationReason,
        JSON.stringify(handover),
        reopenedCategory,
        [...UNPROVEN_REQUESTER_REASONS],
        reopenedPriority,
      ],
    );
    await bumpConversationAccessEpoch(tx, conversation.id);
    const commitment = commitmentView(reopenedPriority, now, policy, canEmail);
    await moveHandlerToHumanRequested();
    events.push(
      await appendConversationEvent(tx, {
        conversationId: conversation.id,
        eventType: 'case_reopened',
        body: announce(commitment).body,
        payload: {
          referenceId: conversation.reference_id,
          commitment: announce(commitment).commitment,
        },
      }),
    );
    await recordCaseEvent(tx, existing.id, input.actor, 'case_reopened', {
      from: existing.status,
      to: reopenedTo,
      reason: input.escalationReason,
      dueAt,
    });
    if (!staffInitiated)
      await queueSupportNotification(tx, {
        conversationId: conversation.id,
        ticketId: existing.id,
        eventType: 'staff_case_opened',
        dedupeKey: `staff_case_opened:${existing.id}:${updated[0]?.reopened_count ?? 0}`,
      });
    return {
      ticketId: existing.id,
      reference: conversation.reference_id,
      created: false,
      reopened: true,
      alreadyOpen: false,
      commitment: announce(commitment).commitment,
      events,
    };
  }

  // Already active. A customer asking again while the case waits on them, or after
  // the assistant was given the conversation back, puts it back in support's court.
  const needsSupport = existing.waiting_on !== 'support' || conversation.handler === 'ai';
  if (!needsSupport) {
    await tx.query(
      `update public.support_tickets set handover = $2::jsonb, updated_at = now() where id = $1`,
      [existing.id, JSON.stringify(handover)],
    );
    return {
      ticketId: existing.id,
      reference: conversation.reference_id,
      created: false,
      reopened: false,
      alreadyOpen: true,
      commitment: existing.response_due_at
        ? {
            ...commitmentView(existing.priority, now, policy, canEmail),
            dueAt: new Date(existing.response_due_at).toISOString(),
          }
        : null,
      events,
    };
  }

  const dueAt = responseDueAt(now, existing.priority, policy).toISOString();
  const nextStatus: TicketStatus =
    existing.status === 'awaiting_customer' ? 'in_progress' : existing.status;
  await tx.query(
    `update public.support_tickets
        set status = $2, waiting_on = 'support', response_due_at = $3, handover = $4::jsonb,
            escalation_reason = case when escalation_reason = any($6::text[])
                                     then escalation_reason else $5 end,
            updated_at = now(), version = version + 1
      where id = $1`,
    [
      existing.id,
      nextStatus,
      dueAt,
      JSON.stringify(handover),
      input.escalationReason,
      [...UNPROVEN_REQUESTER_REASONS],
    ],
  );
  const commitment = commitmentView(existing.priority, now, policy, canEmail);
  await moveHandlerToHumanRequested();
  events.push(
    await appendConversationEvent(tx, {
      conversationId: conversation.id,
      eventType: 'case_reopened',
      body: announce(commitment).body,
      payload: {
        referenceId: conversation.reference_id,
        commitment: announce(commitment).commitment,
      },
    }),
  );
  await recordCaseEvent(tx, existing.id, input.actor, 'case_escalated_again', {
    reason: input.escalationReason,
    dueAt,
  });
  if (!staffInitiated)
    await queueSupportNotification(tx, {
      conversationId: conversation.id,
      ticketId: existing.id,
      eventType: 'staff_customer_waiting',
      dedupeKey: `staff_customer_waiting:${existing.id}:v${existing.version + 1}`,
    });
  return {
    ticketId: existing.id,
    reference: conversation.reference_id,
    created: false,
    reopened: false,
    alreadyOpen: false,
    commitment: announce(commitment).commitment,
    events,
  };
}

// --- The customer writes ----------------------------------------------------------

/**
 * One alert per silence: the key holds until support replies again or the case reopens, so
 * a customer who writes five messages in a row sends one email. Nothing of what they wrote
 * is in it.
 */
async function alertStaffCustomerWaiting(
  tx: Tx,
  row: CaseLockRow,
  conversationId: string,
  reopened: boolean,
): Promise<void> {
  // The alert for a case nobody has acted on yet is the one its opening queued. One that
  // waited for the customer has been acted on.
  if (
    !reopened &&
    row.handler !== 'human' &&
    row.waiting_on === 'support' &&
    row.last_staff_message_at === null
  ) {
    return;
  }
  const round = row.reopened_count + (reopened ? 1 : 0);
  const lastReply = row.last_staff_message_at ? new Date(row.last_staff_message_at).getTime() : 0;
  await queueSupportNotification(tx, {
    conversationId,
    ticketId: row.id,
    eventType: 'staff_customer_waiting',
    dedupeKey: `staff_customer_waiting:${row.id}:${round}:${lastReply}`,
  });
}

/**
 * Called by the conversation service in the transaction that stored a customer
 * message. While the assistant holds the conversation an unfinished case is left alone
 * (the assistant answers); otherwise the message puts the case back in support's court.
 * A finished case always reopens for a person, as its email promises. A message written
 * on the ticket itself starts no assistant turn, so `needsPerson` gives it to support
 * whoever holds the conversation.
 */
export async function onCustomerMessage(
  tx: Tx,
  input: {
    conversationId: string;
    messageSeq: number;
    at: Date;
    needsPerson?: boolean;
    /** Set when nobody signed in wrote it. */
    via?: SupportUnprovenVia | null;
  },
): Promise<{ reopened: boolean; events: SupportEventMessageView[] }> {
  const existing = await lockCaseByConversation(tx, input.conversationId);
  if (!existing) return { reopened: false, events: [] };
  const writer: CaseActor = {
    kind: 'customer',
    userId: existing.owner_user_id,
    via: input.via ?? null,
  };
  const at = input.at.toISOString();

  if (existing.handler === 'ai') {
    await tx.query(
      `update public.support_tickets set last_customer_message_at = $2 where id = $1`,
      [existing.id, at],
    );
    if (!input.needsPerson && !FINISHED_TICKET_STATUSES.includes(existing.status)) {
      return { reopened: false, events: [] };
    }
    const prior = existing.escalation_reason as SupportEscalationReason | null;
    const opened = await openOrReopenCase(tx, {
      conversationId: input.conversationId,
      escalationReason: prior && prior !== 'staff_initiated' ? prior : 'user_requested',
      actor: writer,
      now: input.at,
    });
    return { reopened: opened.reopened, events: opened.events };
  }

  const policy = await loadResponsePolicy();
  const events: SupportEventMessageView[] = [];

  // Coming back to support with no assignee, it waits for a specialist, whoever wrote last.
  if (existing.waiting_on !== 'support' && existing.assigned_to_user_id === null) {
    await moveHandler(tx, existing, writer, 'human_requested', false);
  }

  if (FINISHED_TICKET_STATUSES.includes(existing.status)) {
    const dueAt = responseDueAt(input.at, existing.priority, policy).toISOString();
    const reopenedTo: TicketStatus = existing.assigned_to_user_id ? 'in_progress' : 'open';
    await tx.query(
      `update public.support_tickets
          set status = $2, waiting_on = 'support', response_due_at = $3,
              last_customer_message_at = $4, reopened_count = reopened_count + 1,
              reopened_at = $4, resolved_at = null, closed_at = null, updated_at = $4,
              version = version + 1
        where id = $1`,
      [existing.id, reopenedTo, dueAt, at],
    );
    await bumpConversationAccessEpoch(tx, input.conversationId);
    events.push(
      await appendConversationEvent(tx, {
        conversationId: input.conversationId,
        eventType: 'case_status_changed',
        body: `Your case is open again: ${statusLine(reopenedTo, existing.assigned_to_user_id !== null)}.`,
        payload: {
          from: existing.status,
          to: reopenedTo,
          customerStatus: supportCaseCustomerStatus(
            reopenedTo,
            existing.assigned_to_user_id !== null,
          ),
        },
      }),
    );
    await recordCaseEvent(tx, existing.id, writer, 'case_reopened', {
      from: existing.status,
      to: reopenedTo,
      messageSeq: input.messageSeq,
      dueAt,
    });
    await alertStaffCustomerWaiting(tx, existing, input.conversationId, true);
    return { reopened: true, events };
  }

  await alertStaffCustomerWaiting(tx, existing, input.conversationId, false);
  if (existing.waiting_on === 'support') {
    // The version moves with every message, so a change made before a specialist read this
    // one is refused as stale instead of finishing the case over it.
    await tx.query(
      `update public.support_tickets
          set last_customer_message_at = $2,
              response_due_at = coalesce(response_due_at, $3), updated_at = $2,
              version = version + 1
        where id = $1`,
      [existing.id, at, responseDueAt(input.at, existing.priority, policy).toISOString()],
    );
    return { reopened: false, events };
  }

  const nextStatus: TicketStatus =
    existing.status === 'awaiting_customer' ? 'in_progress' : existing.status;
  const dueAt = responseDueAt(input.at, existing.priority, policy).toISOString();
  await tx.query(
    `update public.support_tickets
        set status = $2, waiting_on = 'support', response_due_at = $3,
            last_customer_message_at = $4, updated_at = $4, version = version + 1
      where id = $1`,
    [existing.id, nextStatus, dueAt, at],
  );
  await recordCaseEvent(tx, existing.id, writer, 'customer_replied', {
    from: existing.status,
    to: nextStatus,
    messageSeq: input.messageSeq,
    dueAt,
  });
  return { reopened: false, events };
}

/**
 * A customer message stored with a request for a person: the request has already moved the case,
 * and this only records that they wrote. The version moves with it, so a change made before a
 * specialist read it is refused.
 */
export async function noteCustomerMessage(
  tx: Tx,
  input: { conversationId: string; at: Date },
): Promise<void> {
  await tx.query(
    `update public.support_tickets
        set last_customer_message_at = $2, updated_at = now(), version = version + 1
      where handoff_session_id = $1`,
    [input.conversationId, input.at.toISOString()],
  );
}

function statusLine(status: TicketStatus, assigned: boolean): string {
  switch (supportCaseCustomerStatus(status, assigned)) {
    case 'submitted':
      return 'submitted, awaiting review';
    case 'assigned':
      return 'assigned to a specialist';
    case 'in_progress':
      return 'in progress';
    case 'waiting_for_you':
      return 'waiting for your reply';
    case 'resolved':
      return 'resolved';
    case 'closed':
      return 'closed';
  }
}

// --- Staff actions ----------------------------------------------------------------

export interface CaseMutationResult {
  ticketId: string;
  /** Thread rows this request wrote, ascending. */
  messages: SupportStaffMessageView[];
  replayed: boolean;
}

async function moveHandler(
  tx: Tx,
  row: CaseLockRow,
  actor: CaseActor,
  to: SupportHandler,
  postEvent = true,
): Promise<SupportEventMessageView | null> {
  if (row.handler === to) return null;
  const changed = await setConversationHandler(tx, {
    conversationId: row.handoff_session_id,
    to,
    changedBy: actorUserId(actor),
    postEvent,
  });
  await recordCaseEvent(tx, row.id, actor, 'handler_changed', { from: row.handler, to });
  return changed.event;
}

async function takeHandler(
  tx: Tx,
  row: CaseLockRow,
  staffUserId: string,
  messages: SupportStaffMessageView[],
  postEvent = true,
): Promise<void> {
  const event = await moveHandler(
    tx,
    row,
    { kind: 'staff', userId: staffUserId },
    'human',
    postEvent,
  );
  if (event) messages.push({ ...event, authorUserId: null });
}

async function assignToSelfIfUnassigned(
  tx: Tx,
  row: CaseLockRow,
  staffUserId: string,
  messages: SupportStaffMessageView[],
  postEvent = true,
): Promise<boolean> {
  if (row.assigned_to_user_id) return false;
  await tx.query(
    `update public.support_tickets set assigned_to_user_id = $2, assigned_at = now() where id = $1`,
    [row.id, staffUserId],
  );
  if (postEvent) {
    const name = await staffFirstName(tx, staffUserId);
    const event = await appendConversationEvent(tx, {
      conversationId: row.handoff_session_id,
      eventType: 'case_assigned',
      body: `${name} from the support team has your case.`,
      payload: { assigneeDisplayName: name },
    });
    messages.push({ ...event, authorUserId: null });
  }
  await recordCaseEvent(tx, row.id, { kind: 'staff', userId: staffUserId }, 'case_assigned', {
    from: null,
    to: staffUserId,
  });
  return true;
}

async function postStatusChange(
  tx: Tx,
  row: CaseLockRow,
  to: TicketStatus,
  assigned: boolean,
  actor: CaseActor,
  messages: SupportStaffMessageView[],
): Promise<void> {
  const event = await appendConversationEvent(tx, {
    conversationId: row.handoff_session_id,
    eventType: 'case_status_changed',
    body: `Case status: ${statusLine(to, assigned)}.`,
    payload: { from: row.status, to, customerStatus: supportCaseCustomerStatus(to, assigned) },
  });
  messages.push({ ...event, authorUserId: null });
  await recordCaseEvent(tx, row.id, actor, 'case_status_changed', { from: row.status, to });
}

function statusColumns(to: TicketStatus): string {
  switch (to) {
    case 'resolved':
      return `resolved_at = now(), closed_at = null`;
    case 'closed':
      return `closed_at = now(), resolved_at = coalesce(resolved_at, now())`;
    default:
      return `resolved_at = null, closed_at = null`;
  }
}

/**
 * A specialist's public reply into the case's conversation. The first reply takes
 * the conversation from the assistant and, on an unassigned case, assigns it to the
 * specialist. A retried send with the same client id is the same message and changes
 * nothing again.
 *
 * `lastSeenSeq` is the last thread row the specialist had. When the customer wrote after
 * it, a reply that would resolve the case is refused, and one that would wait for the
 * customer leaves the case with support, which still owes that message an answer.
 */
export async function replyToCase(
  tx: Tx,
  input: {
    ticketId: string;
    staffUserId: string;
    clientMessageId: string;
    body: string;
    then: 'awaiting_customer' | 'in_progress' | 'resolved';
    lastSeenSeq?: number;
  },
): Promise<CaseMutationResult & { status: TicketStatus }> {
  const row = await lockCaseById(tx, input.ticketId);
  const name = await staffFirstName(tx, input.staffUserId);
  const appended = await appendAgentMessage(tx, {
    conversationId: row.handoff_session_id,
    authorUserId: input.staffUserId,
    authorDisplayName: name,
    clientMessageId: input.clientMessageId,
    body: input.body,
  });
  if (appended.replayed) {
    return { ticketId: row.id, messages: [], replayed: true, status: row.status };
  }
  const unseen =
    input.lastSeenSeq !== undefined && Number(row.last_customer_seq) > input.lastSeenSeq;
  if (unseen && input.then === 'resolved') throw new UnseenCustomerMessageError(row.version);
  const to = unseen ? 'in_progress' : input.then;
  const finishes = FINISHED_TICKET_STATUSES.includes(to);
  const messages: SupportStaffMessageView[] = [];
  await takeHandler(tx, row, input.staffUserId, messages, !finishes);
  messages.unshift(appended.message);
  const assigned = await assignToSelfIfUnassigned(tx, row, input.staffUserId, messages, !finishes);
  const isAssigned = assigned || row.assigned_to_user_id !== null;

  const waitingOn = waitingOnFor(to);
  let dueAt: string | null = null;
  if (waitingOn === 'support') {
    dueAt = responseDueAt(new Date(), row.priority, await loadResponsePolicy()).toISOString();
  }
  await tx.query(
    `update public.support_tickets
        set status = $2, waiting_on = $3, response_due_at = $4,
            first_response_at = coalesce(first_response_at, now()),
            last_staff_message_at = now(), ${statusColumns(to)},
            updated_at = now(), version = version + 1
      where id = $1`,
    [row.id, to, waitingOn, dueAt],
  );
  if (finishes) await endAccessLinks(tx, row.handoff_session_id);
  if (to !== row.status && !(row.status === 'open' && to === 'in_progress')) {
    await postStatusChange(
      tx,
      row,
      to,
      isAssigned,
      { kind: 'staff', userId: input.staffUserId },
      messages,
    );
  }
  await recordCaseEvent(tx, row.id, { kind: 'staff', userId: input.staffUserId }, 'staff_replied', {
    messageSeq: appended.message.seq,
    statusAfter: to,
  });
  await queueSupportNotification(tx, {
    conversationId: row.handoff_session_id,
    ticketId: row.id,
    eventType: to === 'resolved' ? 'case_resolved' : 'staff_reply',
    dedupeKey: `staff_reply:${row.handoff_session_id}:${appended.message.seq}`,
  });
  messages.sort((a, b) => a.seq - b.seq);
  return { ticketId: row.id, messages, replayed: false, status: to };
}

export async function addCaseNote(
  tx: Tx,
  input: { ticketId: string; staffUserId: string; clientNoteId: string; body: string },
): Promise<{ noteId: string; replayed: boolean }> {
  const row = await lockCaseById(tx, input.ticketId);
  const inserted = await tx.query<{ id: string }>(
    `insert into public.support_ticket_notes (ticket_id, author_user_id, body, client_note_id)
     values ($1, $2, $3, $4)
     on conflict (ticket_id, client_note_id) where client_note_id is not null do nothing
     returning id`,
    [row.id, input.staffUserId, input.body, input.clientNoteId],
  );
  if (inserted[0]) {
    await recordCaseEvent(tx, row.id, { kind: 'staff', userId: input.staffUserId }, 'note_added', {
      noteId: inserted[0].id,
    });
    await tx.query(`update public.support_tickets set updated_at = now() where id = $1`, [row.id]);
    return { noteId: inserted[0].id, replayed: false };
  }
  const existing = await tx.query<{ id: string }>(
    `select id from public.support_ticket_notes where ticket_id = $1 and client_note_id = $2`,
    [row.id, input.clientNoteId],
  );
  return { noteId: (existing[0] as { id: string }).id, replayed: true };
}

/** What a staff change replaced and wrote, field by field, for the audit record. */
export type CaseChangeRecord = Partial<
  Record<'assignee' | 'priority' | 'category' | 'tags' | 'status', unknown>
>;

/** Status, priority, category, assignee and tags in one versioned change. */
export async function updateCase(
  tx: Tx,
  input: { ticketId: string; staffUserId: string; patch: SupportDeskCasePatch; now?: Date },
): Promise<
  CaseMutationResult & { before: Record<string, unknown>; after: Record<string, unknown> }
> {
  const row = await lockCaseById(tx, input.ticketId);
  assertVersion(row, input.patch.expectedVersion);
  const actor: CaseActor = { kind: 'staff', userId: input.staffUserId };
  const messages: SupportStaffMessageView[] = [];
  const before: CaseChangeRecord = {};
  const after: CaseChangeRecord = {};
  const sets: string[] = [];
  const params: unknown[] = [row.id];
  const set = (column: string, value: unknown) => {
    params.push(value);
    sets.push(`${column} = $${params.length}`);
  };

  const { patch } = input;
  let assigneeAfter = row.assigned_to_user_id;
  const statusAfter = patch.status ?? row.status;

  if (patch.assigneeUserId !== undefined && patch.assigneeUserId !== row.assigned_to_user_id) {
    if (patch.assigneeUserId !== null) {
      const eligible = await listAssignableStaff(tx);
      if (!eligible.some((person) => person.userId === patch.assigneeUserId)) {
        throw new AssigneeNotEligibleError();
      }
    }
    before.assignee = row.assigned_to_user_id;
    after.assignee = patch.assigneeUserId;
    assigneeAfter = patch.assigneeUserId;
    set('assigned_to_user_id', patch.assigneeUserId);
    sets.push(patch.assigneeUserId === null ? 'assigned_at = null' : 'assigned_at = now()');
    const name = patch.assigneeUserId ? await staffFirstName(tx, patch.assigneeUserId) : null;
    // Nobody handles a finished case. Without an assignee the case waits for a specialist only
    // while support owes the reply, and the change of handler below says so where there is one.
    const tellsCustomer = name
      ? !FINISHED_TICKET_STATUSES.includes(statusAfter)
      : waitingOnFor(statusAfter) === 'support' && row.handler === 'human_requested';
    if (tellsCustomer) {
      const event = await appendConversationEvent(tx, {
        conversationId: row.handoff_session_id,
        eventType: 'case_assigned',
        body: name
          ? `${name} from the support team has your case.`
          : 'Your case is waiting for a specialist.',
        payload: { assigneeDisplayName: name },
      });
      messages.push({ ...event, authorUserId: null });
    }
    await recordCaseEvent(tx, row.id, actor, 'case_assigned', {
      from: row.assigned_to_user_id,
      to: patch.assigneeUserId,
    });
  }

  if (patch.category && patch.category !== row.category) {
    before.category = row.category;
    after.category = patch.category;
    set('category', patch.category);
    await recordCaseEvent(tx, row.id, actor, 'category_changed', {
      from: row.category,
      to: patch.category,
    });
  }

  // A category with a floor (an accessibility barrier) raises the priority with it,
  // and a later priority change cannot queue the case below that floor.
  const priorityAfter = withCategoryFloor(
    patch.priority ?? row.priority,
    patch.category ?? row.category,
  );
  if (priorityAfter !== row.priority) {
    before.priority = row.priority;
    after.priority = priorityAfter;
    set('priority', priorityAfter);
    await recordCaseEvent(tx, row.id, actor, 'priority_changed', {
      from: row.priority,
      to: priorityAfter,
    });
  }

  if (patch.tags) {
    const next = [...new Set(patch.tags)].sort();
    const prior = [...(row.tags ?? [])].sort();
    if (next.join(',') !== prior.join(',')) {
      before.tags = prior;
      after.tags = next;
      set('tags', next);
      await recordCaseEvent(tx, row.id, actor, 'tags_changed', { from: prior, to: next });
    }
  }

  if (patch.status && patch.status !== row.status) {
    if (!canDeskTransition(row.status, patch.status)) {
      throw new InvalidCaseTransitionError(row.status, patch.status);
    }
    before.status = row.status;
    after.status = patch.status;
    set('status', patch.status);
    sets.push(statusColumns(patch.status));
    const waitingOn = waitingOnFor(patch.status);
    set('waiting_on', waitingOn);
    if (FINISHED_TICKET_STATUSES.includes(row.status)) {
      sets.push('reopened_count = reopened_count + 1', 'reopened_at = now()');
      await bumpConversationAccessEpoch(tx, row.handoff_session_id);
    }
    await postStatusChange(tx, row, patch.status, assigneeAfter !== null, actor, messages);
    if (FINISHED_TICKET_STATUSES.includes(patch.status))
      await endAccessLinks(tx, row.handoff_session_id);
    if (patch.status === 'resolved' || patch.status === 'awaiting_customer') {
      await queueSupportNotification(tx, {
        conversationId: row.handoff_session_id,
        ticketId: row.id,
        eventType: patch.status === 'resolved' ? 'case_resolved' : 'information_requested',
        dedupeKey: `status:${row.id}:${row.version + 1}`,
      });
    }
  }

  // Giving a case the assistant holds to a person, taking its person away, or setting it to a
  // status that says support has it, tells the customer so. Support then has the conversation
  // too: the assistant stops. A specialist who gives a case up no longer handles it either,
  // which the customer is not told while support owes them nothing.
  const givenToPerson = after.assignee !== undefined && assigneeAfter !== null;
  const givenUp =
    after.assignee === null && (row.handler === 'human' || waitingOnFor(statusAfter) === 'support');
  const supportTakes =
    givenUp ||
    (row.handler === 'ai' &&
      !FINISHED_TICKET_STATUSES.includes(statusAfter) &&
      (givenToPerson || statusAfter !== row.status));
  if (supportTakes) {
    const unassigned = after.assignee === null;
    const waitsForPerson = unassigned || (statusAfter === 'open' && !givenToPerson);
    const event = await moveHandler(
      tx,
      row,
      actor,
      waitsForPerson ? 'human_requested' : 'human',
      !unassigned || waitingOnFor(statusAfter) === 'support',
    );
    if (event) messages.push({ ...event, authorUserId: null });
  }

  // A status the case already had says nothing new about who owes the next message: one the
  // assistant holds owes the customer nothing until support takes it back.
  const waitingAfter =
    statusAfter === row.status && row.waiting_on === 'none' && !supportTakes
      ? 'none'
      : waitingOnFor(statusAfter);
  if (supportTakes && statusAfter === row.status) set('waiting_on', waitingAfter);
  if (waitingAfter !== 'support') {
    sets.push('response_due_at = null');
  } else if (row.waiting_on !== 'support') {
    const policy = await loadResponsePolicy();
    const dueAt = responseDueAt(input.now ?? new Date(), priorityAfter, policy);
    set('response_due_at', dueAt.toISOString());
  } else if (priorityAfter !== row.priority || row.response_due_at === null) {
    // The customer has waited since they last wrote, whatever else about the case changes.
    const policy = await loadResponsePolicy();
    const since = new Date(row.last_customer_message_at ?? row.created_at);
    set('response_due_at', responseDueAt(since, priorityAfter, policy).toISOString());
  }

  if (Object.keys(after).length === 0) {
    return { ticketId: row.id, messages, replayed: true, before, after };
  }

  await tx.query(
    `update public.support_tickets
        set ${sets.join(', ')}, updated_at = now(), version = version + 1
      where id = $1`,
    params,
  );
  messages.sort((a, b) => a.seq - b.seq);
  return { ticketId: row.id, messages, replayed: false, before, after };
}

/** A specialist takes the conversation from the assistant (or from the request queue). */
export async function takeOverCase(
  tx: Tx,
  input: { ticketId: string; staffUserId: string; expectedVersion: number },
): Promise<CaseMutationResult> {
  const row = await lockCaseById(tx, input.ticketId);
  assertVersion(row, input.expectedVersion);
  if (FINISHED_TICKET_STATUSES.includes(row.status)) throw new FinishedCaseError();
  const messages: SupportStaffMessageView[] = [];
  const hadHandler = row.handler === 'human';
  await takeHandler(tx, row, input.staffUserId, messages);
  const assigned = await assignToSelfIfUnassigned(tx, row, input.staffUserId, messages);
  if (hadHandler && !assigned) return { ticketId: row.id, messages, replayed: true };
  const toInProgress = row.status === 'open';
  // A case handed back to the assistant owed nothing; taking it again means support
  // owes the customer a reply, with a fresh deadline.
  const owesAgain = row.waiting_on === 'none';
  const dueAt = owesAgain
    ? responseDueAt(new Date(), row.priority, await loadResponsePolicy()).toISOString()
    : null;
  await tx.query(
    `update public.support_tickets
        set status = case when status = 'open' then 'in_progress' else status end,
            waiting_on = case when $2::boolean then 'support' else waiting_on end,
            response_due_at = case when $2::boolean then $3::timestamptz else response_due_at end,
            updated_at = now(), version = version + 1
      where id = $1`,
    [row.id, owesAgain, dueAt],
  );
  if (toInProgress) {
    await recordCaseEvent(
      tx,
      row.id,
      { kind: 'staff', userId: input.staffUserId },
      'case_status_changed',
      {
        from: 'open',
        to: 'in_progress',
      },
    );
  }
  messages.sort((a, b) => a.seq - b.seq);
  return { ticketId: row.id, messages, replayed: false };
}

/**
 * Gives the conversation back to the assistant. The case stays where it is but no
 * longer owes the customer a reply, so it leaves the waiting views until the case is
 * resolved or the customer asks for a person again.
 */
export async function returnCaseToAssistant(
  tx: Tx,
  input: { ticketId: string; staffUserId: string; expectedVersion: number },
): Promise<CaseMutationResult> {
  const row = await lockCaseById(tx, input.ticketId);
  assertVersion(row, input.expectedVersion);
  if (row.escalation_reason && UNPROVEN_REQUESTER_REASONS.has(row.escalation_reason)) {
    throw new PersonOnlyCaseError();
  }
  if (FINISHED_TICKET_STATUSES.includes(row.status)) throw new FinishedCaseError();
  if (row.handler === 'ai') return { ticketId: row.id, messages: [], replayed: true };
  const messages: SupportStaffMessageView[] = [];
  const changed = await setConversationHandler(tx, {
    conversationId: row.handoff_session_id,
    to: 'ai',
    changedBy: input.staffUserId,
  });
  if (changed.event) messages.push({ ...changed.event, authorUserId: null });
  // "Waiting for your reply" would be false once the assistant is answering, so a case
  // that was waiting on the customer shows as in progress instead.
  const leavesWaiting = row.status === 'awaiting_customer';
  await tx.query(
    `update public.support_tickets
        set status = case when status = 'awaiting_customer' then 'in_progress' else status end,
            waiting_on = 'none', response_due_at = null, updated_at = now(), version = version + 1
      where id = $1`,
    [row.id],
  );
  if (leavesWaiting) {
    await postStatusChange(
      tx,
      row,
      'in_progress',
      row.assigned_to_user_id !== null,
      { kind: 'staff', userId: input.staffUserId },
      messages,
    );
  }
  await recordCaseEvent(
    tx,
    row.id,
    { kind: 'staff', userId: input.staffUserId },
    'handler_changed',
    {
      from: row.handler,
      to: 'ai',
    },
  );
  return { ticketId: row.id, messages, replayed: false };
}

/**
 * The customer closes the conversation from the messenger. An active case finishes:
 * resolved when they say it is fixed, closed when they no longer need it. Either one
 * reopens if they write again. Called by the conversation service after it locked the
 * conversation; a case already finished is left as it is.
 */
export async function closeCaseForCustomer(
  tx: Tx,
  input: { conversationId: string; outcome: 'resolved' | 'no_longer_needed'; at?: Date },
): Promise<{ events: SupportEventMessageView[] }> {
  const row = await lockCaseByConversation(tx, input.conversationId);
  if (!row || FINISHED_TICKET_STATUSES.includes(row.status)) return { events: [] };
  const to: TicketStatus = input.outcome === 'resolved' ? 'resolved' : 'closed';
  const at = (input.at ?? new Date()).toISOString();
  await tx.query(
    `update public.support_tickets
        set status = $2, waiting_on = 'none', response_due_at = null,
            resolved_at = coalesce(resolved_at, $3),
            closed_at = case when $2 = 'closed' then $3::timestamptz else null end,
            updated_at = $3, version = version + 1
      where id = $1`,
    [row.id, to, at],
  );
  await endAccessLinks(tx, input.conversationId);
  const assigned = row.assigned_to_user_id !== null;
  const event = await appendConversationEvent(tx, {
    conversationId: input.conversationId,
    eventType: 'case_status_changed',
    body: `Case status: ${statusLine(to, assigned)}.`,
    payload: { from: row.status, to, customerStatus: supportCaseCustomerStatus(to, assigned) },
  });
  await recordCaseEvent(
    tx,
    row.id,
    { kind: 'customer', userId: row.owner_user_id },
    'case_status_changed',
    { from: row.status, to, outcome: input.outcome },
  );
  return { events: [event] };
}
