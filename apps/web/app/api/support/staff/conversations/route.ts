import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';

import { actorRoleOf } from '@/app/api/admin/staff-actor';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { recordAuditEvent } from '@/lib/security-audit';
import { getNeonDb } from '@/lib/server/neon-db';
import { recordListRead } from '@/lib/support/tickets/read-audit';
import { buildPage } from '@/lib/identity/pagination';
import { decodeConversationCursor, listStaffConversations } from '@/lib/support/tickets/desk-store';
import {
  SupportStaffConversationsQuerySchema,
  type SupportStaffConversationsResponse,
} from '@agiworkforce/cloud-contracts/support';

import { NO_STORE, deskViewerOf, requireDeskActor, translateDeskError } from '../desk-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const POLL_MS = 15_000;

/**
 * Every support conversation, open or finished, whoever answers it: a specialist may step
 * into one the assistant holds, or read one that never became a case.
 */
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
    const rows = await listStaffConversations(getNeonDb(), {
      state: parsed.data.state,
      handler: parsed.data.handler,
      canSeeEmail: deskViewerOf(auth).canSeeAccount,
      limit: parsed.data.limit + 1,
      cursor: decodeConversationCursor(parsed.data.cursor),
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
    const polled = parsed.data.state === 'active' && !parsed.data.cursor;
    const list = parsed.data.state === 'active' ? 'live' : parsed.data.state;
    const record = () =>
      recordAuditEvent({
        userId: auth.userId,
        eventType: 'data_accessed',
        required: true,
        request,
        detail: {
          resourceType: 'support_conversation',
          resourceId: list,
          count: body.conversations.length,
          status: 'listed',
          actorRole: actorRoleOf(auth),
        },
      });
    if (polled)
      await recordListRead(
        { userId: auth.userId, list: `conversations:${list}`, query: parsed.data },
        record,
      );
    else await record();
    return NextResponse.json(body, { headers: NO_STORE });
  } catch (error) {
    translateDeskError(error);
  }
}

export const GET = withErrorHandler(handleList);
