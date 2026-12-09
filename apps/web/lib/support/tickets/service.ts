import 'server-only';

import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import { redactTranscriptText } from '@/lib/support/handoff/transcript';
import { resolveSupportPriority } from '@/lib/support/handoff/priority';
import {
  type SupportDiagnostics,
  MAX_ESCALATION_SUMMARY_CHARS,
  MAX_TICKETS_LISTED,
  MAX_TICKET_MESSAGE_CHARS,
  MAX_TICKET_SUBJECT_CHARS,
  OPEN_TICKET_STATUSES,
  STAFF_QUEUE_PAGE_SIZE,
  STAFF_QUEUE_STATUSES,
  canTransition,
  pagesOnCall,
  severityForPriority,
  statusAfterStaffReply,
  ticketFollowPath,
  type EscalationTracker,
  type OpenedSupportTicket,
  type StaffSupportTicket,
  type StaffTicketPage,
  type StaffTicketReplyResult,
  type StaffTicketThread,
  type SupportTicket,
  type SupportTicketReply,
  type SupportTicketThread,
  type TicketEscalation,
  type TicketStatus,
} from '@agiworkforce/cloud-contracts/support';

import { notifyIncident } from '@/lib/server/incident/dispatch';
import {
  sendCustomerTicketEmail,
  sendTicketOpenedEmail,
} from '@/lib/support/handoff/escalation-email';
import { generateReferenceId } from '@/lib/support/handoff/reference-id';

import {
  findLatestTicketBySubject,
  getStaffTicket,
  getTicketForStaff,
  getTicketForUser,
  insertEscalation,
  insertReply,
  insertStaffReply,
  insertTicket,
  listEscalationsForTicket,
  listRepliesForTicket,
  listStaffQueue,
  listStaffTicketReplies,
  listTicketsForUser,
  moveTicketAsStaff,
  startTicketForStaff,
  updateTicketStatus,
} from './store';

export {
  MAX_ESCALATION_SUMMARY_CHARS,
  MAX_TICKETS_LISTED,
  MAX_TICKET_MESSAGE_CHARS,
  MAX_TICKET_SUBJECT_CHARS,
} from '@agiworkforce/cloud-contracts/support';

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

export class InvalidTicketTransitionError extends Error {
  constructor(from: TicketStatus, to: TicketStatus) {
    super(`A ticket cannot move from ${from} to ${to}`);
    this.name = 'InvalidTicketTransitionError';
  }
}

function clamp(value: string, limit: number): string {
  const redacted = redactTranscriptText(value.trim());
  return redacted.length <= limit ? redacted : `${redacted.slice(0, limit)}… [truncated]`;
}

export interface OpenTicketInput {
  userId: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  handoffSessionId?: string | null;
  diagnostics?: SupportDiagnostics | null;
}

async function notifySupportTeam(ticket: SupportTicket, userId: string): Promise<boolean> {
  try {
    const sent = await sendTicketOpenedEmail({ ticket, userId });
    if (sent.delivered) {
      logger.info({ ticketId: ticket.id }, '[support-ticket] support team emailed');
      return true;
    }
    logger.error(
      { ticketId: ticket.id, reason: sent.reason },
      '[support-ticket] support team was not emailed about a new ticket',
    );
  } catch (error) {
    logger.error(
      { ticketId: ticket.id, error },
      '[support-ticket] support team was not emailed about a new ticket',
    );
  }
  return false;
}

async function emailStaffReply(
  ticket: StaffSupportTicket,
  reply: SupportTicketReply,
): Promise<boolean> {
  try {
    const sent = await sendCustomerTicketEmail({
      to: ticket.email,
      ticketId: ticket.id,
      subject: `Re: ${ticket.subject}`,
      body: `Support replied to your ticket "${ticket.subject}":\n\n${reply.message}`,
      followPath: ticketFollowPath(ticket.subject),
      idempotencyKey: `support-ticket-reply-${reply.id}`,
    });
    if (!sent.delivered) {
      logger.error(
        { ticketId: ticket.id, reason: sent.reason },
        '[support-ticket] customer was not emailed a staff reply',
      );
    }
    return sent.delivered;
  } catch (error) {
    logger.error(
      { ticketId: ticket.id, error },
      '[support-ticket] customer was not emailed a staff reply',
    );
    return false;
  }
}

