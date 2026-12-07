import { beforeEach, describe, expect, it } from 'vitest';
import { useChatStore, type Conversation } from '../web-chat-store';

const BASE: Conversation = {
  id: 'c2',
  title: 'Day three',
  createdAt: '2026-12-05T00:00:00.000Z',
  updatedAt: '2026-12-05T00:00:00.000Z',
};
const CONTINUED: Conversation = {
  ...BASE,
  continuedFrom: { conversationId: 'c1', title: 'Trip plan' },
  continuationSummary: 'The user is planning a trip.',
};

beforeEach(() => {
  useChatStore.setState({ conversations: [], activeConversationId: null });
});

describe('a continuation in the conversation store', () => {
  it('keeps its link and summary across a list refresh that does not carry them', () => {
    useChatStore.getState().addConversation(CONTINUED);
    useChatStore.getState().setConversations([{ ...BASE, title: 'Renamed' }]);
    expect(useChatStore.getState().conversations[0]).toMatchObject({
      title: 'Renamed',
      continuedFrom: CONTINUED.continuedFrom,
      continuationSummary: CONTINUED.continuationSummary,
    });
  });

  it('takes the single read when it says the original is gone', () => {
    useChatStore.getState().addConversation(CONTINUED);
    useChatStore
      .getState()
      .upsertConversation({ ...BASE, continuedFrom: { conversationId: null, title: null } });
    expect(useChatStore.getState().conversations[0]?.continuedFrom).toEqual({
      conversationId: null,
      title: null,
    });
    expect(useChatStore.getState().conversations[0]?.continuationSummary).toBe(
      CONTINUED.continuationSummary,
    );
  });
});
