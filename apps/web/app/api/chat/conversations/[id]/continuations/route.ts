import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import {
  ManagedCloudCreateConversationContinuationRequestSchema,
  ManagedCloudCreateConversationContinuationResponseSchema,
  type ManagedCloudConversationWire,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { logger } from '@/lib/logger';
import { getUserScopedDb } from '@/lib/server/rls-db';
import {
  accountHoldsConversationId,
  anotherAccountHoldsConversationId,
} from '@/lib/server/conversation-id-holder';
import { formatMaintenanceEnd, maintenanceUnderway } from '@/lib/server/service-notices';
import { toIsoTimestamp, withIsoTimestamps } from '@/lib/server/iso-timestamps';
import { requireConversationRouteId } from '@/lib/server/conversation-route-id';
import { admitManagedCloudRoute } from '@/lib/server/managed-cloud-routing/admission';
import { resolveEntitledPlanTier } from '@/lib/services/entitlement-resolution';
import {
  createManagedUsageErrorBody,
  ManagedUsageRequestError,
} from '@/lib/services/managed-usage-request-service';
import { assertFreeDailyAllowance } from '@/lib/services/tier-unit-quota-service';
import { conversationHoldsLocalOrByokTurn } from '@agiworkforce/artifacts';
import {
  summarizeConversationForContinuation,
  type SettleableSummary,
} from '@/app/api/llm/v1/chat/completions/lib/context-compaction';
import {
  activePathMessages,
  CONTINUATION_SOURCE_MESSAGE_LIMIT,
  continuationSourceDigest,
  conversationContinuationSchemaReady,
  type StoredPathMessage,
} from '@/app/api/llm/v1/chat/completions/lib/conversation-continuation';
import { readShownEnd, RECORDED_LEAF_SQL } from '../messages/lib/message-thread';

export const runtime = 'nodejs';

type RouteContext = { params: Promise<{ id: string }> };

const CONVERSATION_COLUMNS = `id, organization_id, title, model, selected_route_id, project_id, pinned,
  starred, archived, is_temporary, active_leaf_message_id, draft, draft_updated_at, instructions,
  continuation_summary, created_at, updated_at`;

type ConversationRow = ManagedCloudConversationWire & {
  continued_from_conversation_id?: string | null;
};

interface SourceRow {
  id: string;
  organization_id: string | null;
  title: string | null;
  model: string | null;
  selected_route_id: string | null;
  project_id: string | null;
  is_temporary: boolean;
  active_leaf_message_id: string | null;
  instructions: string | null;
  google_user_data_at: string | Date | null;
  continuation_summary: string | null;
}

const CONTINUATION_FAILED_MESSAGE = "Couldn't summarize this chat. Try again.";

function failure(status: number, code: string, message: string): NextResponse {
  return NextResponse.json({ error: { type: 'invalid_request_error', code, message } }, { status });
}

function continuationResponse(
  row: ConversationRow,
  source: { id: string; title: string | null },
  status: 200 | 201,
): NextResponse {
  const { continued_from_conversation_id: _link, ...conversation } = row;
  const [normalized] = withIsoTimestamps([conversation]);
  return NextResponse.json(
    ManagedCloudCreateConversationContinuationResponseSchema.parse({
      conversation: {
        ...normalized,
        draft_updated_at: toIsoTimestamp(
          (conversation.draft_updated_at as string | Date | null | undefined) ?? null,
        ),
        continued_from: { conversation_id: source.id, title: source.title },
      },
    }),
    { status },
  );
}

/**
 * The live chat this request, or an earlier send of it, made from this source
 * in the active workspace.
 */
async function readContinuation(
  db: DatabaseAdapter,
  scope: { userId: string; organizationId: string | null },
  continuationId: string,
  source: { id: string },
): Promise<ConversationRow | null> {
  const [row] = await db.query<ConversationRow>(
    `select ${CONVERSATION_COLUMNS}, continued_from_conversation_id
       from web_conversations
      where id = $1
        and user_id = $2
        and organization_id is not distinct from $3
        and continued_from_conversation_id = $4
        and deleted_at is null
      limit 1`,
    [continuationId, scope.userId, scope.organizationId, source.id],
  );
  return row ?? null;
}

/**
 * A replay of an id whose chat exists answers with it; one whose chat was
 * never created tells the client to start over with a new id; an id held by
 * any other chat of the caller's, deleted or in another workspace, is a
 * conflict, so a summary is never written for an insert that cannot land.
 */
async function answerExisting(
  db: DatabaseAdapter,
  scope: { userId: string; organizationId: string | null },
  continuationId: string,
  source: { id: string; title: string | null },
): Promise<NextResponse | null> {
  const existing = await readContinuation(db, scope, continuationId, source);
  if (existing) return continuationResponse(existing, source, 200);
  if (await accountHoldsConversationId(scope.userId, continuationId)) {
    return failure(409, 'idempotency_conflict', 'This id was already used for another chat.');
  }
  return null;
}

interface OriginSignalRow {
  model: string | null;
  metadata_model: string | null;
  privacy_mode: string | null;
  provider_mode: string | null;
}

/**
 * Whether the chat holds a Local or BYOK turn, which never leaves its own
 * boundary. The reading is the shared one the clients use to decide whether to
 * offer New chat; this route only fetches the labels each row stores.
 */
async function holdsLocalOrByokTurn(db: DatabaseAdapter, source: SourceRow): Promise<boolean> {
  const rows = await db.query<OriginSignalRow>(
    `select distinct message.model,
            message.metadata->>'model' as metadata_model,
            message.metadata->>'privacyMode' as privacy_mode,
            message.metadata->>'providerMode' as provider_mode
       from web_messages message
      where message.conversation_id = $1
        and message.deleted_at is null`,
    [source.id],
  );
  return conversationHoldsLocalOrByokTurn({
    conversationModel: source.model,
    messages: rows.map((row) => ({
      model: row.model,
      metadataModel: row.metadata_model,
      privacyMode: row.privacy_mode,
      providerMode: row.provider_mode,
    })),
  });
}

async function insertContinuation(
  db: DatabaseAdapter,
  input: {
    id: string;
    userId: string;
    organizationId: string | null;
    source: SourceRow;
    summary: string;
    draft: string | null;
  },
): Promise<ConversationRow | null> {
  const [row] = await db.query<ConversationRow>(
    `insert into web_conversations
       (id, user_id, organization_id, model, project_id, is_temporary, selected_route_id,
        instructions, google_user_data_at, draft, draft_updated_at,
        continued_from_conversation_id, continuation_summary, continuation_summary_untrusted,
        activated_at)
     values ($1, $2, $3, $4, $5, false, $6, $7, $8::timestamptz, $9,
             case when $9::text is null then null else now() end,
             $10, $11, true, now())
     on conflict (id) do nothing
     returning ${CONVERSATION_COLUMNS}, continued_from_conversation_id`,
    [
      input.id,
      input.userId,
      input.organizationId,
      input.source.model,
      input.source.project_id,
      input.source.selected_route_id,
      input.source.instructions,
      input.source.google_user_data_at ?? null,
      input.draft,
      input.source.id,
      input.summary,
    ],
  );
  return row ?? null;
}

async function handleCreate(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const rateLimitResponse = await withRateLimit(request, 'chat-conversation');
  if (rateLimitResponse) return rateLimitResponse;

  const maintenance = maintenanceUnderway();
  if (maintenance) {
    throw createError
      .serviceUnavailable(
        `New chats are paused for planned maintenance until ${formatMaintenanceEnd(maintenance)}. Try again after it ends.`,
      )
      .asUserSafe();
  }

  const sourceConversationId = requireConversationRouteId((await context.params).id);
  const parsed = ManagedCloudCreateConversationContinuationRequestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) throw createError.validation('A valid id is required');
  const continuationId = parsed.data.id;
  if (continuationId === sourceConversationId) {
    throw createError.validation('A continuation needs a new id');
  }

  const { db, userId, organizationId } = await getUserScopedDb(request);
  if (!(await conversationContinuationSchemaReady(db, { cached: true }))) {
    return failure(
      503,
      'continuation_unavailable',
      'New chat with a summary is not available yet.',
    );
  }

  const [source] = await db.query<SourceRow>(
    `select conversation.id, conversation.organization_id, conversation.title,
            conversation.model, conversation.selected_route_id, conversation.project_id,
            conversation.is_temporary, ${RECORDED_LEAF_SQL},
            conversation.instructions, conversation.google_user_data_at,
            conversation.continuation_summary
       from web_conversations conversation
      where conversation.id = $1
        and conversation.user_id = $2
        and conversation.organization_id is not distinct from $3
        and conversation.deleted_at is null
      limit 1`,
    [sourceConversationId, userId, organizationId],
  );
  if (!source) throw createError.notFound('Conversation not found');
  // A temporary chat keeps nothing derived from it (spec R3).
  if (source.is_temporary) {
    return failure(400, 'continuation_unavailable', 'A temporary chat cannot be continued.');
  }
  // The summary is written on a managed route, so a chat that holds a Local or
  // BYOK turn is refused rather than moved across its trust boundary (R3).
  if (await holdsLocalOrByokTurn(db, source)) {
    return failure(
      400,
      'continuation_unavailable',
      'A chat with local or own-key messages cannot be summarized.',
    );
  }

  const replay = await answerExisting(db, { userId, organizationId }, continuationId, source);
  if (replay) return replay;
  // The summary is paid for before the chat is inserted, so an id another account holds is
  // refused here, not found out at the insert after the summary was written.
  if (await anotherAccountHoldsConversationId(userId, continuationId)) {
    return failure(409, 'idempotency_conflict', 'This id was already used for another chat.');
  }

  const newestFirst = await db.query<StoredPathMessage>(
    `select id, parent_id, role, content, metadata->>'errorCode' as error_code
       from web_messages
      where conversation_id = $1
        and role in ('user', 'assistant', 'system')
        and deleted_at is null
      order by created_at desc, id desc
      limit $2`,
    [source.id, CONTINUATION_SOURCE_MESSAGE_LIMIT],
  );
  const draft = parsed.data.draft?.trim() ? parsed.data.draft : null;
  const pathMessages = activePathMessages(
    newestFirst,
    await readShownEnd(db, source.id, source.active_leaf_message_id),
  );
  // Refused turns are already left out of the path. A client that stores the
  // refused message with no error reply leaves it last; it travels as the new
  // chat's draft, so it is not also summarised.
  const spanMessages =
    draft !== null && pathMessages.at(-1)?.role === 'user'
      ? pathMessages.slice(0, -1)
      : pathMessages;
  if (spanMessages.length === 0 && !source.continuation_summary) {
    return failure(400, 'continuation_unavailable', 'This chat has nothing to summarize.');
  }

  await assertFreeDailyAllowance({ db, userId, requested: { conversation_creates: 1 } });

  const planTier = await resolveEntitledPlanTier(db, userId);
  let written: SettleableSummary;
  try {
    written = await summarizeConversationForContinuation({
      db,
      userId,
      organizationId,
      planTier,
      sourceConversationId: source.id,
      continuationId,
      sourceDigest: continuationSourceDigest(source.id, newestFirst),
      priorSummary: source.continuation_summary,
      spanMessages,
      resolveEconomyRoute: () =>
        admitManagedCloudRoute({
          kind: 'utility',
          account: { db, userId, organizationId, conversationId: source.id },
        }),
    });
  } catch (error) {
    if (error instanceof ManagedUsageRequestError) {
      // Both ledgers answer a repeated key as in progress or as a replay:
      // either way the chat may already exist.
      const existing = await answerExisting(db, { userId, organizationId }, continuationId, source);
      if (existing) return existing;
      if (error.code === 'idempotency_replay') {
        return failure(
          409,
          'continuation_not_created',
          'That new chat was not created. Try again.',
        );
      }
      if (error.code === 'idempotency_in_progress') {
        return failure(409, 'continuation_in_progress', 'The new chat is still being prepared.');
      }
      if (error.code === 'idempotency_conflict') {
        return failure(409, 'idempotency_conflict', 'This id was already used for another chat.');
      }
      return NextResponse.json(createManagedUsageErrorBody(error, 'insufficient_quota'), {
        status: error.status,
      });
    }
    logger.warn(
      { error, userId, sourceConversationId: source.id },
      '[continuation] the summary could not be written',
    );
    return failure(503, 'continuation_summary_failed', CONTINUATION_FAILED_MESSAGE);
  }

  // The summary is charged only once the chat it was written for exists; on
  // every other way out it is settled at zero for the account (spec R4).
  const absorbSummary = async (reason: string): Promise<void> => {
    await written.absorb(reason).catch((settleError: unknown) => {
      logger.error(
        { settleError, userId, sourceConversationId: source.id },
        '[continuation] the unused summary could not be settled at zero',
      );
    });
  };

  const chargeSummary = async (): Promise<void> => {
    await written.completed().catch((settleError: unknown) => {
      // A settlement that failed leaves the lease to recovery.
      logger.error(
        { settleError, userId, sourceConversationId: source.id, continuationId },
        '[continuation] the summary charge could not be settled',
      );
    });
  };

  let created: ConversationRow | null = null;
  for (let attempt = 0; attempt < 2 && !created; attempt += 1) {
    try {
      created = await insertContinuation(db, {
        id: continuationId,
        userId,
        organizationId,
        source,
        summary: written.summary,
        draft,
      });
      if (!created) {
        // An earlier attempt that committed and then threw made this chat, so
        // the summary it carries is charged like any other.
        created = await readContinuation(db, { userId, organizationId }, continuationId, source);
        if (created) break;
        // A chat of the caller's took the id while the summary was written
        // (the sync push and chat creation accept a client id), so the caller
        // pays for the summary it asked for. Only an id another account holds,
        // which no read here is keyed to, leaves it absorbed.
        if (await accountHoldsConversationId(userId, continuationId)) {
          await chargeSummary();
        } else {
          await absorbSummary('continuation_id_taken');
        }
        return failure(409, 'idempotency_conflict', 'This id was already used for another chat.');
      }
    } catch (error) {
      logger.error(
        { error, userId, sourceConversationId: source.id, attempt },
        '[continuation] the new chat could not be inserted',
      );
    }
  }
  if (!created) {
    await absorbSummary('continuation_insert_failed');
    return failure(503, 'continuation_summary_failed', CONTINUATION_FAILED_MESSAGE);
  }
  await chargeSummary();
  return continuationResponse(created, source, 201);
}

export const POST = withCorsRoute(withErrorHandler(handleCreate));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