/**
 * Priority is resolved from the contracted support tier here, exactly as it is
 * for a live escalation, so the two queues agree on who is waiting for what. A
 * ticket raised by someone with no contract is `normal`.
 */
export async function openTicket(input: OpenTicketInput): Promise<OpenedSupportTicket> {
  const { priority, supportTier } = await resolveSupportPriority(getNeonDb(), input.userId);

  const ticket = await insertTicket({
    userId: input.userId,
    name: input.name,
    email: input.email,
    subject: clamp(input.subject, MAX_TICKET_SUBJECT_CHARS),
    message: clamp(input.message, MAX_TICKET_MESSAGE_CHARS),
    priority,
    supportTier,
    handoffSessionId: input.handoffSessionId ?? null,
    diagnostics: input.diagnostics ?? null,
  });

  if (!ticket) {
    throw new Error('Failed to persist support ticket');
  }

  logger.info(
    { ticketId: ticket.id, priority, fromHandoff: ticket.handoffSessionId !== null },
    '[support-ticket] opened',
  );
  return { ticket, staffNotified: await notifySupportTeam(ticket, input.userId) };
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

export async function readTicket(ticketId: string, userId: string): Promise<SupportTicketThread> {
  const ticket = await getTicketForUser(ticketId, userId);
  if (!ticket) throw new TicketNotFoundError();
  const replies = await listRepliesForTicket(ticketId, userId);
  return { ticket, replies };
}

/**
 * A reply on a resolved ticket reopens it. That is the behaviour a person
 * expects when they answer "did this fix it?" with "no", and leaving the ticket
 * resolved would hide them from the queue they need to be in.
 */
export async function replyToTicket(input: {
  ticketId: string;
  userId: string;
  message: string;
  isStaff?: boolean;
}): Promise<SupportTicketThread> {
  const ticket = await getTicketForUser(input.ticketId, input.userId);
  if (!ticket) throw new TicketNotFoundError();
  if (!OPEN_TICKET_STATUSES.includes(ticket.status)) throw new TicketClosedError();

  const reply = await insertReply({
    ticketId: input.ticketId,
    userId: input.userId,
    message: clamp(input.message, MAX_TICKET_MESSAGE_CHARS),
    isStaff: input.isStaff ?? false,
  });
  if (!reply) {
    const current = await getTicketForUser(input.ticketId, input.userId);
    if (current && !OPEN_TICKET_STATUSES.includes(current.status)) throw new TicketClosedError();
    throw new TicketNotFoundError();
  }

  if (ticket.status === 'resolved') {
    await updateTicketStatus({
      ticketId: input.ticketId,
      userId: input.userId,
      from: 'resolved',
      to: 'in_progress',
    });
  }

  return readTicket(input.ticketId, input.userId);
}

export interface EscalateTicketInput {
  ticketId: string;
  escalatedByUserId: string;
  summary: string;
  tracker?: EscalationTracker;
}

/**
 * Carries a ticket out of the support queue and into engineering. A p0 or p1
 * uses the on-call tracker while lower severities use support engineering.
 */
export async function escalateTicket(input: EscalateTicketInput): Promise<TicketEscalation> {
  const ticket = await getTicketForStaff(input.ticketId);
  if (!ticket) throw new TicketNotFoundError();
  if (ticket.status === 'closed') throw new TicketClosedError();

  const summary = clamp(input.summary, MAX_ESCALATION_SUMMARY_CHARS);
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
      subject: `[AGI Support] ${severity.toUpperCase()} ${referenceId} · ${ticket.subject}`,
      text: [
        `Reference: ${referenceId}`,
        `Ticket: ${ticket.id}`,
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

export async function moveTicket(input: {
  ticketId: string;
  userId: string;
  to: TicketStatus;
}): Promise<SupportTicket> {
  const ticket = await getTicketForUser(input.ticketId, input.userId);
  if (!ticket) throw new TicketNotFoundError();
  if (!canTransition(ticket.status, input.to)) {
    throw new InvalidTicketTransitionError(ticket.status, input.to);
  }

  const moved = await updateTicketStatus({
    ticketId: input.ticketId,
    userId: input.userId,
    from: ticket.status,
    to: input.to,
  });
  // The row changed under us between the read and the write, which means
  // somebody else already moved it. Report the current state rather than
  // retrying into a race.
  if (!moved) throw new InvalidTicketTransitionError(ticket.status, input.to);

  logger.info(
    { ticketId: moved.id, from: ticket.status, to: input.to },
    '[support-ticket] status changed',
  );
  return moved;
}

export async function listStaffTickets(input: {
  staffUserId: string;
  offset: number;
}): Promise<StaffTicketPage> {
  const offset = Math.max(0, Math.floor(input.offset));
  const rows = await listStaffQueue({
    staffUserId: input.staffUserId,
    statuses: STAFF_QUEUE_STATUSES,
    limit: STAFF_QUEUE_PAGE_SIZE + 1,
    offset,
  });
  const hasMore = rows.length > STAFF_QUEUE_PAGE_SIZE;
  return {
    tickets: rows.slice(0, STAFF_QUEUE_PAGE_SIZE),
    nextOffset: hasMore ? offset + STAFF_QUEUE_PAGE_SIZE : null,
  };
}

export async function readTicketForStaff(
  ticketId: string,
  staffUserId: string,
): Promise<StaffTicketThread> {
  const ticket = await getStaffTicket(ticketId, staffUserId);
  if (!ticket) throw new TicketNotFoundError();
  const replies = await listStaffTicketReplies(ticketId, staffUserId);
  return { ticket, replies };
}

/**
 * The reply is written first and the status moved after it, so a ticket is never
 * marked answered without the answer. A status that moved under us is left as is.
 */
export async function replyToTicketAsStaff(input: {
  ticketId: string;
  staffUserId: string;
  message: string;
  resolve: boolean;
}): Promise<StaffTicketReplyResult> {
  const ticket = await getStaffTicket(input.ticketId, input.staffUserId);
  if (!ticket) throw new TicketNotFoundError();
  if (!OPEN_TICKET_STATUSES.includes(ticket.status)) throw new TicketClosedError();

  const reply = await insertStaffReply({
    ticketId: input.ticketId,
    staffUserId: input.staffUserId,
    message: clamp(input.message, MAX_TICKET_MESSAGE_CHARS),
  });
  if (!reply) throw new TicketNotFoundError();
  const emailed = await emailStaffReply(ticket, reply);

  const to = statusAfterStaffReply(ticket.status, input.resolve);
  if (to !== ticket.status && canTransition(ticket.status, to)) {
    await moveTicketAsStaff({
      ticketId: input.ticketId,
      staffUserId: input.staffUserId,
      from: ticket.status,
      to,
    });
  }

  logger.info(
    { ticketId: input.ticketId, from: ticket.status, to, resolve: input.resolve },
    '[support-ticket] staff replied',
  );
  return { ...(await readTicketForStaff(input.ticketId, input.staffUserId)), emailed };
}

/**
 * Moves a ticket's status as support staff, along the same transitions a
 * customer's ticket may take. Returns the status it left, for the audit record.
 */
export async function moveTicketForStaff(input: {
  ticketId: string;
  staffUserId: string;
  to: TicketStatus;
}): Promise<{ previous: TicketStatus; thread: StaffTicketThread }> {
  const ticket = await getStaffTicket(input.ticketId, input.staffUserId);
  if (!ticket) throw new TicketNotFoundError();
  if (!canTransition(ticket.status, input.to)) {
    throw new InvalidTicketTransitionError(ticket.status, input.to);
  }
  const moved = await moveTicketAsStaff({
    ticketId: input.ticketId,
    staffUserId: input.staffUserId,
    from: ticket.status,
    to: input.to,
  });
  if (!moved) throw new InvalidTicketTransitionError(ticket.status, input.to);
  logger.info(
    { ticketId: input.ticketId, from: ticket.status, to: input.to },
    '[support-ticket] staff moved status',
  );
  return {
    previous: ticket.status,
    thread: await readTicketForStaff(input.ticketId, input.staffUserId),
  };
}
