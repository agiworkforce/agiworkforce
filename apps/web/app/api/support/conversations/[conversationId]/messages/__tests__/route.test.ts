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

import {
  POST as sendRoute,
  maxDuration as sendMaxDuration,
} from '../../../[conversationId]/messages/route';
import { maxDuration as readMaxDuration } from '../../route';
import { maxDuration as createMaxDuration } from '../../../route';
import { SUPPORT_MESSAGE_ROUTE_MAX_DURATION_SECONDS } from '@/lib/support/conversation/config';
import { SupportConversationError } from '@/lib/support/conversation/errors';

describe('support conversation messages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOptionalAuthUser.mockResolvedValue(null);
    mocks.requireCsrfToken.mockResolvedValue(null);
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.ownerKeyFromAccessToken.mockResolvedValue(null);
    mocks.requireOwnedConversation.mockResolvedValue(conversationRow());
  });

  it('keeps the send routes inside the duration the turn bound assumes', () => {
    expect(sendMaxDuration).toBe(SUPPORT_MESSAGE_ROUTE_MAX_DURATION_SECONDS);
    expect(createMaxDuration).toBe(SUPPORT_MESSAGE_ROUTE_MAX_DURATION_SECONDS);
    expect(readMaxDuration).toBe(SUPPORT_MESSAGE_ROUTE_MAX_DURATION_SECONDS);
  });

  it('requires a CSRF token on every write', async () => {
    mocks.requireCsrfToken.mockResolvedValue(new Response('csrf', { status: 403 }));
    const response = await sendRoute(
      request(`/api/support/conversations/${ID}/messages`, {
        method: 'POST',
        body: { clientMessageId: 'client-0001', body: 'hi' },
      }),
      context,
    );
    expect(response.status).toBe(403);
    expect(mocks.sendCustomerMessage).not.toHaveBeenCalled();
  });

  it('stores the message, returns it before the assistant answers, and runs the turn after', async () => {
    const lease = { token: 'b0b1b2b3-0000-4000-8000-000000000001', throughSeq: 1 };
    mocks.sendCustomerMessage.mockResolvedValue({
      stored: { message: STORED, replayed: false, reopened: false },
      events: [],
      lease,
      conversation: conversationRow(),
    });
    const response = await sendRoute(
      request(`/api/support/conversations/${ID}/messages`, {
        method: 'POST',
        body: { clientMessageId: 'client-0001', body: 'hello' },
        cookie: `__Host-anon-session-id=${ANON}`,
      }),
      context,
    );
    expect(response.status).toBe(201);
    const body = await json(response);
    expect(body).toMatchObject({ assistantPending: true, replayed: false, nextAfter: 1 });
    expect(mocks.sendCustomerMessage).toHaveBeenCalledWith(
      expect.objectContaining({ conversationId: ID, ownerSessionKey: ANON }),
    );
    expect(mocks.after).toHaveBeenCalledTimes(1);
    expect(mocks.runAssistantTurns).not.toHaveBeenCalled();
    await (mocks.after.mock.calls[0]![0] as () => Promise<void>)();
    expect(mocks.runAssistantTurns).toHaveBeenCalledWith(expect.objectContaining({ lease }));
    // The assistant may have handed the conversation to a person, which queues an alert.
    expect(mocks.dispatchSupportNotificationsAfterResponse).toHaveBeenCalledTimes(1);
  });

  it('schedules no turn for a replayed send or while a person handles the conversation', async () => {
    mocks.sendCustomerMessage.mockResolvedValue({
      stored: { message: STORED, replayed: true, reopened: false },
      events: [],
      lease: null,
      conversation: conversationRow({ handler: 'human' }),
    });
    const response = await sendRoute(
      request(`/api/support/conversations/${ID}/messages`, {
        method: 'POST',
        body: { clientMessageId: 'client-0001', body: 'hello' },
      }),
      context,
    );
    expect(response.status).toBe(200);
    expect(await json(response)).toMatchObject({ assistantPending: false, replayed: true });
    expect(mocks.after).not.toHaveBeenCalled();
  });

  it('dispatches the staff alert for a message to a person even when it moved nothing', async () => {
    mocks.sendCustomerMessage.mockResolvedValue({
      stored: { message: STORED, replayed: false, reopened: false },
      events: [],
      lease: null,
      conversation: conversationRow({ handler: 'human' }),
    });
    await sendRoute(
      request(`/api/support/conversations/${ID}/messages`, {
        method: 'POST',
        body: { clientMessageId: 'client-0002', body: 'any news?' },
      }),
      context,
    );
    expect(mocks.dispatchSupportNotificationsAfterResponse).toHaveBeenCalledTimes(1);
  });

  it('reports a reused client id as a conflict with its reason', async () => {
    mocks.sendCustomerMessage.mockRejectedValue(
      new SupportConversationError('client_id_reused', 'That message id was already used.'),
    );
    const response = await sendRoute(
      request(`/api/support/conversations/${ID}/messages`, {
        method: 'POST',
        body: { clientMessageId: 'client-0001', body: 'other' },
      }),
      context,
    );
    expect(response.status).toBe(409);
    expect((await json(response))['error']).toMatchObject({
      details: { reason: 'client_id_reused' },
    });
  });

  it('refuses a send that names its own author', async () => {
    const response = await sendRoute(
      request(`/api/support/conversations/${ID}/messages`, {
        method: 'POST',
        body: { clientMessageId: 'client-0001', body: 'hi', author: 'agent' },
      }),
      context,
    );
    expect(response.status).toBe(400);
    expect(mocks.sendCustomerMessage).not.toHaveBeenCalled();
  });
});
