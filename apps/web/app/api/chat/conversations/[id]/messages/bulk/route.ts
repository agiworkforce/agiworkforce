import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { refuseEditedAssistantOverwrite } from '@/lib/server/assistant-content-edits';
import { ManagedCloudMessageWireSchema } from '@agiworkforce/cloud-contracts';
import { z } from 'zod';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { withIsoTimestamps } from '@/lib/server/iso-timestamps';
import { normalizeMessageMetadata, type ChatMessageRow } from '@/lib/server/neon-chat';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { retryLockConflict } from '@/lib/server/lock-conflict-retry';
import { assertFreeDailyAllowance } from '@/lib/services/tier-unit-quota-service';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { TEMPORARY_CHAT_NOT_SAVED } from '@/lib/temporary-chat-policy';
import { scheduleArtifactIndexing } from '../lib/index-artifacts';
import { EXPLICIT_ARTIFACT_DERIVATION_POLICY } from '@agiworkforce/artifacts';
import {
  assertParentInConversation,
  endAfterSave,
  HAS_THREAD_PARENTS_SQL,
  INSERT_MESSAGE_SQL,
  INSERT_UNBRANCHED_MESSAGE_SQL,
  isHttpError,
  lockConversationThread,
  resolveParentId,
  resolveShownEnd,
  resolveThreadEnd,
  setActiveLeaf,
  storedMessage,
} from '../lib/message-thread';
import { requireConversationRouteId } from '@/lib/server/conversation-route-id';

type RouteContext = { params: Promise<{ id: string }> };

const MessageItemSchema = z.object({
  id: z.string().uuid().optional(),
  role: z.enum(['user', 'assistant']).default('user'),
  content: z.string().min(1).max(100_000),
  model: z.string().max(200).optional(),
  metadata: z.record(z.string(), z.unknown()).optional().default({}),
  parentId: z.string().uuid().nullable().optional(),
});

const BulkSaveSchema = z.object({
  messages: z.array(MessageItemSchema).min(1).max(200),
});

async function handleBulkSave(request: NextRequest, context: RouteContext) {
  const { db, userId, organizationId } = await getUserScopedDb(request);

  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const rateLimitResponse = await withRateLimit(request, 'chat-message');
  if (rateLimitResponse) return rateLimitResponse;

  const conversationId = requireConversationRouteId((await context.params).id);

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    throw createError.validation('Invalid JSON in request body');
  }

  const parsed = BulkSaveSchema.safeParse(rawBody);
  if (!parsed.success) throw createError.validation('Invalid request body', parsed.error);

  const { messages } = parsed.data;

  const [conv] = await db.query<{
    id: string;
    active_leaf_message_id: string | null;
    is_temporary: boolean;
    has_thread_parents: boolean;
  }>(
    `select id, active_leaf_message_id, is_temporary, ${HAS_THREAD_PARENTS_SQL}
       from web_conversations
      where id = $1
        and user_id = $2
        and organization_id is not distinct from $3
        and deleted_at is null
      limit 1`,
    [conversationId, userId, organizationId],
  );
  if (!conv) throw createError.notFound('Conversation not found');
  if (conv.is_temporary) throw createError.conflict(TEMPORARY_CHAT_NOT_SAVED);

  await assertFreeDailyAllowance({
    db,
    userId,
    requested: { message_writes: messages.length },
  });

  let saved: ChatMessageRow[] = [];

  type MessageItem = (typeof messages)[number];
  const insertParams = (msg: MessageItem, parent: string | null): unknown[] => [
    msg.id ?? null,
    conversationId,
    msg.role,
    msg.content.trim(),
    msg.role === 'assistant' ? (msg.model ?? null) : null,
    JSON.stringify(normalizeMessageMetadata(msg.metadata) ?? {}),
    parent,
  ];

  const activeLeafMessageId = conv.active_leaf_message_id ?? null;
  const threadScope = { conversationId, userId, organizationId };
  const carriesThread =
    activeLeafMessageId !== null ||
    conv.has_thread_parents ||
    messages.some((msg) => msg.parentId !== undefined);

  try {
    // One transaction for the whole batch: its first message holds the chat, so no other
    // device can give it versions before the last one is saved.
    saved = await retryLockConflict(() =>
      db.transaction(async (tx) => {
        const rows: ChatMessageRow[] = [];
        if (!carriesThread) {
          for (const [index, msg] of messages.entries()) {
            const [row] = await tx.query<ChatMessageRow>(INSERT_UNBRANCHED_MESSAGE_SQL, [
              ...insertParams(msg, null),
              userId,
              organizationId,
              index,
            ]);
            if (!row) break;
            rows.push(row);
          }
        }
        const threaded = messages.slice(rows.length);
        if (threaded.length === 0) return rows;

        const lockedLeafMessageId = await lockConversationThread(tx, threadScope);
        const continuesFrom = threaded[0]?.role === 'user' ? resolveShownEnd : resolveThreadEnd;
        let leafMessageId = await continuesFrom(tx, conversationId, lockedLeafMessageId);
        let endId = leafMessageId;

        // The batch chains through itself, so a caller that stamps only the
        // message it is branching from still gets a connected tail.
        for (const msg of threaded) {
          if (msg.parentId !== undefined && msg.parentId !== null) {
            await assertParentInConversation(tx, conversationId, msg.parentId);
          }
          const stored = await storedMessage(tx, conversationId, msg.id);
          const [row] = await tx.query<ChatMessageRow>(
            INSERT_MESSAGE_SQL,
            insertParams(msg, resolveParentId(msg.parentId, leafMessageId)),
          );
          if (!row) {
            await refuseEditedAssistantOverwrite({ db: tx, ...threadScope, messageId: msg.id });
            throw createError.validation('Message id belongs to another conversation');
          }
          rows.push(row);
          leafMessageId = row.id;
          endId = await endAfterSave(tx, conversationId, endId, row.id, stored);
        }

        if (endId !== lockedLeafMessageId) await setActiveLeaf(tx, threadScope, endId);
        return rows;
      }),
    );

    // Same fire-and-forget discovery aid as the single-message route: index
    // any artifacts these bulk-saved assistant messages produce.
    for (const row of saved) {
      if (row.role !== 'assistant') continue;
      scheduleArtifactIndexing({
        db,
        userId,
        conversationId,
        messageId: row.id,
        content: row.content,
        ...(row.metadata?.['artifactDerivation'] === EXPLICIT_ARTIFACT_DERIVATION_POLICY
          ? { artifactDerivation: EXPLICIT_ARTIFACT_DERIVATION_POLICY }
          : {}),
      });
    }

    return NextResponse.json({
      saved: saved.length,
      messages: withIsoTimestamps(saved).map((message) =>
        ManagedCloudMessageWireSchema.parse(message),
      ),
    });
  } catch (error) {
    if (isHttpError(error)) throw error;
    logger.error({ error, conversationId }, 'Failed to bulk save messages');
    throw createError.internal('Failed to save messages');
  }
}

export const POST = withCorsRoute(withErrorHandler(handleBulkSave));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
