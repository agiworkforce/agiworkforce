import 'server-only';

import { createError } from '@/lib/errors';
import { getNeonDb } from '@/lib/server/neon-db';
import { openTicket } from '@/lib/support/tickets/service';

import type { FeedbackTriageStatus } from '../lib/feedback-triage';

export interface FeedbackTriageChange {
  feedbackId: string;
  previous: FeedbackTriageStatus;
  status: FeedbackTriageStatus;
  triagedAt: string;
}

const FEEDBACK_TICKET_SUBJECT_MAX = 120;

/** Sets an item's triage status and returns the value it replaced, for the audit record. */
export async function setFeedbackTriageStatus(
  feedbackId: string,
  status: FeedbackTriageStatus,
  actorId: string,
): Promise<FeedbackTriageChange> {
  const [row] = await getNeonDb().query<{
    previous: FeedbackTriageStatus;
    triaged_at: string | Date;
  }>(
    `with prior as (
       select id, triage_status from public.feedback where id = $1::uuid for update
     )
     update public.feedback f
        set triage_status = $2, triaged_at = now(), triaged_by = $3
       from prior
      where f.id = prior.id
      returning prior.triage_status as previous, f.triaged_at`,
    [feedbackId, status, actorId],
  );
  if (!row) throw createError.notFound('No feedback by that id');
  return {
    feedbackId,
    previous: row.previous,
    status,
    triagedAt: new Date(row.triaged_at).toISOString(),
  };
}

export interface FeedbackTicket {
  feedbackId: string;
  ticketId: string;
  created: boolean;
  targetUserId: string;
  previous: FeedbackTriageStatus;
}

function ticketSubject(subject: string | null, message: string): string {
  const base = subject?.trim() || message.split('\n')[0]?.trim() || 'Your feedback';
  return `Feedback: ${base}`.slice(0, FEEDBACK_TICKET_SUBJECT_MAX);
}

/**
 * Turns a signed-in account's feedback into a support ticket in that account's
 * name, so a reply goes through the ticket thread the user already reads in
 * Help and Support and the email that announces a staff reply. Opening a second
 * time returns the ticket already linked.
 */
export async function openTicketFromFeedback(
  feedbackId: string,
  actorId: string,
): Promise<FeedbackTicket> {
  const db = getNeonDb();
  const [row] = await db.query<{
    user_id: string | null;
    subject: string | null;
    message: string;
    support_ticket_id: string | null;
    triage_status: FeedbackTriageStatus;
    email: string | null;
    display_name: string | null;
  }>(
    `select f.user_id, f.subject, f.message, f.support_ticket_id, f.triage_status,
            p.email, p.display_name
       from public.feedback f
       left join public.profiles p on p.id = f.user_id
      where f.id = $1::uuid`,
    [feedbackId],
  );
  if (!row) throw createError.notFound('No feedback by that id');
  if (!row.user_id || !row.email) {
    throw createError.validation(
      'This feedback was sent signed out, so there is no account to open a ticket for.',
    );
  }
  if (row.support_ticket_id) {
    return {
      feedbackId,
      ticketId: row.support_ticket_id,
      created: false,
      targetUserId: row.user_id,
      previous: row.triage_status,
    };
  }

  const opened = await openTicket({
    userId: row.user_id,
    name: row.display_name?.trim() || row.email,
    email: row.email,
    subject: ticketSubject(row.subject, row.message),
    message: row.message,
  });
  await db.execute(
    `update public.feedback
        set support_ticket_id = $2::uuid,
            triage_status = case when triage_status = 'new' then 'read' else triage_status end,
            triaged_at = now(),
            triaged_by = $3
      where id = $1::uuid`,
    [feedbackId, opened.ticket.id, actorId],
  );
  return {
    feedbackId,
    ticketId: opened.ticket.id,
    created: true,
    targetUserId: row.user_id,
    previous: row.triage_status,
  };
}
