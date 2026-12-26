import { beforeEach, describe, expect, it, vi } from 'vitest';
type ModuleLibLogger = typeof import('@/lib/logger');
type ModuleLibApiAuth = typeof import('@/lib/api-auth');
type ModuleLibCsrf = typeof import('@/lib/csrf');
type ModuleLibRateLimit = typeof import('@/lib/rate-limit');
type ScanModule0 = typeof import('@/lib/support/tickets/service');
type DiagnosticsSchemaModule = typeof import('@/lib/support/diagnostics/schema');

type IdentityModule = typeof import('@/lib/server/identity');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibLogger>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const mocks = vi.hoisted(() => ({
  getClerkAuthUser: vi.fn(),
  requireCsrfToken: vi.fn(async () => null as unknown),
  withRateLimit: vi.fn(async () => null as unknown),
  openTicket: vi.fn(),
  listTicketsPage: vi.fn(),
  readTicket: vi.fn(),
  replyToTicket: vi.fn(),
  closeTicket: vi.fn(),
  normalizeDiagnostics: vi.fn(() => null as unknown),
  getIdentityUser: vi.fn(),
  dispatch: vi.fn(),
}));

vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibApiAuth>()),
  getClerkAuthUser: mocks.getClerkAuthUser,
}));
vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<IdentityModule>()),
  getIdentityProvider: vi.fn(),
  getIdentityUser: mocks.getIdentityUser,
  getRequestIdentity: vi.fn(),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibCsrf>()),
  requireCsrfToken: mocks.requireCsrfToken,
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibRateLimit>()),
  withRateLimit: mocks.withRateLimit,
}));
vi.mock('@/lib/support/diagnostics/schema', async (importOriginal) => ({
  ...(await importOriginal<DiagnosticsSchemaModule>()),
  normalizeDiagnostics: mocks.normalizeDiagnostics,
}));
vi.mock('@/lib/support/tickets/service', async () => {
  const actual = await vi.importActual<ScanModule0>('@/lib/support/tickets/service');
  return {
    ...actual,
    openTicket: mocks.openTicket,
    listTicketsPage: mocks.listTicketsPage,
    readTicket: mocks.readTicket,
    replyToTicket: mocks.replyToTicket,
    closeTicket: mocks.closeTicket,
  };
});

vi.mock('@/lib/support/notifications/after-response', () => ({
  dispatchSupportNotificationsAfterResponse: mocks.dispatch,
}));

import { GET as listTicketsRoute, POST as createTicketRoute } from '../route';
import { GET as readTicketRoute, PATCH as patchTicketRoute } from '../[ticketId]/route';
import { SupportConversationError } from '@/lib/support/conversation/errors';
import { TicketNotFoundError } from '@/lib/support/tickets/service';

const TICKET = {
  id: '0b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c55',
  subject: 'Invoice doubled',
  status: 'open',
  priority: 'normal',
};

