export interface StaleActiveConversationInput {
  displayedConversationId: string | null | undefined;
  activeConversationId: string | null | undefined;
  isStreaming: boolean;
  isLoading: boolean;
  isSending?: boolean;
}

export function isStaleActiveConversation(input: StaleActiveConversationInput): boolean {
  const { displayedConversationId, activeConversationId, isStreaming, isLoading, isSending } =
    input;
  if (isStreaming || isLoading || isSending) return false;
  if (displayedConversationId) return false;
  return Boolean(activeConversationId);
}

export interface ConversationRoutePendingInput {
  displayedConversationId: string | null | undefined;
  activeConversationId: string | null | undefined;
  displayedMessageCount: number;
  authLoaded: boolean;
  isConversationLoading: boolean;
}

export function isConversationRoutePending(input: ConversationRoutePendingInput): boolean {
  const {
    displayedConversationId,
    activeConversationId,
    displayedMessageCount,
    authLoaded,
    isConversationLoading,
  } = input;

  if (!displayedConversationId || displayedMessageCount > 0) return false;
  return !authLoaded || isConversationLoading || activeConversationId !== displayedConversationId;
}

export function isConversationListPending(input: {
  authLoaded: boolean;
  isConversationLoading: boolean;
  conversationCount: number;
}): boolean {
  return !input.authLoaded || (input.conversationCount === 0 && input.isConversationLoading);
}

export interface BareChatLeftInput {
  /** The conversation the address named on the previous render, if it named one. */
  previousUrlConversationId: string | null | undefined;
  /** The conversation the address names now. */
  urlConversationId: string | null | undefined;
  /** The conversation this page started in place, without a route change. */
  bareChatSessionId: string | null | undefined;
}

/**
 * A conversation started in place has its address adopted without a route change, and the page
 * keeps its id as `bareChatSessionId` too. When the address then leaves that conversation for the
 * new-chat route (a link, the command palette, a hand-off carrying a draft), nothing but the
 * page's own New chat button clears that id, and the old conversation stays on screen over the new
 * chat's composer. True when that has happened and the id should be released.
 */
export function isBareChatLeftByRoute(input: BareChatLeftInput): boolean {
  const { previousUrlConversationId, urlConversationId, bareChatSessionId } = input;
  if (!previousUrlConversationId || urlConversationId) return false;
  return bareChatSessionId === previousUrlConversationId;
}
