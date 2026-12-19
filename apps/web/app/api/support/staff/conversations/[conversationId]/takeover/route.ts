import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';

import { auditStaffChange, field } from '@/app/api/admin/staff-actor';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { getNeonDb } from '@/lib/server/neon-db';
import { openOrReopenCase, takeOverCase } from '@/lib/support/tickets/case-service';
import { z } from 'zod';
import type { SupportDeskMutationResponse } from '@agiworkforce/cloud-contracts/support';

import { NO_STORE, requireDeskActor, translateDeskError } from '../../../desk-http';
import { mutationResponse } from '../../../desk-response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ conversationId: string }> };

const ConversationIdSchema = z.string().uuid();

/**
 * A specialist steps into a conversation the assistant is handling: the conversation
 * gets its case (opened as staff-initiated, or the existing one) and the specialist
 * takes it, so the assistant stops answering at once.
 */
async function handleTakeover(request: NextRequest, context: RouteContext) {
  const auth = await requireDeskActor(request, { write: true });
  if (auth instanceof Response) return auth;
  const parsed = ConversationIdSchema.safeParse((await context.params).conversationId);
  if (!parsed.success) throw createError.notFound('No such conversation');
  const conversationId = parsed.data;

  try {
    const result = await getNeonDb().transaction(async (tx) => {
      const opened = await openOrReopenCase(tx, {
        conversationId,
        escalationReason: 'staff_initiated',
        actor: { kind: 'staff', userId: auth.userId },
      });
      const versions = await tx.query<{ version: number }>(
        'select version from public.support_tickets where id = $1',
        [opened.ticketId],
      );
      const taken = await takeOverCase(tx, {
        ticketId: opened.ticketId,
        staffUserId: auth.userId,
        expectedVersion: (versions[0] as { version: number }).version,
      });
      await auditStaffChange(
        auth,
        request,
        {
          action: 'support_conversation_taken_over',
          resourceType: 'support_ticket',
          resourceId: opened.ticketId,
          before: [],
          after: [field('handler', 'human'), field('caseCreated', opened.created)],
          severity: 'medium',
        },
        { db: tx },
      );
      return {
        ticketId: opened.ticketId,
        messages: [
          ...opened.events.map((event) => ({ ...event, authorUserId: null })),
          ...taken.messages,
        ].sort((a, b) => a.seq - b.seq),
        replayed: !opened.created && !opened.reopened && taken.replayed,
      };
    });
    const body: SupportDeskMutationResponse = await mutationResponse(result.ticketId, auth, result);
    return NextResponse.json(body, {
      status: 201,
      headers: NO_STORE,
    });
  } catch (error) {
    translateDeskError(error);
  }
}

export const POST = withErrorHandler(handleTakeover);
