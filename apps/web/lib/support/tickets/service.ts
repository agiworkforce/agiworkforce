import 'server-only';

import { createHash, randomUUID } from 'node:crypto';

import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  type SupportCaseCategory,
  type SupportDiagnostics,
  type SupportEscalationReason,
  type SupportProductSurface,
  type SupportUnprovenVia,
  MAX_ESCALATION_SUMMARY_CHARS,
  MAX_TICKETS_LISTED,
  MAX_TICKET_MESSAGE_CHARS,
  MAX_TICKET_SUBJECT_CHARS,
  pagesOnCall,
  severityForPriority,
  type EscalationTracker,
  type OpenedSupportTicket,
  type SupportTicket,
  type SupportTicketReply,
  type SupportTicketThread,
  type TicketEscalation,
} from '@agiworkforce/cloud-contracts/support';

import { notifyIncident } from '@/lib/server/incident/dispatch';
import {
  appendCustomerMessage,
  findRepeatedCustomerSend,
  listConversationMessages,
  lockConversation,
} from '@/lib/support/conversation';
import { generateReferenceId } from '@/lib/support/handoff/reference-id';

import { closeCaseForCustomer, onCustomerMessage } from './case-service';
import { EMAIL_LINK_NOTICE } from './case-words';
import { announceEscalation } from './escalations';
import { clampCaseText, openCaseFromIntake } from './intake';
import { alertStaffOfCase } from './staff-alert';
import {
  findLatestTicketBySubject,
  getTicketForStaff,
  getTicketForUser,
  insertEscalation,
  listEscalationsForTicket,
  listTicketsForUser,
  startTicketForStaff,
} from './store';

export {
  MAX_ESCALATION_SUMMARY_CHARS,
  MAX_TICKETS_LISTED,
  MAX_TICKET_MESSAGE_CHARS,
  MAX_TICKET_SUBJECT_CHARS,
} from '@agiworkforce/cloud-contracts/support';

/**
 * The form-shaped entry points to support (usage discrepancies, feedback turned into a
 * case, account appeals) on the conversation spine: each opens a conversation and its
 * case through `intake.ts`, and reads or replies through the conversation, so a reply
 * a specialist writes in the desk is the reply the customer reads here.
 */

export class TicketNotFoundError extends Error {
  constructor() {
    super('No such ticket');
    this.name = 'TicketNotFoundError';
  }
}

export class TicketClosedError extends Error {
  constructor() {
    super('This ticket is closed');
    this.name = 'TicketClosedError';
  }
}

export class EmptyEscalationSummaryError extends Error {
  constructor() {
    super('An escalation needs a summary engineering can act on');
    this.name = 'EmptyEscalationSummaryError';
  }
}

function contentKey(...parts: string[]): string {
  return createHash('sha256').update(parts.join('\u0000')).digest('hex');
}

export interface OpenTicketInput {
  userId: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  category?: SupportCaseCategory;
  escalationReason?: SupportEscalationReason;
  diagnostics?: SupportDiagnostics | null;
  /** The app it was written in, as the request states it; read from the diagnostics when absent. */
  productSurface?: SupportProductSurface | null;
  /** Set when it was sent for this account by somebody not signed in to it. */
  via?: SupportUnprovenVia | null;
}

/**
 * Stores a form as a case on the account and queues the staff alert, which the caller sends
 * (`dispatchSupportNotificationsAfterResponse`). The same subject and text from the same
 * account is one case, so a double submit does not file twice. Priority comes from the
 * contracted support tier, as for every case.
 */
