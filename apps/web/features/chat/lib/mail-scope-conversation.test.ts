import { describe, expect, it } from 'vitest';
import { mailScopeConversationId } from './mail-scope-conversation';

describe('the conversation the mail capability is read for', () => {
  const chat = { conversationId: 'conversation-1', keptOnDevice: false, savedOnServer: true };

  it('is the saved chat', () => {
    expect(mailScopeConversationId(chat)).toBe('conversation-1');
  });

  it('is none for a first send, whose placeholder id the server has never seen', () => {
    expect(mailScopeConversationId({ ...chat, savedOnServer: false })).toBeNull();
  });

  it('is none for a chat that stays on this device', () => {
    expect(mailScopeConversationId({ ...chat, keptOnDevice: true })).toBeNull();
  });

  it('is none without a chat', () => {
    expect(mailScopeConversationId({ ...chat, conversationId: null })).toBeNull();
  });
});
