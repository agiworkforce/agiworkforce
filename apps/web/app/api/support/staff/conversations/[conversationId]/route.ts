import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import type { SupportStaffConversationDetail } from '@agiworkforce/cloud-contracts/support';

import { actorRoleOf } from '@/app/api/admin/staff-actor';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { recordAuditEvent } from '@/lib/security-audit';
import { getNeonDb } from '@/lib/server/neon-db';
import { readStaffConversationDetail } from '@/lib/support/tickets/desk-service';

import { NO_STORE, requireDeskActor } from '../../desk-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ conversationId: string }> };

const ConversationIdSchema = z.string().uuid();
const QuerySchema = z.object({ after: z.coerce.number().int().min(0).default(0) }).strict();

/**
 * A conversation read on its own (read-only), for review items on conversations that
 * never became a case. The thread only: no notes and no account details.
 */
async function handleGet(request: NextRequest, context: RouteContext) {
  const auth = await requireDeskActor(request, { write: false });
  if (auth instanceof Response) return auth;
  const id = ConversationIdSchema.safeParse((await context.params).conversationId);
  if (!id.success) throw createError.notFound('No such conversation');
  const query = QuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams.entries()));
  if (!query.success) throw createError.validation('The thread cursor is not valid');

  const read = await readStaffConversationDetail(getNeonDb(), id.data, query.data.after);
  if (!read) throw createError.notFound('No such conversation');
  if (query.data.after === 0 || read.detail.messages.length > 0) {
    await recordAuditEvent({
      userId: auth.userId,
      eventType: 'data_accessed',
      required: true,
      request,
      detail: {
        resourceType: 'support_conversation',
        resourceId: id.data,
        targetUserId: read.ownerUserId ?? undefined,
        count: read.detail.messages.length,
        status: query.data.after === 0 ? 'read' : 'polled',
        actorRole: actorRoleOf(auth),
      },
    });
  }
  const body: SupportStaffConversationDetail = read.detail;
  return NextResponse.json(body, { headers: NO_STORE });
}

export const GET = withErrorHandler(handleGet);