export async function fileTicket(input: OpenTicketInput): Promise<SupportTicket> {
  const subject = clampCaseText(input.subject, MAX_TICKET_SUBJECT_CHARS);
  const message = clampCaseText(input.message, MAX_TICKET_MESSAGE_CHARS);
  const opened = await openCaseFromIntake(getNeonDb(), {
    owner: { ownerSessionKey: input.userId, ownerUserId: input.userId },
    contactEmail: input.email,
    via: input.via ?? null,
    title: subject,
    message,
    escalationReason: input.escalationReason ?? 'form',
    category: input.category ?? 'other',
    diagnostics: input.diagnostics ?? null,
    productSurface: input.productSurface ?? null,
    idempotencyKey: contentKey(subject, message),
  });
  const ticket = await getTicketForUser(opened.ticketId, input.userId);
  if (!ticket) throw new Error('The support case was opened but could not be read back');
  logger.info(
    { ticketId: ticket.id, created: opened.created },
    '[support-ticket] opened from a form',
  );
  return ticket;
}

/** Files the case and alerts the support team; `staffNotified` only when that alert went out. */
export async function openTicket(input: OpenTicketInput): Promise<OpenedSupportTicket> {
  const ticket = await fileTicket(input);
  return { ticket, staffNotified: await alertStaffOfCase(getNeonDb(), ticket.id) };
}

export function findLatestTicket(userId: string, subject: string): Promise<SupportTicket | null> {
  return findLatestTicketBySubject(userId, subject);
}

export async function listTicketsPage(
  userId: string,
  offset = 0,
): Promise<{ tickets: SupportTicket[]; nextOffset: number | null }> {
  const rows = await listTicketsForUser(userId, MAX_TICKETS_LISTED + 1, offset);
  const hasMore = rows.length > MAX_TICKETS_LISTED;
  return {
    tickets: hasMore ? rows.slice(0, MAX_TICKETS_LISTED) : rows,
    nextOffset: hasMore ? offset + MAX_TICKETS_LISTED : null,
  };
}

/**
 * The case and what followed its opening message: the customer's later messages and
 * the specialists' replies, from the conversation. The assistant's turns and status
 * lines stay in the messenger, which shows the whole conversation. The apps that read this
 * show every other reply as the account holder's, so one sent through an emailed link opens
 * with a line that says so, as a signed-out appeal does.
 */
export async function readTicket(
  ticketId: string,
  userId: string,
): Promise<SupportTicket & never extends never ? SupportTicketThread : never> {
  const ticket = await getTicketForUser(ticketId, userId);
  if (!ticket || !ticket.handoffSessionId) throw new TicketNotFoundError();
  const messages = await listConversationMessages(getNeonDb(), ticket.handoffSessionId, {
    after: 0,
    limit: 500,
  });
  const firstCustomerSeq = messages.find((message) => message.author === 'user')?.seq ?? null;
  const replies: SupportTicketReply[] = messages
    .filter(
      (message) =>
        message.kind === 'message' &&
        (message.author === 'agent' ||
          (message.author === 'user' && message.seq !== firstCustomerSeq)),
    )
    .map((message) => ({
      id: `${ticket.handoffSessionId}:${message.seq}`,
      ticketId: ticket.id,
      message:
        message.author === 'user' && message.payload.via === 'access_link'
          ? `${EMAIL_LINK_NOTICE}\n\n${message.body}`
          : message.body,
      isStaff: message.author === 'agent',
      createdAt: message.createdAt,
    }));
  return { ticket, replies };
}

/**
 * The customer answers on their case: a message in its conversation. A finished case
 * reopens, and support owes the answer even when the assistant held the conversation:
 * nothing here starts an assistant turn, and the ticket view does not show one. An app that
 * names its message with an id sends it once however often it retries.
 */
export async function replyToTicket(input: {
  ticketId: string;
  userId: string;
  message: string;
  clientMessageId?: string;
  /** Set when it was sent for this account by somebody not signed in to it. */
  via?: SupportUnprovenVia | null;
}): Promise<SupportTicketThread> {
  const ticket = await getTicketForUser(input.ticketId, input.userId);
  if (!ticket || !ticket.handoffSessionId) throw new TicketNotFoundError();
  const conversationId = ticket.handoffSessionId;
  const body = clampCaseText(input.message, MAX_TICKET_MESSAGE_CHARS);
  await getNeonDb().transaction(async (tx) => {
    await lockConversation(tx, conversationId);
    const clientMessageId =
      input.clientMessageId ??
      (await findRepeatedCustomerSend(tx, { conversationId, body })) ??
      randomUUID();
    const sent = await appendCustomerMessage(tx, {
      conversationId,
      ownerSessionKey: input.userId,
      clientMessageId,
      body,
      via: input.via ?? null,
    });
    if (!sent.replayed) {
      await onCustomerMessage(tx, {
        conversationId,
        messageSeq: sent.message.seq,
        at: new Date(),
        needsPerson: true,
        via: input.via ?? null,
      });
    }
  });
  return readTicket(input.ticketId, input.userId);
}

