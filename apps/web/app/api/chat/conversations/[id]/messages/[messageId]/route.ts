import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  MANAGED_CLOUD_CHAT_MAX_MESSAGE_LENGTH,
  MANAGED_CLOUD_CHAT_MAX_STORED_MESSAGE_LENGTH,
  ManagedCloudMessageMarkSchema,
  RESEARCH_PLAN_CANCELLED_METADATA_KEY,
  RESEARCH_PLAN_REPLACED_CODE,
  ResearchPlanDecisionPatchSchema,
} from '@agiworkforce/cloud-contracts';
import { TERMINAL_AGENT_TASK_STATES } from '@agiworkforce/types';
import { applyAssistantFenceEdit } from '@agiworkforce/unified-chat/assistant-fence-edits';
import { EXPLICIT_ARTIFACT_DERIVATION_POLICY } from '@agiworkforce/artifacts';
import { stripCitationMarkup } from '@agiworkforce/provider-protocol';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { failUnboundVideoGenerationTranscript } from '@/lib/server/video-generation-transcript';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { scheduleArtifactIndexing } from '../lib/index-artifacts';
import { SAVE_ASSISTANT_CONTENT_EDIT_SQL } from '@/lib/server/assistant-content-edits';
import { retryLockConflict } from '@/lib/server/lock-conflict-retry';
import { EXECUTOR_HELD_TASK_STATES } from '@/lib/services/cloud-agent-run-service';
import {
  WorkPlanReviewPatchSchema,
  sameWorkPlanContent,
  UPDATE_WORK_PLAN_REVIEW_SQL,
} from '../lib/work-plan-review';
import { CANCEL_RESEARCH_PLAN_SQL } from '../lib/research-plan-decision';
import {
  closeGapsLeftByDeletes,
  collectSubtree,
  deleteMessages,
  detachMessage,
  lineNeedsRecording,
  lockConversationThread,
  markAnswerDeleted,
  recordLine,
  resolveSurvivingLeaf,
  setActiveLeaf,
  wantsSubtreeDelete,
} from '../lib/message-thread';
import { mergeJsonbObjectSql } from '@/lib/server/jsonb-object-merge';
import {
  requireConversationRouteId,
  requireMessageRouteId,
} from '@/lib/server/conversation-route-id';

type RouteContext = { params: Promise<{ id: string; messageId: string }> };

const PatchMessageSchema = z.union([
  WorkPlanReviewPatchSchema,
  ResearchPlanDecisionPatchSchema,
  z
    .object({
      fenceEdit: z
        .object({
          index: z.number().int().nonnegative(),
          language: z.string().min(1).max(100),
          source: z.string().max(MANAGED_CLOUD_CHAT_MAX_MESSAGE_LENGTH),
          content: z.string().min(1).max(MANAGED_CLOUD_CHAT_MAX_MESSAGE_LENGTH),
        })
        .strict(),
    })
    .strict(),
  ManagedCloudMessageMarkSchema,
  z
    .object({
      videoStartFailure: z.object({ publicError: z.string().trim().min(1).max(500) }).strict(),
    })
    .strict(),
]);

