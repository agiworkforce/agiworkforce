import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mocks, ID, ANON, conversationRow, request, json } from './route-test-setup';

import { GET as listRoute, POST as createRoute } from '../route';
import { GET as claimableRoute } from '../claimable/route';

describe('support conversations list and start', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOptionalAuthUser.mockResolvedValue(null);
    mocks.requireCsrfToken.mockResolvedValue(null);
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.ownerKeyFromAccessToken.mockResolvedValue(null);
    mocks.requireOwnedConversation.mockResolvedValue(conversationRow());
  });

  it('never claims or lists by the anonymous cookie once signed in', async () => {
    mocks.getOptionalAuthUser.mockResolvedValue({ userId: 'user_alice' });
    const response = await listRoute(
      request('/api/support/conversations', { cookie: `__Host-anon-session-id=${ANON}` }),
    );
    expect(response.status).toBe(200);
    expect(mocks.claimAnonymousConversation).not.toHaveBeenCalled();
    expect(mocks.listOwnedConversations).toHaveBeenCalledWith(
      expect.anything(),
      'user_alice',
      expect.anything(),
    );
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it("offers this browser's signed-out conversations only to a signed-in customer", async () => {
    const signedOut = await claimableRoute(
      request('/api/support/conversations/claimable', { cookie: `__Host-anon-session-id=${ANON}` }),
    );
    expect(await json(signedOut)).toEqual({ conversations: [] });
    expect(mocks.listClaimableConversations).not.toHaveBeenCalled();

    mocks.getOptionalAuthUser.mockResolvedValue({ userId: 'user_alice' });
    mocks.listClaimableConversations.mockResolvedValue([
      { ...conversationRow(), last_message_author: 'user', last_message_body: 'hi' },
    ]);
    const signedIn = await claimableRoute(
      request('/api/support/conversations/claimable', { cookie: `__Host-anon-session-id=${ANON}` }),
    );
    expect(mocks.listClaimableConversations).toHaveBeenCalledWith(expect.anything(), ANON);
    expect((await json(signedIn))['conversations']).toHaveLength(1);
  });

  it('lists a signed-out visitor by the anonymous cookie', async () => {
    await listRoute(
      request('/api/support/conversations', { cookie: `__Host-anon-session-id=${ANON}` }),
    );
    expect(mocks.listOwnedConversations).toHaveBeenCalledWith(
      expect.anything(),
      ANON,
      expect.anything(),
    );
  });

  it('refuses a forged cursor as a validation error', async () => {
    const response = await listRoute(request('/api/support/conversations?cursor=not-a-cursor'));
    expect(response.status).toBe(400);
    expect((await json(response))['error']).toMatchObject({
      details: { reason: 'invalid_cursor' },
    });
  });

  it('does not let an access link list conversations', async () => {
    mocks.ownerKeyFromAccessToken.mockResolvedValue('anon-owner');
    await listRoute(
      request('/api/support/conversations', { headers: { 'x-support-access': 'token' } }),
    );
    expect(mocks.ownerKeyFromAccessToken).not.toHaveBeenCalled();
  });

  it('starts a conversation idempotently and passes the owner, never a client-supplied one', async () => {
    mocks.createConversation.mockResolvedValue({ conversationId: ID, replayed: true });
    const response = await createRoute(
      request('/api/support/conversations', {
        method: 'POST',
        body: { clientConversationId: 'conv-0001', surface: 'app', ownerSessionKey: 'x' },
        cookie: `__Host-anon-session-id=${ANON}`,
      }),
    );
    expect(response.status).toBe(400);

    const ok = await createRoute(
      request('/api/support/conversations', {
        method: 'POST',
        body: { clientConversationId: 'conv-0001', surface: 'app', pagePath: '/help' },
        cookie: `__Host-anon-session-id=${ANON}`,
      }),
    );
    expect(ok.status).toBe(200);
    expect(await json(ok)).toMatchObject({ replayed: true, send: null });
    expect(mocks.createConversation).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ ownerSessionKey: ANON, ownerUserId: null }),
    );
  });
});
