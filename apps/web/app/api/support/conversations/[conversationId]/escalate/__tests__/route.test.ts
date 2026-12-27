import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  mocks,
  ID,
  STORED,
  context,
  conversationRow,
  request,
  json,
} from '@/app/api/support/conversations/__tests__/route-test-setup';

import { POST as escalateRoute } from '../../../[conversationId]/escalate/route';
import { SupportConversationError } from '@/lib/support/conversation/errors';

describe('support conversation escalation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOptionalAuthUser.mockResolvedValue(null);
    mocks.requireCsrfToken.mockResolvedValue(null);
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.ownerKeyFromAccessToken.mockResolvedValue(null);
    mocks.requireOwnedConversation.mockResolvedValue(conversationRow());
  });

  it('asks a signed-out customer for an email before opening a case', async () => {
    mocks.escalateConversation.mockRejectedValue(
      new SupportConversationError('contact_email_required', 'Leave an email address.'),
    );
    const response = await escalateRoute(
      request(`/api/support/conversations/${ID}/escalate`, {
        method: 'POST',
        body: { reason: 'user_requested' },
      }),
      context,
    );
    expect(response.status).toBe(400);
    expect((await json(response))['error']).toMatchObject({
      details: { reason: 'contact_email_required' },
    });
  });

  it('refuses an escalation reason a customer may not assert', async () => {
    const response = await escalateRoute(
      request(`/api/support/conversations/${ID}/escalate`, {
        method: 'POST',
        body: { reason: 'refund_review' },
      }),
      context,
    );
    expect(response.status).toBe(400);
    expect(mocks.escalateConversation).not.toHaveBeenCalled();
  });

  it('passes on the id of the words added and answers with the message they became', async () => {
    const message = { ...STORED, seq: 2, body: 'It broke.', clientMessageId: 'ask-00000001' };
    mocks.escalateConversation.mockResolvedValue({
      conversation: conversationRow({
        ticket_id: 'ticket-1',
        ticket_status: 'open',
        ticket_category: 'other',
        ticket_waiting_on: 'support',
        ticket_created_at: '2026-12-13T10:00:00.000Z',
      }),
      commitment: null,
      message,
      events: [],
      alreadyOpen: true,
    });
    const response = await escalateRoute(
      request(`/api/support/conversations/${ID}/escalate`, {
        method: 'POST',
        body: {
          reason: 'user_requested',
          details: 'It broke.',
          clientMessageId: 'ask-00000001',
          contactEmail: 'visitor@example.test',
        },
      }),
      context,
    );
    expect(response.status).toBe(200);
    expect(mocks.escalateConversation).toHaveBeenCalledWith(
      expect.objectContaining({ details: 'It broke.', clientMessageId: 'ask-00000001' }),
    );
    expect(await json(response)).toMatchObject({ message, nextAfter: 2 });
  });

  it("ignores an emailed link: escalation acts only for the caller's own session", async () => {
    mocks.ownerKeyFromAccessToken.mockResolvedValue('anon-link-owner');
    mocks.escalateConversation.mockRejectedValue(
      new SupportConversationError('conversation_not_found', 'Support conversation not found'),
    );
    const response = await escalateRoute(
      request(`/api/support/conversations/${ID}/escalate`, {
        method: 'POST',
        body: { reason: 'user_requested', contactEmail: 'attacker@example.test' },
        headers: { 'x-support-access': 'leaked-token' },
      }),
      context,
    );
    expect(response.status).toBe(404);
    expect(mocks.ownerKeyFromAccessToken).not.toHaveBeenCalled();
    expect(mocks.escalateConversation).toHaveBeenCalledWith(
      expect.objectContaining({ ownerSessionKey: expect.stringMatching(/^anon-/) }),
    );
    expect(
      (mocks.escalateConversation.mock.calls[0]![0] as { ownerSessionKey: string }).ownerSessionKey,
    ).not.toBe('anon-link-owner');
  });
});
