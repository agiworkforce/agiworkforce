import type { ManagedCloudConversation } from '@agiworkforce/cloud-contracts';
import { providerForExecutionMode } from '@/src/features/chat/utils/conversationMode';
import type { ConversationSummary } from '@/types/chat';

export function normalizeManagedCloudConversationForMobile(
  conversation: ManagedCloudConversation,
): ConversationSummary {
  return {
    id: conversation.id,
    title: conversation.title,
    updatedAt: conversation.updatedAt,
    createdAt: conversation.createdAt,
    messageCount: 0,
    pinned: conversation.pinned,
    ...(conversation.model ? { model: conversation.model } : {}),
    ...(conversation.projectId ? { projectId: conversation.projectId } : {}),
    ...(conversation.organizationId !== undefined
      ? { organizationId: conversation.organizationId }
      : {}),
    ...(conversation.activeLeafMessageId !== undefined
      ? { activeLeafMessageId: conversation.activeLeafMessageId }
      : {}),
    ...(conversation.continuedFrom !== undefined
      ? { continuedFrom: conversation.continuedFrom }
      : {}),
    ...(conversation.continuationSummary !== undefined
      ? { continuationSummary: conversation.continuationSummary }
      : {}),
    provider: providerForExecutionMode('cloud'),
    executionMode: 'cloud',
    temporary: conversation.isTemporary,
  };
}
