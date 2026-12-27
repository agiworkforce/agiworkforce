import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';

import { actorRoleOf, auditStaffChange, field } from '@/app/api/admin/staff-actor';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { recordAuditEvent } from '@/lib/security-audit';
import { getNeonDb } from '@/lib/server/neon-db';
import { updateCase } from '@/lib/support/tickets/case-service';
import { readDeskCaseDetail, readDeskCasePoll } from '@/lib/support/tickets/desk-service';
import { readJsonBody } from '@/lib/read-json-body';
import { SupportDeskCasePatchSchema } from '@agiworkforce/cloud-contracts/support';
import { z } from 'zod';

import {
  NO_STORE,
  deskViewerOf,
  dispatchNotificationsAfterResponse,
  requireDeskActor,
  ticketIdFrom,
  translateDeskError,
  type TicketRouteContext,
} from '../../desk-http';
import { mutationResponse } from '../../desk-response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DetailQuerySchema = z.object({ after: z.coerce.number().int().min(0).default(0) }).strict();

async function handleRead(request: NextRequest, context: TicketRouteContext) {
  const auth = await requireDeskActor(request);
  if (auth instanceof Response) return auth;
  const ticketId = await ticketIdFrom(context);
  const query = DetailQuerySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams.entries()),
  );
  if (!query.success) throw createError.validation('The thread cursor is not valid');

  try {
    const db = getNeonDb();
    if (query.data.after > 0) {
      // A poll: new thread rows and the case's version only. It is recorded when it
      // returns something the caller had not read; an empty poll reads nothing new.
      const poll = await readDeskCasePoll(db, ticketId, query.data.after);
      if (poll.messages.length > 0) {
        await recordAuditEvent({
          userId: auth.userId,
          eventType: 'data_accessed',
          required: true,
          request,
          detail: {
            resourceType: 'support_ticket',
            resourceId: ticketId,
            count: poll.messages.length,
            status: 'polled',
            actorRole: actorRoleOf(auth),
          },
        });
      }
      return NextResponse.json(poll, { headers: NO_STORE });
    }
    const detail = await readDeskCaseDetail(db, ticketId, deskViewerOf(auth));
    await recordAuditEvent({
      userId: auth.userId,
      eventType: 'data_accessed',
      required: true,
      request,
      detail: {
        resourceType: 'support_ticket',
        resourceId: ticketId,
        targetUserId: detail.case.customer.userId ?? undefined,
        count: detail.messages.length,
        status: 'read',
        actorRole: actorRoleOf(auth),
      },
    });
    return NextResponse.json(detail, { headers: NO_STORE });
  } catch (error) {
    translateDeskError(error);
  }
}

async function handlePatch(request: NextRequest, context: TicketRouteContext) {
  const auth = await requireDeskActor(request, { write: true });
  if (auth instanceof Response) return auth;
  const ticketId = await ticketIdFrom(context);
  const parsed = SupportDeskCasePatchSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) {
    throw createError.validation('The change is not valid', parsed.error.flatten());
  }

  try {
    const result = await getNeonDb().transaction(async (tx) => {
      const changed = await updateCase(tx, {
        ticketId,
        staffUserId: auth.userId,
        patch: parsed.data,
      });
      if (!changed.replayed) {
        await auditStaffChange(
          auth,
          request,
          {
            action: 'support_case_updated',
            resourceType: 'support_ticket',
            resourceId: ticketId,
            before: Object.entries(changed.before).map(([name, value]) => field(name, value)),
            after: Object.entries(changed.after).map(([name, value]) => field(name, value)),
            severity: 'medium',
          },
          { db: tx },
        );
      }
      return changed;
    });
    dispatchNotificationsAfterResponse();
    return NextResponse.json(await mutationResponse(ticketId, auth, result), { headers: NO_STORE });
  } catch (error) {
    translateDeskError(error);
  }
}

export const GET = withErrorHandler(handleRead);
export const PATCH = withErrorHandler(handlePatch);
