import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { pagesOnCall, type TicketEscalation } from '@agiworkforce/cloud-contracts/support';

import { logger } from '@/lib/logger';
import { getClientIp, logSecurityEvent } from '@/lib/security-audit';
import { lockConversation } from '@/lib/support/conversation';

import { recordCaseEvent, touchCase } from './case-service';

/** No such escalation on this case. */
export class EscalationNotFoundError extends Error {
  constructor() {
    super('No such engineering escalation');
    this.name = 'EscalationNotFoundError';
  }
}

/**
 * What follows an escalation once it is stored: the case history says so, and one that pages
 * nobody goes to the product improvement engine as a report, which is where p2 and p3 work is
 * sorted. The escalation stands whatever happens here.
 */
export async function announceEscalation(
  db: DatabaseAdapter,
  escalation: TicketEscalation,
): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      await recordCaseEvent(
        tx,
        escalation.ticketId,
        { kind: 'staff', userId: escalation.escalatedByUserId },
        'escalated_to_engineering',
        {
          escalationId: escalation.id,
          referenceId: escalation.referenceId,
          severity: escalation.severity,
          tracker: escalation.tracker,
        },
      );
      await touchCase(tx, escalation.ticketId);
    });
  } catch (error) {
    logger.error(
      { error, ticketId: escalation.ticketId },
      '[support-ticket] an escalation is missing from the case history',
    );
  }
  if (pagesOnCall(escalation.severity)) return;
  try {
    const { queueReportAnalysis } = await import('@/lib/improvement/intake');
    await queueReportAnalysis(db, { ticketId: escalation.ticketId });
  } catch (error) {
    logger.error(
      { error, ticketId: escalation.ticketId },
      '[support-ticket] an escalation did not reach the improvement engine',
    );
  }
}

/**
 * Marks an engineering escalation as dealt with, so the case leaves the escalated view. The
 * change, the case history and the audit record commit together. Resolving it twice changes
 * nothing the second time.
 */
export async function resolveEscalation(
  tx: DatabaseAdapter,
  input: { ticketId: string; escalationId: string; staffUserId: string; request: Request },
): Promise<{ resolvedAt: string; replayed: boolean }> {
  const [found] = await tx.query<{ handoff_session_id: string | null }>(
    `select t.handoff_session_id from public.support_ticket_escalations e
       join public.support_tickets t on t.id = e.ticket_id
      where e.id = $1::uuid and e.ticket_id = $2::uuid`,
    [input.escalationId, input.ticketId],
  );
  if (!found) throw new EscalationNotFoundError();
  // The conversation first, then the case: the order every other writer locks in.
  if (found.handoff_session_id) await lockConversation(tx, found.handoff_session_id);
  const [escalation] = await tx.query<{ resolved_at: Date | string | null; reference_id: string }>(
    `select resolved_at, reference_id from public.support_ticket_escalations
      where id = $1::uuid and ticket_id = $2::uuid for update`,
    [input.escalationId, input.ticketId],
  );
  if (!escalation) throw new EscalationNotFoundError();
  if (escalation.resolved_at) {
    return { resolvedAt: new Date(escalation.resolved_at).toISOString(), replayed: true };
  }
  const [resolved] = await tx.query<{ resolved_at: Date | string }>(
    `update public.support_ticket_escalations set resolved_at = now()
      where id = $1::uuid and ticket_id = $2::uuid returning resolved_at`,
    [input.escalationId, input.ticketId],
  );
  await recordCaseEvent(
    tx,
    input.ticketId,
    { kind: 'staff', userId: input.staffUserId },
    'escalation_resolved',
    { escalationId: input.escalationId, referenceId: escalation.reference_id },
  );
  await touchCase(tx, input.ticketId);
  await logSecurityEvent(
    {
      userId: input.staffUserId,
      eventType: 'admin_action',
      severity: 'medium',
      ipAddress: getClientIp(input.request),
      userAgent: input.request.headers.get('user-agent') ?? undefined,
      endpoint: new URL(input.request.url).pathname,
      details: {
        action: 'support_escalation_resolved',
        targetType: 'support_ticket_escalation',
        target: input.escalationId,
        ticketId: input.ticketId,
      },
    },
    { required: true, db: tx },
  );
  return { resolvedAt: new Date(resolved!.resolved_at).toISOString(), replayed: false };
}
