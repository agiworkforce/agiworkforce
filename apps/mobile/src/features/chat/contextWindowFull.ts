import { conversationHoldsLocalOrByokTurn } from '@agiworkforce/artifacts';
import {
  ContextWindowFullDetailsSchema,
  MANAGED_CLOUD_MAX_DRAFT_LENGTH,
  type ContextWindowFullDetails,
} from '@agiworkforce/cloud-contracts';
import {
  chatContextUpgradeAvailable,
  getPlanChatContext,
  isContextWindowFullCode,
} from '@agiworkforce/types';
import type { ChatMessage } from '@/types/chat';
import { getMessageStreamErrorCode } from './utils/messageStreamError';

// Spec plan-context-window R2: one short clause, under one line at phone
// width (experience contract, principle 13); the buttons name what happens
// next. The card names no plan and shows no count, meter or reset time
// (D-2026-12-02-06): nothing resets.
export const CONTEXT_FULL_COPY = {
  full: 'This chat is full.',
  summaryFailed: "Couldn't summarize this chat.",
  localOrOwnKey: "Full. This chat can't be summarized.",
} as const;

export const CONTINUED_FROM_EARLIER_CHAT = 'Continued from an earlier chat';

export interface ContextWindowFullState {
  /** False for a temporary chat: New chat opens blank, with no summary or link. */
  continueWithSummary: boolean;
  showUpgrade: boolean;
  /**
   * The chat holds a Local or own-key message, which the server never
   * summarizes on a managed route (spec plan-context-window R3): New chat is
   * not offered and the card says why.
   */
  holdsLocalOrOwnKey?: true;
}

/**
 * Whether the thread holds a turn that stayed on the device or ran on the
 * person's own key. It reads the labels through the same shared function the
 * continuation route uses (privacy and provider mode, a model id on the
 * message or in its metadata, and the chat's own model), so New chat is not
 * offered for a chat the server would refuse.
 */
export function threadHoldsLocalOrOwnKeyMessages(
  thread: readonly ChatMessage[],
  conversationModel?: string | null,
): boolean {
  return conversationHoldsLocalOrByokTurn({
    conversationModel,
    messages: thread.map((message) => ({
      model: message.model,
      metadataModel: stringOrNull(message.metadata?.['model']),
      privacyMode: stringOrNull(message.metadata?.['privacyMode']),
      providerMode: stringOrNull(message.metadata?.['providerMode']),
    })),
  });
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/** `error.context_window` from a `context_window_full` refusal body, if well formed. */
export function contextWindowFullDetailsFromBody(
  body: Record<string, unknown> | undefined,
): ContextWindowFullDetails | undefined {
  const error = body?.['error'];
  if (!error || typeof error !== 'object') return undefined;
  const parsed = ContextWindowFullDetailsSchema.safeParse(
    (error as Record<string, unknown>)['context_window'],
  );
  return parsed.success ? parsed.data : undefined;
}

/** What a refused turn keeps on its row so the card can be drawn again later. */
export function contextWindowFullFailureDetails(error: {
  code: string | null;
  body?: Record<string, unknown> | undefined;
}): { contextWindow?: ContextWindowFullDetails } {
  if (!isContextWindowFullCode(error.code)) return {};
  const details = contextWindowFullDetailsFromBody(error.body);
  return details ? { contextWindow: details } : {};
}

function storedDetails(message: ChatMessage): ContextWindowFullDetails | undefined {
  const streamError = message.metadata?.['streamError'];
  if (!streamError || typeof streamError !== 'object') return undefined;
  const parsed = ContextWindowFullDetailsSchema.safeParse(
    (streamError as Record<string, unknown>)['contextWindow'],
  );
  return parsed.success ? parsed.data : undefined;
}

export function isContextWindowFullMessage(message: ChatMessage | undefined): boolean {
  return (
    message?.role === 'assistant' &&
    !message.isStreaming &&
    isContextWindowFullCode(getMessageStreamErrorCode(message))
  );
}

/**
 * The card is read from the thread's last row, not from the transient send
 * error, so it survives a dismissed banner, a reload and a restart: the chat
 * stays full until a turn succeeds. The server's own answer about the summary
 * and Upgrade wins; a row synced without it falls back to the same rules.
 */
export function contextWindowFullState(input: {
  latestMessage: ChatMessage | undefined;
  temporary: boolean;
  planTier: string | null | undefined;
  purchasesAvailable: boolean;
  /** {@link threadHoldsLocalOrOwnKeyMessages} over the thread the phone holds. */
  holdsLocalOrOwnKeyMessages: boolean;
}): ContextWindowFullState | null {
  const message = input.latestMessage;
  if (!message || !isContextWindowFullMessage(message)) return null;
  const stated = storedDetails(message);
  // A build that sells nothing shows no upgrade control (storePurchases.json).
  const showUpgrade =
    input.purchasesAvailable &&
    (stated?.show_upgrade_cta ?? chatContextUpgradeAvailable(input.planTier));
  // A temporary chat's New chat carries no summary, so it stays on offer.
  if (input.holdsLocalOrOwnKeyMessages && !input.temporary) {
    return { continueWithSummary: false, showUpgrade, holdsLocalOrOwnKey: true };
  }
  return {
    continueWithSummary: !input.temporary && (stated?.continue_with_summary ?? true),
    showUpgrade,
  };
}

export function contextWindowFullText(state: ContextWindowFullState): string {
  return state.holdsLocalOrOwnKey ? CONTEXT_FULL_COPY.localOrOwnKey : CONTEXT_FULL_COPY.full;
}

/**
 * The text the refused turn tried to send. It travels to the new chat as a
 * draft and is not sent; the server leaves it out of the summary.
 */
export function refusedTurnDraft(thread: readonly ChatMessage[]): string | undefined {
  const last = thread.at(-1);
  if (!isContextWindowFullMessage(last)) return undefined;
  const asked = thread.at(-2);
  if (asked?.role !== 'user') return undefined;
  const text = asked.content.trim();
  return text ? asked.content.slice(0, MANAGED_CLOUD_MAX_DRAFT_LENGTH) : undefined;
}

/**
 * A plan whose full chat is refused shows the card at its cap. The "getting
 * long" hint is measured against the model's window, which on such a plan is
 * larger than the cap, so it would never be right there.
 */
export function planRefusesFullChats(planTier: string | null | undefined): boolean {
  return getPlanChatContext(planTier).whenFull === 'new-chat';
}
