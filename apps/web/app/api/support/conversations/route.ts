import 'server-only';

import type { NextRequest } from 'next/server';
import {
  SUPPORT_PRODUCT_SURFACES,
  SupportConversationCreateRequestSchema,
  type SupportProductSurface,
  SupportConversationListQuerySchema,
  type SupportConversationCreateResponse,
  type SupportConversationListResponse,
} from '@agiworkforce/cloud-contracts/support';

import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { readSurfaceHint } from '@/lib/free-chat-surface-policy';
import { readJsonBody } from '@/lib/read-json-body';
import { requireHumanCaller } from '@/lib/security/bot-challenge';
import { BOT_CHALLENGED_ENDPOINTS } from '@/lib/security/bot-challenge-routes';
import { getNeonDb } from '@/lib/server/neon-db';
import { rethrowSupportError } from '@/lib/support/conversation/errors';
import { resolveConversationRequester } from '@/lib/support/conversation/identity';
import { requireOwnedConversation, sendCustomerMessage } from '@/lib/support/conversation/service';
import {
  createConversation,
  decodeConversationCursor,
  encodeConversationCursor,
  listOwnedConversations,
} from '@/lib/support/conversation/store';
import { toConversationSummary, toConversationView } from '@/lib/support/conversation/views';

import { limitConversation, respond, sendResponseFor } from './conversation-http';

export const runtime = 'nodejs';
/** Matches SUPPORT_MESSAGE_ROUTE_MAX_DURATION_SECONDS: a first message runs the assistant after the response. */
export const maxDuration = 60;

/**
 * Where the conversation was started, for the desk's context only (never an
 * access decision): the client's own field, else the surface hint the app
 * sends (the desktop window identifies itself there), else the web.
 */
function productSurfaceHint(request: NextRequest): SupportProductSurface {
  const hint = readSurfaceHint(request);
  return hint && (SUPPORT_PRODUCT_SURFACES as readonly string[]).includes(hint)
    ? (hint as SupportProductSurface)
    : 'web';
}

async function handleList(request: NextRequest) {
  const requester = await resolveConversationRequester(request);
  const limited = await limitConversation(request, 'support-conversation-read', requester);
  if (limited) return limited;

  const query = SupportConversationListQuerySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams),
  );
  if (!query.success) throw createError.validation('Invalid conversation list query', query.error);

  try {
    const rows = await listOwnedConversations(getNeonDb(), requester.ownerSessionKey, {
      limit: query.data.limit,
      cursor: query.data.cursor ? decodeConversationCursor(query.data.cursor) : null,
    });
    const page = rows.slice(0, query.data.limit);
    const last = page[page.length - 1];
    const body: SupportConversationListResponse = {
      conversations: page.map(toConversationSummary),
      nextCursor:
        rows.length > query.data.limit && last
          ? encodeConversationCursor({
              lastActivityAt: new Date(last.last_activity_at).toISOString(),
              id: last.id,
            })
          : null,
    };
    return respond(body, requester);
  } catch (error) {
    rethrowSupportError(error);
  }
}

async function handleCreate(request: NextRequest) {
  const csrf = await requireCsrfToken(request);
  if (csrf) return csrf;

  const requester = await resolveConversationRequester(request);
  const limited = await limitConversation(request, 'support-conversation-create', requester);
  if (limited) return limited;
  await requireHumanCaller(BOT_CHALLENGED_ENDPOINTS.supportConversationCreate);

  const parsed = SupportConversationCreateRequestSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) throw createError.validation('Invalid support conversation', parsed.error);

  try {
    const created = await createConversation(getNeonDb(), {
      ownerSessionKey: requester.ownerSessionKey,
      ownerUserId: requester.userId,
      clientConversationId: parsed.data.clientConversationId,
      surface: parsed.data.surface,
      productSurface: parsed.data.productSurface ?? productSurfaceHint(request),
      pagePath: parsed.data.pagePath ?? null,
    });

    const send = parsed.data.message
      ? await sendResponseFor(
          request,
          requester,
          await sendCustomerMessage({
            conversationId: created.conversationId,
            ownerSessionKey: requester.ownerSessionKey,
            clientMessageId: parsed.data.message.clientMessageId,
            body: parsed.data.message.body,
            viaAccessLink: false,
          }),
        )
      : null;

    const conversation =
      send?.conversation ??
      toConversationView(
        await requireOwnedConversation(requester.ownerSessionKey, created.conversationId),
      );
    const body: SupportConversationCreateResponse = {
      conversation,
      replayed: created.replayed,
      send,
    };
    return respond(body, requester, created.replayed ? 200 : 201);
  } catch (error) {
    rethrowSupportError(error);
  }
}

export const GET = withErrorHandler(handleList);
export const POST = withErrorHandler(handleCreate);
