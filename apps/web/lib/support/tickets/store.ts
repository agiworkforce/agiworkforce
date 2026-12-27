import 'server-only';

import { getNeonDb } from '@/lib/server/neon-db';
import {
  type SupportDiagnostics,
  type EscalationPageOutcome,
  type EscalationSeverity,
  type EscalationTracker,
  type SupportTicket,
  type TicketEscalation,
  type TicketPriority,
  type TicketStatus,
} from '@agiworkforce/cloud-contracts/support';

import { openingMessageSql } from './case-words';
import { type CreateEscalationInput } from './types';

/**
 * Service-context reads over the ticket table for the customer's own tickets, each
 * behind `ownedBy`, and the engineering escalation record, whose callers
 * are CEO-only routes. The desk's staff reads are in `desk-store.ts`; messages are the
 * conversation's.
 */

interface TicketRow {
  id: string;
  subject: string;
  message: string;
  status: TicketStatus;
  priority: TicketPriority;
  support_tier: string | null;
  handoff_session_id: string | null;
  diagnostics: SupportDiagnostics | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

/**
 * A customer's case is one in a conversation their account owns. `user_id` alone only says
 * which account a case is about: a recovery request names the account, and whoever is signed
 * in to it may be the one who took it over.
 */
function ownedBy(userParam: string): string {
  return `user_id = ${userParam} and exists (
          select 1 from public.support_handoff_sessions s
           where s.id = support_tickets.handoff_session_id and s.owner_user_id = ${userParam})`;
}

const TICKET_COLUMNS = `id, subject, ${openingMessageSql('support_tickets')} as message,
  status, priority, support_tier,
  handoff_session_id, diagnostics, created_at, updated_at, resolved_at`;

function toTicket(row: TicketRow): SupportTicket {
  return {
    id: row.id,
    subject: row.subject,
    message: row.message,
    status: row.status,
    priority: row.priority,
    supportTier: row.support_tier,
    handoffSessionId: row.handoff_session_id,
    diagnostics: row.diagnostics,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    resolvedAt: row.resolved_at,
  };
}

export async function listTicketsForUser(
  userId: string,
  limit: number,
  offset = 0,
): Promise<SupportTicket[]> {
  const db = getNeonDb();
  const rows = await db.query<TicketRow>(
    `select ${TICKET_COLUMNS}
       from public.support_tickets
      where ${ownedBy('$1')}
      order by case status when 'open' then 0 when 'in_progress' then 1 else 2 end asc,
               created_at desc, id desc
      limit $2 offset $3`,
    [userId, limit, offset],
  );
  return rows.map(toTicket);
}

export async function findLatestTicketBySubject(
  userId: string,
  subject: string,
): Promise<SupportTicket | null> {
  const db = getNeonDb();
  const rows = await db.query<TicketRow>(
    `select ${TICKET_COLUMNS}
       from public.support_tickets
      where subject = $2 and ${ownedBy('$1')}
      order by case status when 'open' then 0 when 'in_progress' then 1 else 2 end asc,
               created_at desc, id desc
      limit 1`,
    [userId, subject],
  );
  const row = rows[0];
  return row ? toTicket(row) : null;
}

export async function getTicketForUser(
  ticketId: string,
  userId: string,
): Promise<SupportTicket | null> {
  const db = getNeonDb();
  const rows = await db.query<TicketRow>(
    `select ${TICKET_COLUMNS} from public.support_tickets where id = $1 and ${ownedBy('$2')}`,
    [ticketId, userId],
  );
  const row = rows[0];
  return row ? toTicket(row) : null;
}

/**
 * Escalation's read, with no `user_id` predicate. Escalation is a staff action behind
 * requirePlatformAdmin, and the escalating engineer is not the ticket's owner.
 */
export async function getTicketForStaff(ticketId: string): Promise<SupportTicket | null> {
  const db = getNeonDb();
  const rows = await db.query<TicketRow>(
    `select ${TICKET_COLUMNS} from public.support_tickets where id = $1`,
    [ticketId],
  );
  const row = rows[0];
  return row ? toTicket(row) : null;
}

interface EscalationRow {
  id: string;
  ticket_id: string;
  reference_id: string;
  severity: EscalationSeverity;
  summary: string;
  escalated_by_user_id: string;
  tracker: EscalationTracker;
  paged_at: string | null;
  page_outcome: EscalationPageOutcome | null;
  responders: string[] | null;
  resolved_at: string | null;
  created_at: string;
}

const ESCALATION_COLUMNS = `id, ticket_id, reference_id, severity, summary,
  escalated_by_user_id, tracker, paged_at, page_outcome, responders, resolved_at, created_at`;

function toEscalation(row: EscalationRow): TicketEscalation {
  return {
    id: row.id,
    ticketId: row.ticket_id,
    referenceId: row.reference_id,
    severity: row.severity,
    summary: row.summary,
    escalatedByUserId: row.escalated_by_user_id,
    tracker: row.tracker,
    pagedAt: row.paged_at,
    pageOutcome: row.page_outcome,
    responders: row.responders ?? [],
    resolvedAt: row.resolved_at,
    createdAt: row.created_at,
  };
}

export async function insertEscalation(
  input: CreateEscalationInput,
): Promise<TicketEscalation | null> {
  const db = getNeonDb();
  const rows = await db.query<EscalationRow>(
    `insert into public.support_ticket_escalations
       (ticket_id, reference_id, severity, summary, escalated_by_user_id, tracker, paged_at,
        page_outcome, responders)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
     returning ${ESCALATION_COLUMNS}`,
    [
      input.ticketId,
      input.referenceId,
      input.severity,
      input.summary,
      input.escalatedByUserId,
      input.tracker,
      input.pagedAt,
      input.pageOutcome,
      JSON.stringify([...input.responders]),
    ],
  );
  const row = rows[0];
  return row ? toEscalation(row) : null;
}

/** Moves a case to in progress when it is escalated to engineering. */
export async function startTicketForStaff(ticketId: string): Promise<SupportTicket | null> {
  const db = getNeonDb();
  const rows = await db.query<TicketRow>(
    `update public.support_tickets
        set status = 'in_progress', updated_at = now(), resolved_at = null, version = version + 1
      where id = $1 and status = 'open'
      returning ${TICKET_COLUMNS}`,
    [ticketId],
  );
  const row = rows[0];
  return row ? toTicket(row) : null;
}

export async function listEscalationsForTicket(ticketId: string): Promise<TicketEscalation[]> {
  const db = getNeonDb();
  const rows = await db.query<EscalationRow>(
    `select ${ESCALATION_COLUMNS}
       from public.support_ticket_escalations
      where ticket_id = $1
      order by created_at desc`,
    [ticketId],
  );
  return rows.map(toEscalation);
}

export interface RecoveryCase {
  id: string;
  userId: string | null;
  status: TicketStatus;
  escalationReason: string | null;
  subject: string;
  conversationId: string | null;
}

/** What access recovery needs from a case: whose account, and whether it is a recovery case. */
export async function getRecoveryCase(ticketId: string): Promise<RecoveryCase | null> {
  const rows = await getNeonDb().query<{
    id: string;
    user_id: string | null;
    status: TicketStatus;
    escalation_reason: string | null;
    subject: string;
    handoff_session_id: string | null;
  }>(
    `select id, user_id, status, escalation_reason, subject, handoff_session_id
       from public.support_tickets where id = $1`,
    [ticketId],
  );
  const row = rows[0];
  return row
    ? {
        id: row.id,
        userId: row.user_id,
        status: row.status,
        escalationReason: row.escalation_reason,
        subject: row.subject,
        conversationId: row.handoff_session_id,
      }
    : null;
}
