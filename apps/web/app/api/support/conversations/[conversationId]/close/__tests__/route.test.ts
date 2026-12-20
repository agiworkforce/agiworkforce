import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  mocks,
  ID,
  ANON,
  context,
  conversationRow,
  STORED,
  request,
  json,
} from '@/app/api/support/conversations/__tests__/route-test-setup';

import { POST as closeRoute } from '../../../[conversationId]/close/route';

describe('support conversation close', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOptionalAuthUser.mockResolvedValue(null);
    mocks.requireCsrfToken.mockResolvedValue(null);
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.ownerKeyFromAccessToken.mockResolvedValue(null);
    mocks.requireOwnedConversation.mockResolvedValue(conversationRow());
  });

  it('closes the conversation through the service and returns its events', async () => {
    mocks.closeCustomerConversation.mockResolvedValue({
      conversation: conversationRow({ status: 'closed' }),
      events: [
        {
          seq: 4,
          createdAt: STORED.createdAt,
          body: 'You closed this conversation.',
          author: 'system',
          kind: 'event',
          eventType: 'conversation_closed',
          authorDisplayName: null,
          clientMessageId: null,
          payload: { by: 'customer' },
        },
      ],
    });
    const response = await closeRoute(
      request(`/api/support/conversations/${ID}/close`, {
        method: 'POST',
        body: { outcome: 'resolved' },
        cookie: `__Host-anon-session-id=${ANON}`,
      }),
      context,
    );
    expect(response.status).toBe(200);
    expect(await json(response)).toMatchObject({
      nextAfter: 4,
      conversation: { status: 'closed' },
    });
    expect(mocks.closeCustomerConversation).toHaveBeenCalledWith({
      conversationId: ID,
      ownerSessionKey: ANON,
      outcome: 'resolved',
    });
    const refused = await closeRoute(
      request(`/api/support/conversations/${ID}/close`, {
        method: 'POST',
        body: { outcome: 'spam' },
      }),
      context,
    );
    expect(refused.status).toBe(400);
  });
});