function post(body: unknown): Request {
  return new Request('https://agiworkforce.com/api/support/tickets', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function patch(body: unknown): Request {
  return new Request(`https://agiworkforce.com/api/support/tickets/${TICKET.id}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const context = { params: Promise.resolve({ ticketId: TICKET.id }) };

describe('support ticket routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getClerkAuthUser.mockResolvedValue({ userId: 'user_1', email: 'a@example.com' });
    mocks.requireCsrfToken.mockResolvedValue(null);
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.listTicketsPage.mockResolvedValue({ tickets: [TICKET], nextOffset: null });
    mocks.openTicket.mockResolvedValue({ ticket: TICKET, staffNotified: false });
    mocks.readTicket.mockResolvedValue({ ticket: TICKET, replies: [] });
    mocks.normalizeDiagnostics.mockReturnValue(null);
  });

  it('lists only the caller own tickets', async () => {
    const response = await listTicketsRoute(
      new Request('https://agiworkforce.com/api/support/tickets') as never,
    );

    expect(response.status).toBe(200);
    expect(mocks.listTicketsPage).toHaveBeenCalledWith('user_1', 0);
    await expect(response.json()).resolves.toEqual({ tickets: [TICKET], nextOffset: null });
  });

  it('reads the page the caller asked for and says where the next one starts', async () => {
    mocks.listTicketsPage.mockResolvedValue({ tickets: [TICKET], nextOffset: 100 });

    const response = await listTicketsRoute(
      new Request('https://agiworkforce.com/api/support/tickets?offset=50') as never,
    );

    expect(mocks.listTicketsPage).toHaveBeenCalledWith('user_1', 50);
    await expect(response.json()).resolves.toMatchObject({ nextOffset: 100 });
  });

  it('refuses an offset that is not a position in the list', async () => {
    for (const offset of ['-1', '1.5', 'abc', '99999999']) {
      mocks.listTicketsPage.mockClear();
      const response = await listTicketsRoute(
        new Request(`https://agiworkforce.com/api/support/tickets?offset=${offset}`) as never,
      );

      expect(response.status, offset).toBe(400);
      expect(mocks.listTicketsPage).not.toHaveBeenCalled();
    }
  });

  it('answers 201 with the created ticket', async () => {
    const response = await createTicketRoute(
      post({ subject: 'Invoice doubled', message: 'twice what it should be' }) as never,
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({ ticket: TICKET, staffNotified: false });
  });

  it('says the team was told only when the alert went out', async () => {
    mocks.openTicket.mockResolvedValue({ ticket: TICKET, staffNotified: true });
    const response = await createTicketRoute(
      post({ subject: 'Invoice doubled', message: 'twice what it should be' }) as never,
    );

    await expect(response.json()).resolves.toEqual({ ticket: TICKET, staffNotified: true });
  });

  it('opens nothing, and so tells nobody, when the form is refused', async () => {
    const response = await createTicketRoute(post({ subject: 'Invoice doubled' }) as never);
    expect(response.status).toBe(400);
    expect(mocks.openTicket).not.toHaveBeenCalled();
  });

  it('passes a reply on with the id its app gave it, then sends the queued alert', async () => {
    mocks.replyToTicket.mockResolvedValue({ ticket: TICKET, replies: [] });
    const response = await patchTicketRoute(
      patch({ reply: 'Still broken', clientMessageId: 'phone-reply-1' }) as never,
      context as never,
    );
    expect(response.status).toBe(200);
    expect(mocks.replyToTicket).toHaveBeenCalledWith({
      ticketId: TICKET.id,
      userId: 'user_1',
      message: 'Still broken',
      clientMessageId: 'phone-reply-1',
    });
    expect(mocks.dispatch).toHaveBeenCalledTimes(1);
  });

  it('still takes a reply from an app that sends no id', async () => {
    mocks.replyToTicket.mockResolvedValue({ ticket: TICKET, replies: [] });
    const response = await patchTicketRoute(
      patch({ reply: 'Still broken' }) as never,
      context as never,
    );
    expect(response.status).toBe(200);
    expect(mocks.replyToTicket).toHaveBeenCalledWith({
      ticketId: TICKET.id,
      userId: 'user_1',
      message: 'Still broken',
    });
  });

  it('answers a reply id used for other words with a conflict', async () => {
    mocks.replyToTicket.mockRejectedValue(
      new SupportConversationError('client_id_reused', 'That message id was already used.'),
    );
    const response = await patchTicketRoute(
      patch({ reply: 'Other words', clientMessageId: 'phone-reply-1' }) as never,
      context as never,
    );
    expect(response.status).toBe(409);
  });

  it.each([
    ['ios 27.1', {}, 'ios'],
    ['android 16', {}, 'android'],
    [null, { 'x-agi-surface': 'mobile', 'user-agent': 'okhttp/5.1.0' }, 'android'],
    [null, { 'x-agi-surface': 'desktop' }, 'desktop'],
    [null, {}, null],
  ] as const)(
    'files the app it came from (diagnostics on %s, headers %o) as %s',
    async (platform, headers, expected) => {
      mocks.normalizeDiagnostics.mockReturnValue(platform ? { surface: 'mobile', platform } : null);

      const request = post({ subject: 'Crash', message: 'On start' });
      for (const [name, value] of Object.entries(headers)) request.headers.set(name, value);
      await createTicketRoute(request as never);

      expect(mocks.openTicket).toHaveBeenCalledWith(
        expect.objectContaining({ productSurface: expected }),
      );
    },
  );

  describe('from a native app session, whose token carries no email claim', () => {
    const NATIVE_SESSION = {
      userId: 'user_phone',
      sessionIdentity: { subject: 'user_phone', sessionId: 'sess_mobile_native' },
      boundSurface: 'mobile',
    };

    beforeEach(() => {
      mocks.getClerkAuthUser.mockResolvedValue(NATIVE_SESSION);
    });

    it('raises the ticket with the account primary email', async () => {
      mocks.getIdentityUser.mockResolvedValue({
        primaryEmail: 'phone@example.com',
        primaryEmailVerification: 'verified',
      });

      const response = await createTicketRoute(
        post({ subject: 'Invoice doubled', message: 'twice what it should be' }) as never,
      );

      expect(response.status).toBe(201);
      expect(mocks.getIdentityUser).toHaveBeenCalledWith('user_phone');
      expect(mocks.openTicket).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user_phone',
          email: 'phone@example.com',
          name: 'phone@example.com',
        }),
      );
    });

    it('still asks for an email when the account has none', async () => {
      mocks.getIdentityUser.mockResolvedValue({
        primaryEmail: null,
        primaryEmailVerification: null,
      });

      const response = await createTicketRoute(post({ subject: 'a', message: 'b' }) as never);

      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toMatchObject({
        error: expect.objectContaining({
          message: 'Add an email address to your account so support can reply.',
        }),
      });
      expect(mocks.openTicket).not.toHaveBeenCalled();
    });

    it('does not send replies to an address the account has not confirmed', async () => {
      mocks.getIdentityUser.mockResolvedValue({
        primaryEmail: 'unconfirmed@example.com',
        primaryEmailVerification: 'unverified',
      });

      const response = await createTicketRoute(post({ subject: 'a', message: 'b' }) as never);

      expect(response.status).toBe(400);
      expect(mocks.openTicket).not.toHaveBeenCalled();
    });
  });

  it('uses the email the token carries without a second lookup', async () => {
    await createTicketRoute(post({ subject: 'a', message: 'b' }) as never);

    expect(mocks.getIdentityUser).not.toHaveBeenCalled();
    expect(mocks.openTicket).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'a@example.com' }),
    );
  });

  it('refuses a body with no message before it reaches the service', async () => {
    const response = await createTicketRoute(post({ subject: 'Invoice doubled' }) as never);

    expect(response.status).toBe(400);
    expect(mocks.openTicket).not.toHaveBeenCalled();
  });

  it('stops at CSRF before writing anything', async () => {
    mocks.requireCsrfToken.mockResolvedValue(new Response(null, { status: 403 }));

    const response = await createTicketRoute(post({ subject: 'a', message: 'b' }) as never);

    expect(response.status).toBe(403);
    expect(mocks.openTicket).not.toHaveBeenCalled();
  });

  /**
   * A client can send anything under `diagnostics`. The route must not hand it
   * to the service unvalidated, whatever the collector claims to have done.
   */
  it('validates a diagnostics bundle rather than passing it through', async () => {
    await createTicketRoute(
      post({ subject: 'a', message: 'b', diagnostics: { surface: 'toaster' } }) as never,
    );

    const call = mocks.normalizeDiagnostics.mock.calls[0] as unknown as [
      unknown,
      Record<string, unknown>,
    ];
    const [raw, serverFacts] = call;
    expect(raw).toEqual({ surface: 'toaster' });
    // The build and the environment are server facts; a browser that guessed at
    // them would report the guess, so the route supplies them.
    expect(Object.keys(serverFacts).sort()).toEqual(['deployEnv', 'releaseSha']);
    const passed = mocks.openTicket.mock.calls[0]?.[0] as { diagnostics: unknown };
    expect(passed.diagnostics).toBeNull();
  });

  it('answers 404 for a ticket that is not the caller own', async () => {
    mocks.readTicket.mockRejectedValue(new TicketNotFoundError());

    const response = await readTicketRoute(
      new Request(`https://agiworkforce.com/api/support/tickets/${TICKET.id}`) as never,
      context as never,
    );

    expect(response.status).toBe(404);
  });

  it('refuses a patch that sends both a status and a reply', async () => {
    const response = await patchTicketRoute(
      patch({ status: 'closed', reply: 'and also this' }) as never,
      context as never,
    );

    expect(response.status).toBe(400);
    expect(mocks.closeTicket).not.toHaveBeenCalled();
    expect(mocks.replyToTicket).not.toHaveBeenCalled();
  });

  it.each(['open', 'in_progress', 'resolved'])(
    'leaves %s to the support team rather than letting the customer set it',
    async (status) => {
      const response = await patchTicketRoute(patch({ status }) as never, context as never);

      expect(response.status).toBe(400);
      expect(mocks.closeTicket).not.toHaveBeenCalled();
    },
  );

  it('closes the case when the patch carries the closed status alone', async () => {
    mocks.closeTicket.mockResolvedValue({ ...TICKET, status: 'closed' });

    const response = await patchTicketRoute(patch({ status: 'closed' }) as never, context as never);

    expect(response.status).toBe(200);
    expect(mocks.closeTicket).toHaveBeenCalledWith(TICKET.id, 'user_1');
  });
});
