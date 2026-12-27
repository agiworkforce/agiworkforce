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
  answerStaysInLine,
  assertParentInConversation,
  conversationReadsInLine,
  deleteMessages,
  detachMessage,
  endAfterSave,
  HAS_THREAD_PARENTS_SQL,
  INSERT_MESSAGE_SQL,
  INSERT_UNBRANCHED_MESSAGE_SQL,
  isHttpError,
  lockConversationThread,
  messageExists,
  resolveContinuedParent,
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
  /** `parentId` is the last message the page shows, and not a place the person chose, as an edit does. */
  continues?: boolean;
  replacesMessageIds?: readonly string[];
}

/** `inserted` is false for a message the chat held already, whoever saved it. */
export type SavedMessageRow = ChatMessageRow & { inserted?: boolean };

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

/**
 * Takes a question back that was saved for a turn that never began, so it does not stay in the
 * chat unanswered. One that something hangs from by now is left. Says whether it is gone.
 */
export async function withdrawConversationQuestion(input: {
  db: DatabaseAdapter;
  scope: ThreadScope;
  messageId: string;
}): Promise<boolean> {
  const { db, scope, messageId } = input;
  try {
    return await retryLockConflict(() =>
      db.transaction(async (tx) => {
        const leafMessageId = await lockConversationThread(tx, scope);
        const [question] = await tx.query<{ id: string; parent_id: string | null }>(
          `select id, parent_id
             from web_messages as question
            where id = $1
              and conversation_id = $2
              and role = 'user'
              and deleted_at is null
              and not exists (
                select 1
                  from web_messages as reply
                 where reply.parent_id = question.id
                   and reply.deleted_at is null
              )`,
          [messageId, scope.conversationId],
        );
        if (!question) return false;
        await detachMessage(tx, scope, question, leafMessageId);
        await deleteMessages(tx, scope.conversationId, [question.id], scope);
        return true;
      }),
    );
  } catch (error) {
    logger.error(
      { error, conversationId: scope.conversationId },
      'A question whose turn was refused could not be taken out of its chat',
    );
    return false;
  }
}

export async function persistConversationMessage(input: {
  db: DatabaseAdapter;
  scope: ThreadScope;
  message: PersistConversationMessageInput;
}): Promise<SavedMessageRow> {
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

  // A chat without versions names no parents. What comes at its end stays that way; an answer
  // that comes later than another message gives the chat its parents, to stand in its place.
  const staysInLine = async (): Promise<boolean> => {
    const { id, role, parentId, continues } = requestedMessage;
    if (
      replacedIds.length > 0 ||
      conversation.active_leaf_message_id !== null ||
      conversation.has_thread_parents
    ) {
      return false;
    }
    if (parentId === undefined || (continues === true && parentId !== null)) return true;
    return (
      role === 'assistant' &&
      id !== undefined &&
      parentId !== null &&
      (await messageExists(db, scope.conversationId, parentId)) &&
      (await answerStaysInLine(db, scope.conversationId, parentId, id))
    );
  };

  let persisted: SavedMessageRow;
  try {
    persisted = await retryLockConflict(async () => {
      if (await staysInLine()) {
        const [inLine] = await db.query<SavedMessageRow>(INSERT_UNBRANCHED_MESSAGE_SQL, [
          ...insertParams(null),
          scope.userId,
          scope.organizationId,
        ]);
        if (inLine) return inLine;
      }
      // No row also when the chat was given versions since it was read above.
      return db.transaction(async (tx) => {
        const lockedLeafMessageId = await lockConversationThread(tx, scope);
        let parentId = requestedMessage.parentId;
        if (typeof parentId === 'string') {
          if (requestedMessage.continues) {
            parentId = await resolveContinuedParent(
              tx,
              scope.conversationId,
              lockedLeafMessageId,
              parentId,
            );
          } else {
            await assertParentInConversation(tx, scope.conversationId, parentId);
          }
        }
        const lineEndId =
          requestedMessage.role === 'user' && parentId === undefined
            ? await resolveShownEnd(tx, scope.conversationId, lockedLeafMessageId)
            : lockedLeafMessageId === null &&
                (await conversationReadsInLine(tx, scope.conversationId))
              ? await stampLinearParents(tx, scope.conversationId)
              : lockedLeafMessageId;
        const leafMessageId = await removeReplacedMessages(tx, scope, replacedIds, lineEndId);

        const continuesFromId =
          parentId === undefined
            ? await resolveThreadEnd(tx, scope.conversationId, leafMessageId)
            : leafMessageId;

        // A question is saved again to be answered again, and its answer hangs from the
        // end of the path, so only another role leaves the end alone.
        const stored = await storedMessage(tx, scope.conversationId, requestedMessage.id);
        const [inserted] = await tx.query<SavedMessageRow>(
          INSERT_MESSAGE_SQL,
          insertParams(resolveParentId(parentId, continuesFromId)),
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
