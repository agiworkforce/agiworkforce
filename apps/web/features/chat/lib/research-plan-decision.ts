import {
  managedCloudMessagePath,
  ResearchPlanDecisionReplySchema,
  type ResearchPlanDecisionPatch,
} from '@agiworkforce/cloud-contracts';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { readChatMutationError } from './chatMutationError';
import type { MessageResearchState } from '@shared/stores/web-chat-store';

/**
 * The plans this page asked for, by message, with the chat they stand in. Only these start by
 * themselves: a plan read back after a reload or in another tab waits for the person, who may have
 * refused it or left it long ago.
 */
const askedHere = new Map<string, string>();

export function noteResearchPlanAsked(messageId: string, conversationId: string): void {
  askedHere.set(messageId, conversationId);
}

export function isResearchPlanAskedHere(messageId: string | null | undefined): boolean {
  return typeof messageId === 'string' && askedHere.has(messageId);
}

export function forgetResearchPlanAsked(messageId: string): void {
  askedHere.delete(messageId);
}

/** The page went to another chat; coming back reads these plans again. */
export function forgetResearchPlansOf(conversationId: string): void {
  for (const [messageId, askedIn] of askedHere) {
    if (askedIn === conversationId) askedHere.delete(messageId);
  }
}

/** Cancels a plan where every tab and device reads it, and returns it as it stands there. */
export async function cancelSavedResearchPlan(input: {
  conversationId: string;
  messageId: string;
  authToken: string;
}): Promise<Partial<MessageResearchState>> {
  const response = await fetch(managedCloudMessagePath(input.conversationId, input.messageId), {
    method: 'PATCH',
    headers: await addCsrfHeaders({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${input.authToken}`,
    }),
    body: JSON.stringify({
      researchPlan: { decision: 'cancel' },
    } satisfies ResearchPlanDecisionPatch),
  });
  if (!response.ok) {
    throw Object.assign(new Error(await readChatMutationError(response, '')), {
      status: response.status,
    });
  }
  return ResearchPlanDecisionReplySchema.parse(await response.json())
    .research as Partial<MessageResearchState>;
}
