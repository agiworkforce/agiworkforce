import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';

import { actorRoleOf } from '@/app/api/admin/staff-actor';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { recordAuditEvent } from '@/lib/security-audit';
import { getNeonDb } from '@/lib/server/neon-db';
import { shouldRecordListRead } from '@/lib/support/tickets/read-audit';
import { buildPage } from '@/lib/identity/pagination';
import { decodeDeskCursor, listLiveConversations } from '@/lib/support/tickets/desk-store';
import {
  SupportStaffConversationsQuerySchema,
  type SupportStaffConversationsResponse,
} from '@agiworkforce/cloud-contracts/support';

import { NO_STORE, deskViewerOf, requireDeskActor, translateDeskError } from '../desk-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const POLL_MS = 15_000;

/** Open conversations a specialist may step into, including those the assistant holds. */
async function handleList(request: NextRequest) {
  const auth = await requireDeskActor(request);
  if (auth instanceof Response) return auth;
  const parsed = SupportStaffConversationsQuerySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams.entries()),
  );
  if (!parsed.success) {
    throw createError.validation('The conversation filters are not valid', parsed.error.flatten());
  }

  try {
    const rows = await listLiveConversations(getNeonDb(), {
      handler: parsed.data.handler,
      canSeeEmail: deskViewerOf(auth).canSeeAccount,
      limit: parsed.data.limit + 1,
      cursor: decodeDeskCursor(parsed.data.cursor),
    });
    const page = buildPage(rows, parsed.data.limit, (row) => ({
      sortValue: row.sortKey,
      id: row.conversationId,
    }));
    const body: SupportStaffConversationsResponse = {
      conversations: page.items.map(({ sortKey: _sortKey, ...entry }) => entry),
      nextCursor: page.nextCursor,
      pollIntervalMs: POLL_MS,
    };
    if (shouldRecordListRead(auth.userId, 'live')) {
      await recordAuditEvent({
        userId: auth.userId,
        eventType: 'data_accessed',
        request,
        detail: {
          resourceType: 'support_conversation',
          resourceId: 'live',
          count: body.conversations.length,
          status: 'listed',
          actorRole: actorRoleOf(auth),
        },
      });
    }
    return NextResponse.json(body, { headers: NO_STORE });
  } catch (error) {
    translateDeskError(error);
  }
}

export const GET = withErrorHandler(handleList);