async function handlePatchMessage(request: NextRequest, context: RouteContext) {
  const { db, userId, organizationId } = await getUserScopedDb(request);

  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const rateLimitResponse = await withRateLimit(request, 'chat-message');
  if (rateLimitResponse) return rateLimitResponse;

  const params = await context.params;
  const conversationId = requireConversationRouteId(params.id);
  const messageId = requireMessageRouteId(params.messageId);

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    throw createError.validation('Invalid JSON in request body');
  }

  const result = PatchMessageSchema.safeParse(rawBody);
  if (!result.success) {
    throw createError.validation('Invalid request body', result.error);
  }
  const patch = result.data;

  const [conv] = await db.query<{ id: string }>(
    `select id
       from web_conversations
      where id = $1
        and user_id = $2
        and organization_id is not distinct from $3
        and deleted_at is null
      limit 1`,
    [conversationId, userId, organizationId],
  );

  if (!conv) {
    throw createError.notFound('Conversation not found');
  }

  if ('workPlanReview' in patch) {
    const review = patch.workPlanReview;
    const expected = patch.expectedWorkPlanReview;
    if (
      review.conversationId !== conversationId ||
      review.planningMessageId !== messageId ||
      (review.declined && review.awaitingApproval) ||
      (expected !== null &&
        (!sameWorkPlanContent(expected, review) ||
          (expected.declined && !review.declined) ||
          (!expected.awaitingApproval && review.awaitingApproval)))
    ) {
      throw createError.conflict('The plan changed. Reopen it before deciding.');
    }
    const [saved] = await db.query<{ id: string; review: unknown }>(UPDATE_WORK_PLAN_REVIEW_SQL, [
      JSON.stringify({
        agiWorkPlan: review.steps,
        agiWorkPlanReview: review,
        agiWorkPlanDeclined: review.declined,
      }),
      messageId,
      conversationId,
      JSON.stringify(expected),
    ]);
    if (!saved) throw createError.conflict('The saved plan changed. Reopen it before deciding.');
    return NextResponse.json({ id: saved.id, review: saved.review });
  }

  if ('researchPlan' in patch) {
    const [cancelled] = await db.query<{ research: Record<string, unknown> }>(
      CANCEL_RESEARCH_PLAN_SQL,
      [messageId, conversationId, userId, organizationId, [...EXECUTOR_HELD_TASK_STATES]],
    );
    if (cancelled) return NextResponse.json({ research: cancelled.research });
    const [standing] = await db.query<{ research: Record<string, unknown>; cancelled: boolean }>(
      `select metadata -> 'research' as research,
              metadata ? '${RESEARCH_PLAN_CANCELLED_METADATA_KEY}' as cancelled
         from web_messages
        where id = $1 and conversation_id = $2 and deleted_at is null
        limit 1`,
      [messageId, conversationId],
    );
    if (standing?.cancelled) return NextResponse.json({ research: standing.research });
    const decidedElsewhere = createError.conflict(
      'This research plan was already started or replaced.',
    );
    decidedElsewhere.details = { reason: RESEARCH_PLAN_REPLACED_CODE };
    throw decidedElsewhere;
  }

  if ('fenceEdit' in patch) {
    const [message] = await db.query<{
      role: string;
      content: string;
      metadata: Record<string, unknown> | null;
      busy: boolean;
    }>(
      `select role, content, metadata,
              exists (
                select 1 from cloud_agent_runs
                where conversation_id = $2 and state != all($3::text[])
              ) as busy
         from web_messages
        where id = $1 and conversation_id = $2 and deleted_at is null
        limit 1`,
      [messageId, conversationId, [...TERMINAL_AGENT_TASK_STATES]],
    );
    if (!message) throw createError.notFound('Message not found');
    if (message.role !== 'assistant') {
      throw createError.validation('Only assistant writing blocks can be edited here.');
    }
    if (message.busy)
      throw createError.conflict('Wait for this response to finish before editing.');
    const content = applyAssistantFenceEdit(stripCitationMarkup(message.content), patch.fenceEdit);
    if (content === null) {
      throw createError.conflict('This block changed. Reopen the chat before saving your edit.');
    }
    if (content.length > MANAGED_CLOUD_CHAT_MAX_STORED_MESSAGE_LENGTH) {
      throw createError.validation('The edited message is too long.');
    }
    const [saved] = await retryLockConflict(() =>
      db.query<{ content: string; edit_revision: string }>(SAVE_ASSISTANT_CONTENT_EDIT_SQL, [
        content,
        messageId,
        conversationId,
        message.content,
        crypto.randomUUID(),
      ]),
    );
    if (!saved) {
      throw createError.conflict('This block changed while saving. Reopen the chat and try again.');
    }
    scheduleArtifactIndexing({
      db,
      userId,
      conversationId,
      messageId,
      content: saved.content,
      ...(message.metadata?.['artifactDerivation'] === EXPLICIT_ARTIFACT_DERIVATION_POLICY
        ? { artifactDerivation: EXPLICIT_ARTIFACT_DERIVATION_POLICY }
        : {}),
    });
    return NextResponse.json({
      ok: true,
      content: stripCitationMarkup(saved.content),
      editRevision: saved.edit_revision,
    });
  }

  if ('videoStartFailure' in patch) {
    const projection = await failUnboundVideoGenerationTranscript({
      db,
      userId,
      conversationId,
      assistantMessageId: messageId,
      publicError: patch.videoStartFailure.publicError,
    });
    if (projection.disposition === 'not_found') {
      throw createError.notFound('Video placeholder not found');
    }
    return NextResponse.json({
      ok: true,
      applied: projection.disposition === 'updated',
      message: projection.message,
    });
  }

  const [row] = await db.query<{ metadata: Record<string, unknown> | null }>(
    'select metadata from web_messages where id = $1 and conversation_id = $2 and deleted_at is null limit 1',
    [messageId, conversationId],
  );

  if (!row) {
    throw createError.notFound('Message not found');
  }

  const count = await db.execute(
    `update web_messages
        set metadata = ${mergeJsonbObjectSql('metadata', '$1::jsonb')}
      where id = $2 and conversation_id = $3 and deleted_at is null`,
    [JSON.stringify(patch), messageId, conversationId],
  );

  if (count < 1) {
    throw createError.notFound('Message not found');
  }

  return NextResponse.json({ ok: true });
}

