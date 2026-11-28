import { NextRequest, NextResponse } from 'next/server';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { collectMessageResearchSources } from '@agiworkforce/unified-chat/message-sources';
import {
  FOLLOW_UP_SUGGESTIONS_METADATA_KEY,
  generateFollowUpSuggestions,
} from '../../lib/generate-follow-ups';
import { logger } from '@/lib/logger';
import { mergeJsonbObjectSql } from '@/lib/server/jsonb-object-merge';
import {
  requireConversationRouteId,
  requireMessageRouteId,
} from '@/lib/server/conversation-route-id';

type RouteContext = { params: Promise<{ id: string; messageId: string }> };

function cachedSuggestions(metadata: Record<string, unknown> | null): string[] | null {
  const stored = metadata?.[FOLLOW_UP_SUGGESTIONS_METADATA_KEY];
  if (!Array.isArray(stored)) return null;
  const suggestions = stored.filter((entry): entry is string => typeof entry === 'string');
  return suggestions.length > 0 ? suggestions : null;
}

async function handleGenerateFollowUps(request: NextRequest, context: RouteContext) {
  const { db, userId, organizationId } = await getUserScopedDb(request);

  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const rateLimitResponse = await withRateLimit(request, 'chat-message');
  if (rateLimitResponse) return rateLimitResponse;

  const params = await context.params;
  const conversationId = requireConversationRouteId(params.id);
  const messageId = requireMessageRouteId(params.messageId);

  const [conversation] = await db.query<{ id: string; is_temporary: boolean }>(
    `select id, is_temporary
       from web_conversations
      where id = $1
        and user_id = $2
        and organization_id is not distinct from $3
        and deleted_at is null
      limit 1`,
    [conversationId, userId, organizationId],
  );
  if (!conversation) throw createError.notFound('Conversation not found');
  if (conversation.is_temporary) return NextResponse.json({ suggestions: [], cached: false });

  const [message] = await db.query<{
    content: string;
    role: string;
    metadata: Record<string, unknown> | null;
  }>(
    `select content, role, metadata
       from web_messages
      where id = $1 and conversation_id = $2 and deleted_at is null
      limit 1`,
    [messageId, conversationId],
  );
  if (!message) throw createError.notFound('Message not found');
  if (message.role !== 'assistant') {
    throw createError.validation('Follow-ups are generated for an assistant turn');
  }

  const cached = cachedSuggestions(message.metadata);
  if (cached) return NextResponse.json({ suggestions: cached, cached: true });

  const { searchSources } = collectMessageResearchSources(message.metadata ?? undefined);
  const suggestions = await generateFollowUpSuggestions({
    db,
    userId,
    organizationId,
    conversationId,
    messageId,
    answer: message.content,
    sourceTitles: searchSources.map((source) => source.title || source.url),
    signal: request.signal,
  });

  if (suggestions.length === 0) {
    const [current] = await db.query<{ metadata: Record<string, unknown> | null }>(
      `select metadata
         from web_messages
        where id = $1 and conversation_id = $2 and deleted_at is null
        limit 1`,
      [messageId, conversationId],
    );
    const winner = cachedSuggestions(current?.metadata ?? null);
    if (winner) return NextResponse.json({ suggestions: winner, cached: true });
    return NextResponse.json({ suggestions, cached: false });
  }

  // Cached on the turn that produced them so a reload never pays for a second
  // generation. A failed write costs a regeneration, never the answer. An empty
  // result is a refusal or an unusable reply, never a set worth keeping, and a
  // set another request already saved is never replaced.
  try {
    await db.execute(
      `update web_messages
          set metadata = ${mergeJsonbObjectSql('metadata', '$1::jsonb')}
        where id = $2 and conversation_id = $3
          and coalesce(jsonb_array_length(
                case when jsonb_typeof(metadata -> '${FOLLOW_UP_SUGGESTIONS_METADATA_KEY}') = 'array'
                     then metadata -> '${FOLLOW_UP_SUGGESTIONS_METADATA_KEY}' end), 0) = 0`,
      [
        JSON.stringify({ [FOLLOW_UP_SUGGESTIONS_METADATA_KEY]: suggestions }),
        messageId,
        conversationId,
      ],
    );
  } catch (error) {
    logger.warn({ error, messageId }, '[follow-ups] suggestions could not be cached on the turn');
  }

  return NextResponse.json({ suggestions, cached: false });
}

export const POST = withCorsRoute(withErrorHandler(handleGenerateFollowUps));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
