import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  mocks,
  ID,
  context,
  conversationRow,
  request,
} from '@/app/api/support/conversations/__tests__/route-test-setup';

import { POST as feedbackRoute } from '../../../[conversationId]/feedback/route';
import { SupportConversationError } from '@/lib/support/conversation/errors';

describe('support conversation feedback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOptionalAuthUser.mockResolvedValue(null);
    mocks.requireCsrfToken.mockResolvedValue(null);
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.ownerKeyFromAccessToken.mockResolvedValue(null);
    mocks.requireOwnedConversation.mockResolvedValue(conversationRow());
  });

  it('records feedback only for the owner and in the stored shape', async () => {
    const ok = await feedbackRoute(
      request(`/api/support/conversations/${ID}/feedback`, {
        method: 'POST',
        body: { kind: 'answer', messageSeq: 2, helpful: false, comment: 'Wrong plan' },
      }),
      context,
    );
    expect(ok.status).toBe(200);
    expect(mocks.recordFeedback).toHaveBeenCalledWith(expect.anything(), {
      conversationId: ID,
      feedback: { kind: 'answer', messageSeq: 2, helpful: false, comment: 'Wrong plan' },
    });

    const malformed = await feedbackRoute(
      request(`/api/support/conversations/${ID}/feedback`, {
        method: 'POST',
        body: { kind: 'csat', rating: 9 },
      }),
      context,
    );
    expect(malformed.status).toBe(400);

    mocks.requireOwnedConversation.mockRejectedValue(
      new SupportConversationError('conversation_not_found', 'Support conversation not found'),
    );
    const stranger = await feedbackRoute(
      request(`/api/support/conversations/${ID}/feedback`, {
        method: 'POST',
        body: { kind: 'resolution', helpful: true },
      }),
      context,
    );
    expect(stranger.status).toBe(404);
    expect(mocks.recordFeedback).toHaveBeenCalledTimes(1);
  });
});