async function handleDeleteMessage(request: NextRequest, context: RouteContext) {
  const { db, userId, organizationId } = await getUserScopedDb(request);

  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const rateLimitResponse = await withRateLimit(request, 'chat-message');
  if (rateLimitResponse) return rateLimitResponse;

  const params = await context.params;
  const conversationId = requireConversationRouteId(params.id);
  const messageId = requireMessageRouteId(params.messageId);

  const [conv] = await db.query<{ id: string }>(
    `select id
       from web_conversations
      where id = $1
        and user_id = $2
        and organization_id is not distinct from $3
        and deleted_at is null
      limit 1`,
    [conversationId, userId, organizationId],
  );

  if (!conv) {
    throw createError.notFound('Conversation not found');
  }

  const removeSubtree = wantsSubtreeDelete(new URL(request.url));

  // One transaction for both modes, because every branch of this route has to
  // hand the children somewhere and move the reader off a row that is about to
  // stop existing. `parent_id` is NO ACTION, so a delete that skipped either
  // step would fail on the foreign key rather than orphan a turn quietly.
  const threadScope = { conversationId, userId, organizationId };

  // The leaf this transaction moved the reader to is returned rather than left
  // for the caller to re-derive: a client holding one page of a long conversation
  // cannot see the sibling the walk below lands on. A leaf left alone is not
  // returned, because it can be the version another tab or device is reading.
  const removeMessage = async (tx: typeof db) => {
    const readerLeafId = await lockConversationThread(tx, threadScope);
    await closeGapsLeftByDeletes(tx, conversationId);

    const [target] = await tx.query<{ id: string; parent_id: string | null }>(
      'select id, parent_id from web_messages where id = $1 and conversation_id = $2 and deleted_at is null limit 1',
      [messageId, conversationId],
    );

    if (!target) {
      throw createError.notFound('Message not found');
    }

    const wasInLine = await lineNeedsRecording(tx, conversationId, readerLeafId);
    let movedLeafId: string | null | undefined;
    if (removeSubtree) {
      const doomed = await collectSubtree(tx, conversationId, messageId);
      if (readerLeafId !== null && doomed.includes(readerLeafId)) {
        movedLeafId = await resolveSurvivingLeaf(tx, conversationId, messageId, target.parent_id);
        await setActiveLeaf(tx, threadScope, movedLeafId);
      }
      await markAnswerDeleted(tx, conversationId, messageId);
      await deleteMessages(tx, conversationId, doomed, threadScope);
    } else {
      movedLeafId = await detachMessage(tx, threadScope, target, readerLeafId);
      await deleteMessages(tx, conversationId, [messageId], threadScope);
    }
    if (wasInLine) await recordLine(tx, threadScope);
    return movedLeafId;
  };
  const activeLeafMessageId = await retryLockConflict(() => db.transaction(removeMessage));

  return NextResponse.json({ success: true, activeLeafMessageId });
}

export const PATCH = withCorsRoute(withErrorHandler(handlePatchMessage));
export const DELETE = withCorsRoute(withErrorHandler(handleDeleteMessage));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
