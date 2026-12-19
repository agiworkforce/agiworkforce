import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  mocks,
  ID,
  context,
  conversationRow,
  STORED,
  request,
  json,
} from '@/app/api/support/conversations/__tests__/route-test-setup';

import { GET as threadRoute } from '../../[conversationId]/route';
import { SupportConversationError } from '@/lib/support/conversation/errors';

describe('support conversation thread', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOptionalAuthUser.mockResolvedValue(null);
    mocks.requireCsrfToken.mockResolvedValue(null);
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.ownerKeyFromAccessToken.mockResolvedValue(null);
    mocks.requireOwnedConversation.mockResolvedValue(conversationRow());
  });

  it('answers 404 for a malformed id and for a conversation the caller does not own', async () => {
    const malformed = await threadRoute(request('/api/support/conversations/nope'), {
      params: Promise.resolve({ conversationId: 'nope' }),
    });
    expect(malformed.status).toBe(404);

    mocks.requireOwnedConversation.mockRejectedValue(
      new SupportConversationError('conversation_not_found', 'Support conversation not found'),
    );
    const stranger = await threadRoute(request(`/api/support/conversations/${ID}`), context);
    expect(stranger.status).toBe(404);
    const body = await json(stranger);
    expect(body['error']).not.toHaveProperty('details');
    expect(mocks.expireStaleAssistantTurn).not.toHaveBeenCalled();
  });

  it('acts for the conversation owner through an emailed access link, never re-keying it', async () => {
    const owner = 'anon-99999999-9999-4999-8999-999999999999';
    mocks.ownerKeyFromAccessToken.mockResolvedValue(owner);
    mocks.requireOwnedConversation.mockResolvedValue(conversationRow({ owner_session_key: owner }));
    const response = await threadRoute(
      request(`/api/support/conversations/${ID}`, { headers: { 'x-support-access': 'token' } }),
      context,
    );
    expect(response.status).toBe(200);
    expect(mocks.requireOwnedConversation).toHaveBeenCalledWith(owner, ID);
    expect(mocks.claimAnonymousConversation).not.toHaveBeenCalled();
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('expires a stale turn before reading, and pages the thread after the cursor', async () => {
    mocks.listMessageRows.mockResolvedValue([
      {
        ...STORED,
        seq: 2,
        author: 'user',
        kind: 'message',
        event_type: null,
        author_user_id: null,
        author_display_name: null,
        client_message_id: 'c-2',
        payload: {},
        created_at: STORED.createdAt,
      },
      {
        ...STORED,
        seq: 3,
        author: 'ai',
        kind: 'message',
        event_type: null,
        author_user_id: null,
        author_display_name: null,
        client_message_id: null,
        payload: {},
        created_at: STORED.createdAt,
      },
    ]);
    // A fresh poll does not write: no expiry when no lease is past its bound.
    await threadRoute(request(`/api/support/conversations/${ID}?after=1&limit=1`), context);
    expect(mocks.expireStaleAssistantTurn).not.toHaveBeenCalled();

    mocks.requireOwnedConversation.mockResolvedValue(
      conversationRow({ assistant_turn_stale: true }),
    );
    mocks.expireStaleAssistantTurn.mockResolvedValue(true);
    const response = await threadRoute(
      request(`/api/support/conversations/${ID}?after=1&limit=1`),
      context,
    );
    const body = await json(response);
    expect(mocks.expireStaleAssistantTurn).toHaveBeenCalledWith(expect.anything(), ID);
    expect(mocks.listMessageRows).toHaveBeenCalledWith(expect.anything(), ID, {
      after: 1,
      limit: 2,
    });
    expect(body).toMatchObject({ nextAfter: 2, hasMore: true });
  });
});
