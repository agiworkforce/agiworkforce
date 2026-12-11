import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';

import { actorRoleOf, guardFirst } from '@/app/api/admin/staff-actor';
import { requireStaffCapability } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { withRateLimit } from '@/lib/rate-limit';
import { readJsonBody } from '@/lib/read-json-body';
import { recordAuditEvent } from '@/lib/security-audit';
import {
  InvalidTicketTransitionError,
  TicketClosedError,
  TicketNotFoundError,
  moveTicketForStaff,
  readTicketForStaff,
  replyToTicketAsStaff,
} from '@/lib/support/tickets/service';
import {
  type StaffTicketThread,
  SupportStaffTicketReplyRequestSchema,
  SupportTicketIdSchema,
  TICKET_STATUSES,
} from '@agiworkforce/cloud-contracts/support';
import { z } from 'zod';

const MoveRequestSchema = z.object({ to: z.enum(TICKET_STATUSES) }).strict();

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ ticketId: string }> };

function translate(error: unknown): never {
  if (error instanceof TicketNotFoundError) throw createError.notFound('No such ticket');
  if (error instanceof InvalidTicketTransitionError) {
    throw createError.validation('The ticket cannot move to that status from where it is.');
  }
  if (error instanceof TicketClosedError) {
    throw createError.validation('This ticket is closed, so it takes no more replies.');
  }
  throw error;
}

async function ticketIdFrom(context: RouteContext): Promise<string> {
  const { ticketId } = await context.params;
  const parsed = SupportTicketIdSchema.safeParse(ticketId);
  if (!parsed.success) throw createError.notFound('No such ticket');
  return parsed.data;
}

async function audit(
  request: NextRequest,
  actor: { userId: string; actorRole: string },
  thread: StaffTicketThread,
  status: 'read' | 'replied',
): Promise<void> {
  await recordAuditEvent({
    userId: actor.userId,
    eventType: 'data_accessed',
    request,
    detail: {
      resourceType: 'support_ticket',
      resourceId: thread.ticket.id,
      targetUserId: thread.ticket.userId,
      count: thread.replies.length,
      status,
      actorRole: actor.actorRole,
    },
  });
}

async function handleRead(request: NextRequest, context: RouteContext) {
  const auth = await guardFirst(request, () => requireStaffCapability(request, 'tickets.manage'));
  const { userId } = auth;

  const limited = await withRateLimit(request, 'admin-operator', `user:${userId}`);
  if (limited) return limited;

  const ticketId = await ticketIdFrom(context);
  try {
    const thread = await readTicketForStaff(ticketId, userId);
    await audit(request, { userId, actorRole: actorRoleOf(auth) }, thread, 'read');
    return NextResponse.json(thread, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    translate(error);
  }
}

async function handleReply(request: NextRequest, context: RouteContext) {
  const auth = await guardFirst(request, () => requireStaffCapability(request, 'tickets.manage'));
  const { userId } = auth;

  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse;

  const limited = await withRateLimit(request, 'admin-operator', `user:${userId}`);
  if (limited) return limited;

  const ticketId = await ticketIdFrom(context);
  const parsed = SupportStaffTicketReplyRequestSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) {
    throw createError.validation('A reply needs a message', parsed.error);
  }

  try {
    const thread = await replyToTicketAsStaff({
      ticketId,
      staffUserId: userId,
      message: parsed.data.reply,
      resolve: parsed.data.resolve,
    });
    await audit(request, { userId, actorRole: actorRoleOf(auth) }, thread, 'replied');
    return NextResponse.json(thread, { status: 201, headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    translate(error);
  }
}

async function handleMove(request: NextRequest, context: RouteContext) {
  const auth = await guardFirst(request, () => requireStaffCapability(request, 'tickets.manage'));
  const { userId } = auth;

  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse;

  const limited = await withRateLimit(request, 'admin-operator', `user:${userId}`);
  if (limited) return limited;

  const ticketId = await ticketIdFrom(context);
  const parsed = MoveRequestSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) {
    throw createError.validation('Say which status the ticket moves to', parsed.error);
  }

  try {
    const { previous, thread } = await moveTicketForStaff({
      ticketId,
      staffUserId: userId,
      to: parsed.data.to,
    });
    await recordAuditEvent({
      userId,
      eventType: 'admin_policy_changed',
      request,
      surface: 'operator',
      detail: {
        resourceType: 'support_ticket',
        resourceId: thread.ticket.id,
        targetUserId: thread.ticket.userId,
        status: 'moved',
        actorRole: actorRoleOf(auth),
        changesBefore: [previous],
        changesAfter: [thread.ticket.status],
      },
    });
    return NextResponse.json(thread, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    translate(error);
  }
}

export const GET = withErrorHandler(handleRead);
export const PATCH = withErrorHandler(handleMove);
export const POST = withErrorHandler(handleReply);
