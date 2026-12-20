import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  mocks,
  ID,
  ANON,
  context,
  conversationRow,
  request,
} from '@/app/api/support/conversations/__tests__/route-test-setup';

import { POST as claimRoute } from '../route';

describe('support conversation claim', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOptionalAuthUser.mockResolvedValue(null);
    mocks.requireCsrfToken.mockResolvedValue(null);
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.ownerKeyFromAccessToken.mockResolvedValue(null);
    mocks.requireOwnedConversation.mockResolvedValue(conversationRow());
  });
  it('claims one conversation on request and retires the cookie when none are left', async () => {
    mocks.getOptionalAuthUser.mockResolvedValue({ userId: 'user_alice' });
    mocks.requireOwnedConversation.mockResolvedValue(
      conversationRow({ owner_session_key: 'user_alice', owner_user_id: 'user_alice' }),
    );
    const claimed = await claimRoute(
      request(`/api/support/conversations/${ID}/claim`, {
        method: 'POST',
        cookie: `__Host-anon-session-id=${ANON}`,
      }),
      context,
    );
    expect(claimed.status).toBe(200);
    expect(mocks.claimAnonymousConversation).toHaveBeenCalledWith(expect.anything(), {
      conversationId: ID,
      anonymousSessionKey: ANON,
      userId: 'user_alice',
    });
    expect(claimed.headers.get('set-cookie')).toMatch(/^__Host-anon-session-id=; .*Max-Age=0/);

    mocks.claimAnonymousConversation.mockResolvedValue(null);
    const notMine = await claimRoute(
      request(`/api/support/conversations/${ID}/claim`, {
        method: 'POST',
        cookie: `__Host-anon-session-id=${ANON}`,
      }),
      context,
    );
    expect(notMine.status).toBe(404);
  });
  it('refuses a claim from a signed-out caller or without CSRF', async () => {
    const signedOut = await claimRoute(
      request(`/api/support/conversations/${ID}/claim`, { method: 'POST' }),
      context,
    );
    expect(signedOut.status).toBe(404);
    mocks.getOptionalAuthUser.mockResolvedValue({ userId: 'user_alice' });
    mocks.requireCsrfToken.mockResolvedValue(new Response('csrf', { status: 403 }));
    const noCsrf = await claimRoute(
      request(`/api/support/conversations/${ID}/claim`, { method: 'POST' }),
      context,
    );
    expect(noCsrf.status).toBe(403);
    expect(mocks.claimAnonymousConversation).not.toHaveBeenCalled();
  });
});
