export function mailScopeConversationId(input: {
  conversationId: string | null;
  keptOnDevice: boolean;
  savedOnServer: boolean;
}): string | null {
  return input.keptOnDevice || !input.savedOnServer ? null : input.conversationId;
}
