'use client';

import { ManagedCloudCreateConversationResponseSchema } from '@agiworkforce/cloud-contracts';
import { shownWorkspace } from '@/features/workspaces/lib/workspace-admission';
import { apiErrorMessage } from '@/lib/client/api-error-message';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { toWebConversation } from '@/lib/hooks/useConversations';
import {
  selectConversationMessages,
  useChatStore,
  type Message,
} from '@shared/stores/web-chat-store';

/**
 * A chat that runs beside the one this window shows: a task sent from the
 * phone, or the side chat. Both send through the stream runtime the desktop
 * host keeps, into a conversation of their own.
 */

const TURN_FAILED = 'The chat stopped with an error.';

export interface NewDesktopConversation {
  model: string;
  temporary: boolean;
  title?: string;
}

/**
 * Rejects when the conversation was not made, with the server's reason when it
 * refused; the caller says what that stopped.
 */
export async function createDesktopConversation({
  model,
  temporary,
  title,
}: NewDesktopConversation): Promise<string> {
  const named = title?.trim();
  const response = await fetch('/api/chat/conversations', {
    method: 'POST',
    credentials: 'include',
    headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      ...(named ? { title: named } : {}),
      model,
      ...(temporary ? { isTemporary: true } : {}),
      shownWorkspace: shownWorkspace(),
    }),
  });
  if (!response.ok) {
    const body: unknown = response.status < 500 ? await response.json().catch(() => null) : null;
    throw new Error(apiErrorMessage(body, `HTTP ${response.status}`));
  }
  const created = ManagedCloudCreateConversationResponseSchema.parse(await response.json());
  const conversation = toWebConversation(created.conversation);
  useChatStore.getState().addConversation(conversation);
  return conversation.id;
}

export function finalAnswer(conversationId: string): Message | undefined {
  return selectConversationMessages(conversationId)(useChatStore.getState()).findLast(
    (row) => row.role === 'assistant',
  );
}

export function waitsOnAnswer(answer: Message | undefined): boolean {
  return (
    answer?.metadata?.tools?.some(
      (tool) => tool.status === 'awaiting_approval' || tool.status === 'awaiting_input',
    ) === true
  );
}

export function inFlight(conversationId: string, answer: Message | undefined): boolean {
  const state = useChatStore.getState();
  return (
    state.streamingConversationIds.includes(conversationId) ||
    state.loadingConversationIds.includes(conversationId) ||
    answer?.isStreaming === true
  );
}

export function turnFailure(answer: Message, planLimit: string): string {
  if (answer.metadata?.paywall) return answer.metadata.paywall.reason ?? planLimit;
  const entries = answer.metadata?.agentActivity?.entries ?? [];
  const error = entries.findLast((entry) => entry.kind === 'error' && entry.message.trim() !== '');
  return error?.kind === 'error' ? error.message : TURN_FAILED;
}
