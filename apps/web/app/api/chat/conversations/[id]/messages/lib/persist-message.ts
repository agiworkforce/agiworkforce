import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { getProviderOffering } from '@agiworkforce/types';
import { EXPLICIT_ARTIFACT_DERIVATION_POLICY } from '@agiworkforce/artifacts';
import { readPersistedAttachments } from '@agiworkforce/cloud-contracts';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { normalizeMessageMetadata, type ChatMessageRow } from '@/lib/server/neon-chat';
import { assertFreeDailyAllowance } from '@/lib/services/tier-unit-quota-service';
import { TEMPORARY_CHAT_NOT_SAVED } from '@/lib/temporary-chat-policy';
import { scheduleArtifactIndexing } from './index-artifacts';
import { scheduleConversationTitleGeneration } from './generate-title';
import { serverProvisionalTitle } from '@agiworkforce/cloud-contracts';
import { resolveSavedMessageSourceUrls } from './resolve-source-urls';
import { refuseEditedAssistantOverwrite } from '@/lib/server/assistant-content-edits';
import { retryLockConflict } from '@/lib/server/lock-conflict-retry';
import {
  recordStoppedRunAssistantTurn,
  referencedCloudAgentRunId,
} from '@/app/api/llm/v1/chat/completions/lib/stopped-run-turn';
import {
  assertParentInConversation,
  conversationReadsInLine,
  deleteMessages,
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
  spliceMessageChildren,
  stampLinearParents,
  storedMessage,
  type ThreadScope,
} from './message-thread';

export interface PersistConversationMessageInput {
  id?: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  model?: string;
  metadata?: unknown;
  parentId?: string | null;
  replacesMessageIds?: readonly string[];
}

async function removeReplacedMessages(
  tx: DatabaseAdapter,
  scope: ThreadScope,
  replacedIds: readonly string[],
  leafMessageId: string | null,
): Promise<string | null> {
  let leafId = leafMessageId;
  for (const messageId of replacedIds) {
    const [target] = await tx.query<{ id: string; parent_id: string | null }>(
      'select id, parent_id from web_messages where id = $1 and conversation_id = $2 and deleted_at is null limit 1',
      [messageId, scope.conversationId],
    );
    if (!target) continue;
    await spliceMessageChildren(tx, scope.conversationId, target.id, target.parent_id);
    if (leafId === target.id) {
      leafId = target.parent_id;
      await setActiveLeaf(tx, scope, leafId);
    }
    await deleteMessages(tx, scope.conversationId, [target.id], scope);
  }
  return leafId;
}

async function markConversationActivated(
  db: DatabaseAdapter,
  scope: ThreadScope,
): Promise<boolean> {
  const updated = await db.execute(
    `update web_conversations
        set activated_at = now()
      where id = $1
        and user_id = $2
        and organization_id is not distinct from $3
        and activated_at is null`,
    [scope.conversationId, scope.userId, scope.organizationId],
  );
  return updated > 0;
}