export interface EscalateTicketInput {
  ticketId: string;
  escalatedByUserId: string;
  summary: string;
  tracker?: EscalationTracker;
}

/**
 * Carries a case out of support and into engineering. A p0 or p1 uses the on-call
 * tracker; a lower severity becomes a report the product improvement engine sorts.
 */
export async function escalateTicket(input: EscalateTicketInput): Promise<TicketEscalation> {
  const ticket = await getTicketForStaff(input.ticketId);
  if (!ticket) throw new TicketNotFoundError();
  if (ticket.status === 'closed') throw new TicketClosedError();

  const summary = clampCaseText(input.summary, MAX_ESCALATION_SUMMARY_CHARS);
  if (summary.length === 0) throw new EmptyEscalationSummaryError();

  const severity = severityForPriority(ticket.priority);
  const tracker: EscalationTracker =
    input.tracker ?? (pagesOnCall(severity) ? 'on-call' : 'support-engineering');
  const referenceId = generateReferenceId();

  let pagedAt: string | null = null;
  let pageOutcome: TicketEscalation['pageOutcome'] = null;
  let responders: readonly string[] = [];

  if (pagesOnCall(severity)) {
    const dispatch = await notifyIncident({
      key: `support-ticket:${ticket.id}`,
      severity: severity === 'p0' ? 'critical' : 'warning',
      subject: `[AGI Support] ${severity.toUpperCase()} ${referenceId}`,
      text: [
        `Reference: ${referenceId}`,
        `Case: ${ticket.id}`,
        `Priority: ${ticket.priority}${ticket.supportTier ? ` (${ticket.supportTier})` : ''}`,
        `Raised: ${ticket.createdAt}`,
        '',
        summary,
      ].join('\n'),
      source: 'support-ticket-escalation',
    });
    pagedAt = new Date().toISOString();
    pageOutcome = dispatch.paged;
    responders = dispatch.notified;
  }

  const escalation = await insertEscalation({
    ticketId: ticket.id,
    referenceId,
    severity,
    summary,
    escalatedByUserId: input.escalatedByUserId,
    tracker,
    pagedAt,
    pageOutcome,
    responders,
  });
  if (!escalation) throw new Error('Failed to persist support escalation');

  if (ticket.status === 'open') await startTicketForStaff(ticket.id);
  await announceEscalation(getNeonDb(), escalation);

  logger.info(
    {
      ticketId: ticket.id,
      referenceId,
      severity,
      tracker,
      paged: pageOutcome,
      responderCount: responders.length,
    },
    '[support-ticket] escalated to engineering',
  );
  return escalation;
}

export function readEscalations(ticketId: string): Promise<TicketEscalation[]> {
  return listEscalationsForTicket(ticketId);
}

/** The customer closes their case from the ticket view; their next message reopens it. */
export async function closeTicket(ticketId: string, userId: string): Promise<SupportTicket> {
  const ticket = await getTicketForUser(ticketId, userId);
  if (!ticket || !ticket.handoffSessionId) throw new TicketNotFoundError();
  const conversationId = ticket.handoffSessionId;
  await getNeonDb().transaction(async (tx) => {
    await lockConversation(tx, conversationId);
    await closeCaseForCustomer(tx, { conversationId, outcome: 'no_longer_needed' });
  });
  const closed = await getTicketForUser(ticketId, userId);
  if (!closed) throw new TicketNotFoundError();
  return closed;
}
