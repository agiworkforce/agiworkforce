import 'server-only';

import { createError } from '@/lib/errors';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  feedbackDiagnostics,
  feedbackProductSurface,
  type ReportMetadata,
} from '@/lib/support/feedback-report';
import { clampCaseText, openCaseFromIntakeIn } from '@/lib/support/tickets/intake';
import { MAX_TICKET_MESSAGE_CHARS } from '@agiworkforce/cloud-contracts/support';

import type { FeedbackTriageStatus } from '../lib/feedback-triage';

export interface FeedbackTriageChange {
  feedbackId: string;
  previous: FeedbackTriageStatus;
  status: FeedbackTriageStatus;
  triagedAt: string;
}

const FEEDBACK_TICKET_SUBJECT_MAX = 120;

/**
 * Sets an item's triage status and returns the value it replaced, for the audit record. A
 * report that became a case has the case's status, so it is not set here.
 */
export async function setFeedbackTriageStatus(
  feedbackId: string,
  status: FeedbackTriageStatus,
  actorId: string,
): Promise<FeedbackTriageChange> {
  return getNeonDb().transaction(async (tx) => {
    const [prior] = await tx.query<{
      triage_status: FeedbackTriageStatus;
      support_ticket_id: string | null;
    }>(
      `select triage_status, support_ticket_id
         from public.feedback where id = $1::uuid for update`,
      [feedbackId],
    );
    if (!prior) throw createError.notFound('No feedback by that id');
    if (prior.support_ticket_id) {
      throw createError.conflict(
        'This report has a case, so its status follows the case. Change the case instead.',
      );
    }
    const [row] = await tx.query<{ triaged_at: string | Date }>(
      `update public.feedback
          set triage_status = $2, triaged_at = now(), triaged_by = $3
        where id = $1::uuid
        returning triaged_at`,
      [feedbackId, status, actorId],
    );
    if (!row) throw createError.notFound('No feedback by that id');
    return {
      feedbackId,
      previous: prior.triage_status,
      status,
      triagedAt: new Date(row.triaged_at).toISOString(),
    };
  });
}

export interface FeedbackTicket {
  feedbackId: string;
  ticketId: string;
  created: boolean;
  targetUserId: string;
  previous: FeedbackTriageStatus;
}

/** The phone app stores the kind as the subject, which says nothing about the report. */
function caseTitle(subject: string | null, message: string, metadata: ReportMetadata): string {
  const own = subject?.trim();
  const named = own && own !== metadata?.['type'] ? own : null;
  const base = named || message.split('\n')[0]?.trim() || 'Your feedback';
  return clampCaseText(`Feedback: ${base}`, FEEDBACK_TICKET_SUBJECT_MAX);
}

/**
 * Turns a signed-in account's report into a support case in that account's name, so a
 * reply goes through the thread the user already reads in Help and Support. The report
 * row stays locked until the case and the link commit together, so a second press, or a
 * second specialist, gets the case already opened.
 */
export async function openTicketFromFeedback(
  feedbackId: string,
  actorId: string,
): Promise<FeedbackTicket> {
  return getNeonDb().transaction(async (tx) => {
    const [row] = await tx.query<{
      user_id: string | null;
      subject: string | null;
      message: string;
      metadata: ReportMetadata;
      support_ticket_id: string | null;
      triage_status: FeedbackTriageStatus;
      email: string | null;
    }>(
      `select f.user_id, f.subject, f.message, f.metadata, f.support_ticket_id,
              f.triage_status, p.email
         from public.feedback f
         left join public.profiles p on p.id = f.user_id
        where f.id = $1::uuid
        for update of f`,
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

    const opened = await openCaseFromIntakeIn(tx, {
      owner: { ownerSessionKey: row.user_id, ownerUserId: row.user_id },
      contactEmail: row.email,
      title: caseTitle(row.subject, row.message, row.metadata),
      message: clampCaseText(row.message, MAX_TICKET_MESSAGE_CHARS),
      escalationReason: 'form',
      category: 'feedback',
      productSurface: feedbackProductSurface(row.metadata),
      diagnostics: feedbackDiagnostics(row.metadata),
      idempotencyKey: `feedback:${feedbackId}`,
    });
    await tx.execute(
      `update public.feedback
          set support_ticket_id = $2::uuid,
              triage_status = 'read',
              triaged_at = now(),
              triaged_by = $3
        where id = $1::uuid`,
      [feedbackId, opened.ticketId, actorId],
    );
    return {
      feedbackId,
      ticketId: opened.ticketId,
      created: true,
      targetUserId: row.user_id,
      previous: row.triage_status,
    };
  });
}