export async function persistConversationMessage(input: {
  db: DatabaseAdapter;
  scope: ThreadScope;
  message: PersistConversationMessageInput;
}): Promise<ChatMessageRow> {
  const { db, scope, message: requestedMessage } = input;
  const [conversation] = await db.query<{
    id: string;
    model: string | null;
    active_leaf_message_id: string | null;
    is_temporary: boolean;
    has_thread_parents: boolean;
  }>(
    `select id, model, active_leaf_message_id, is_temporary, ${HAS_THREAD_PARENTS_SQL}
       from web_conversations
      where id = $1
        and user_id = $2
        and organization_id is not distinct from $3
        and deleted_at is null
      limit 1`,
    [scope.conversationId, scope.userId, scope.organizationId],
  );

  if (!conversation) throw createError.notFound('Conversation not found');
  if (conversation.is_temporary) throw createError.conflict(TEMPORARY_CHAT_NOT_SAVED);

  await assertFreeDailyAllowance({
    db,
    userId: scope.userId,
    requested: { message_writes: 1 },
  });

  const storedMetadata = await resolveSavedMessageSourceUrls(
    normalizeMessageMetadata(requestedMessage.metadata) ?? {},
  );
  const insertParams = (parent: string | null): unknown[] => [
    requestedMessage.id ?? null,
    scope.conversationId,
    requestedMessage.role,
    requestedMessage.content.trim(),
    requestedMessage.role === 'assistant' ? (requestedMessage.model ?? null) : null,
    JSON.stringify(storedMetadata),
    parent,
  ];

  const replacedIds = (requestedMessage.replacesMessageIds ?? []).filter(
    (id) => id !== requestedMessage.id,
  );

  let persisted: ChatMessageRow;
  try {
    persisted = await retryLockConflict(async () => {
      if (
        replacedIds.length === 0 &&
        requestedMessage.parentId === undefined &&
        conversation.active_leaf_message_id === null &&
        !conversation.has_thread_parents
      ) {
        const [inLine] = await db.query<ChatMessageRow>(INSERT_UNBRANCHED_MESSAGE_SQL, [
          ...insertParams(null),
          scope.userId,
          scope.organizationId,
          0,
        ]);
        if (inLine) return inLine;
      }
      // No row also when the chat was given versions since it was read above.
      return db.transaction(async (tx) => {
        const lockedLeafMessageId = await lockConversationThread(tx, scope);
        if (requestedMessage.parentId !== undefined && requestedMessage.parentId !== null) {
          await assertParentInConversation(tx, scope.conversationId, requestedMessage.parentId);
        }
        const lineEndId =
          requestedMessage.role === 'user' && requestedMessage.parentId === undefined
            ? await resolveShownEnd(tx, scope.conversationId, lockedLeafMessageId)
            : lockedLeafMessageId === null &&
                (await conversationReadsInLine(tx, scope.conversationId))
              ? await stampLinearParents(tx, scope.conversationId)
              : lockedLeafMessageId;
        const leafMessageId = await removeReplacedMessages(tx, scope, replacedIds, lineEndId);

        const continuesFromId =
          requestedMessage.parentId === undefined
            ? await resolveThreadEnd(tx, scope.conversationId, leafMessageId)
            : leafMessageId;

        // A question is saved again to be answered again, and its answer hangs from the
        // end of the path, so only another role leaves the end alone.
        const stored = await storedMessage(tx, scope.conversationId, requestedMessage.id);
        const [inserted] = await tx.query<ChatMessageRow>(
          INSERT_MESSAGE_SQL,
          insertParams(resolveParentId(requestedMessage.parentId, continuesFromId)),
        );
        if (!inserted) {
          await refuseEditedAssistantOverwrite({
            db: tx,
            ...scope,
            messageId: requestedMessage.id,
          });
          throw createError.validation('Message id belongs to another conversation');
        }

        const endId = await endAfterSave(
          tx,
          scope.conversationId,
          continuesFromId,
          inserted.id,
          stored === 'live' && requestedMessage.role === 'user' ? 'none' : stored,
        );
        if (endId !== lockedLeafMessageId) await setActiveLeaf(tx, scope, endId);
        return inserted;
      });
    });
  } catch (error) {
    if (isHttpError(error)) throw error;
    logger.error({ error }, 'Failed to save message');
    throw createError.internal('Failed to save message');
  }

  if (requestedMessage.role === 'assistant') {
    scheduleArtifactIndexing({
      db,
      userId: scope.userId,
      conversationId: scope.conversationId,
      messageId: persisted.id,
      content: persisted.content,
      ...(storedMetadata['artifactDerivation'] === EXPLICIT_ARTIFACT_DERIVATION_POLICY
        ? { artifactDerivation: EXPLICIT_ARTIFACT_DERIVATION_POLICY }
        : {}),
    });

    const referencedRunId = referencedCloudAgentRunId(storedMetadata);
    if (referencedRunId && !('finishReason' in storedMetadata)) {
      await recordStoppedRunAssistantTurn({
        userId: scope.userId,
        organizationId: scope.organizationId,
        runId: referencedRunId,
        messageId: persisted.id,
      });
    }
  }

  if (requestedMessage.role === 'user') {
    if (await markConversationActivated(db, scope)) {
      const truncatedTitle = serverProvisionalTitle(requestedMessage.content);
      // A conversation whose turns arrived through the sync push or a bulk copy
      // is first activated here by a regenerate or an edit, which may re-send
      // its only question under the same id; its title was set with its first
      // question and only the person changes it after that. A first question is
      // always stored before its answer, so an existing answer means it is not one.
      // An agent's home thread is named for the agent and never titled from a message.
      const titled = await db.execute(
        `update web_conversations
            set title = $1, updated_at = now()
          where id = $2
            and user_id = $3
            and organization_id is not distinct from $4
            and not exists (
              select 1
                from web_messages earlier
               where earlier.conversation_id = $2
                 and earlier.role = 'user'
                 and earlier.id <> $5
            )
            and not exists (
              select 1
                from web_messages answered
               where answered.conversation_id = $2
                 and answered.role = 'assistant'
            )
            and not exists (
              select 1
                from user_agent_threads home
               where home.conversation_id = $2
            )`,
        [truncatedTitle, scope.conversationId, scope.userId, scope.organizationId, persisted.id],
      );

      if (titled > 0 && !getProviderOffering(conversation.model ?? '')) {
        scheduleConversationTitleGeneration({
          db,
          conversationId: scope.conversationId,
          userId: scope.userId,
          organizationId: scope.organizationId,
          content: requestedMessage.content,
          attachmentNames: (readPersistedAttachments(storedMetadata['attachments']) ?? []).map(
            (attachment) => attachment.name,
          ),
          expectedCurrentTitle: truncatedTitle,
        });
      }
    }
  }

  return persisted;
}
