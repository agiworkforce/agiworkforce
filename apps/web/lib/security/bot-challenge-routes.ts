export const BOT_CHALLENGE_ENFORCEMENT_ENV_VAR = 'AGI_BOT_CHALLENGE_ENFORCED';

export interface BotChallengedEndpoint {
  path: string;
  method: string;
}

export const BOT_CHALLENGED_ENDPOINTS = {
  supportAppeal: { path: '/api/support/appeal', method: 'POST' },
  supportRecovery: { path: '/api/support/recovery', method: 'POST' },
  supportConversationCreate: { path: '/api/support/conversations', method: 'POST' },
  supportConversationMessage: { path: '/api/support/conversations/*/messages', method: 'POST' },
  supportConversationEscalate: { path: '/api/support/conversations/*/escalate', method: 'POST' },
  guestChat: { path: '/api/llm/v1/chat/completions/guest', method: 'POST' },
} as const satisfies Record<string, BotChallengedEndpoint>;

export const BOT_CHALLENGED_ROUTES: BotChallengedEndpoint[] =
  Object.values(BOT_CHALLENGED_ENDPOINTS);
