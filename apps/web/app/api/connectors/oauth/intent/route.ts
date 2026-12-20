import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import {
  ConnectorConnectIntentRequestSchema,
  type ConnectorConnectIntentResponse,
} from '@agiworkforce/cloud-contracts';

import { isAuthGateRefusal, unauthorizedResponseFor } from '@/lib/api-auth-response';
import { spendCompletedConnectIntent } from '@/lib/connectors/oauth-store';
import { replyMayRepeatAChange } from '@/lib/connectors/reply-changes';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { logger } from '@/lib/logger';
import { withPrivateNoStore } from '@/lib/private-cache-policy';
import { withRateLimit } from '@/lib/rate-limit';
import { getUserScopedDb } from '@/lib/server/rls-db';

/**
 * Answers the Connect card's continuation: did this user's own authorization,
 * started from the card that minted the nonce, complete with a grant, and may
 * the reply that card belongs to re-run without asking? A yes spends the
 * nonce, so each press continues at most once whatever the browser does. It
 * reveals nothing about any other user's flows or messages, and nothing beyond
 * those two answers about this user's own; the nonce is never logged.
 */
async function handlePost(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'default');
  if (rateLimitResponse) return rateLimitResponse;

  let scope: Awaited<ReturnType<typeof getUserScopedDb>>;
  try {
    scope = await getUserScopedDb(request);
  } catch (authError) {
    if (isAuthGateRefusal(authError)) return unauthorizedResponseFor(authError);
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }
  const { db, userId, organizationId } = scope;

  const csrfError = await requireCsrfToken(request, userId);
  if (csrfError) return csrfError as NextResponse;

  const parsed = ConnectorConnectIntentRequestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
  const { connectorId, nonce, conversationId, messageId } = parsed.data;

  try {
    const completed = await spendCompletedConnectIntent(userId, connectorId, nonce);
    if (!completed) {
      return NextResponse.json({
        completed: false,
        continueAutomatically: false,
      } satisfies ConnectorConnectIntentResponse);
    }
    const [reply] = await db.query<{ metadata: unknown }>(
      `select m.metadata
         from public.web_messages m
         join public.web_conversations c on c.id = m.conversation_id
        where m.id = $1::uuid
          and m.conversation_id = $2::uuid
          and m.role = 'assistant'
          and m.deleted_at is null
          and c.user_id = $3
          and c.organization_id is not distinct from $4::uuid
          and c.deleted_at is null
        limit 1`,
      [messageId, conversationId, userId, organizationId ?? null],
    );
    return NextResponse.json({
      completed: true,
      continueAutomatically: reply !== undefined && !replyMayRepeatAChange(reply.metadata),
    } satisfies ConnectorConnectIntentResponse);
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : 'unknown', userId, connectorId },
      '[connector-oauth] connect intent unreadable',
    );
    return NextResponse.json({ error: 'Try again' }, { status: 503 });
  }
}

export const POST = withPrivateNoStore(withErrorHandler(handlePost));
