import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';

import { auditStaffChange } from '@/app/api/admin/staff-actor';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { readJsonBody } from '@/lib/read-json-body';
import { getNeonDb } from '@/lib/server/neon-db';
import { addCaseNote } from '@/lib/support/tickets/case-service';
import { listDeskNotes } from '@/lib/support/tickets/desk-store';
import {
  SupportDeskNoteSchema,
  type SupportDeskNoteResponse,
} from '@agiworkforce/cloud-contracts/support';

import {
  NO_STORE,
  requireDeskActor,
  ticketIdFrom,
  translateDeskError,
  type TicketRouteContext,
} from '../../../desk-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** An internal note: a staff-only table that no customer route reads. */
async function handleNote(request: NextRequest, context: TicketRouteContext) {
  const auth = await requireDeskActor(request, { write: true });
  if (auth instanceof Response) return auth;
  const ticketId = await ticketIdFrom(context);
  const parsed = SupportDeskNoteSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) {
    throw createError.validation('A note needs some text', parsed.error.flatten());
  }

  try {
    const result = await getNeonDb().transaction(async (tx) => {
      const added = await addCaseNote(tx, {
        ticketId,
        staffUserId: auth.userId,
        clientNoteId: parsed.data.clientNoteId,
        body: parsed.data.body,
      });
      if (!added.replayed) {
        await auditStaffChange(
          auth,
          request,
          {
            action: 'support_note_added',
            resourceType: 'support_ticket',
            resourceId: ticketId,
            before: [],
            after: [],
            severity: 'low',
          },
          { db: tx },
        );
      }
      return added;
    });
    const note = (await listDeskNotes(getNeonDb(), ticketId)).find(
      (entry) => entry.id === result.noteId,
    );
    if (!note) throw createError.notFound('No such case');
    const body: SupportDeskNoteResponse = { note, replayed: result.replayed };
    return NextResponse.json(body, { status: result.replayed ? 200 : 201, headers: NO_STORE });
  } catch (error) {
    translateDeskError(error);
  }
}

export const POST = withErrorHandler(handleNote);
