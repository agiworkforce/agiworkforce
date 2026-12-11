import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('@/lib/api-auth');
type ScanModule1 = typeof import('@/lib/csrf');
type ScanModule2 = typeof import('@/lib/rate-limit');
type ScanModule3 = typeof import('@/lib/security-audit');
type ScanModule4 = typeof import('@/lib/support/tickets/service');
type ScanModule5 = typeof import('@/lib/server/staff-access');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  PINO_LEVELS: vi.fn(),
  loggerOptions: vi.fn(),
  resolveLogLevel: vi.fn(),
  shouldUsePrettyLogTransport: vi.fn(),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const mocks = vi.hoisted(() => ({
  caller: { current: { userId: 'user_operator' } as Record<string, unknown> },
  staff: { current: null as unknown },
  assertAccountActive: vi.fn(async () => undefined),
  requireCsrfToken: vi.fn(async () => null as unknown),
  withRateLimit: vi.fn(async () => null as unknown),
  recordAuditEvent: vi.fn(async () => undefined),
  listStaffTickets: vi.fn(),
  readTicketForStaff: vi.fn(),
  replyToTicketAsStaff: vi.fn(),
  moveTicketForStaff: vi.fn(),
}));

vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  getClerkAuthUser: async () => mocks.caller.current,
  assertAccountActive: mocks.assertAccountActive,
}));
vi.mock('@/lib/server/staff-access', async (importOriginal) => ({
  ...(await importOriginal<ScanModule5>()),
  resolveStaffContext: async (userId: string) => {
    const { PLATFORM_ADMIN_ENV_VAR: envVar, isPlatformAdmin } =
      await import('@/features/admin/lib/platform-admin-access');
    if (mocks.staff.current) return mocks.staff.current;
    return isPlatformAdmin(userId, process.env[envVar]) ? { kind: 'platform_admin' } : null;
  },
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  requireCsrfToken: mocks.requireCsrfToken,
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  withRateLimit: mocks.withRateLimit,
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  recordAuditEvent: mocks.recordAuditEvent,
}));
vi.mock('@/lib/support/tickets/service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  listStaffTickets: mocks.listStaffTickets,
  readTicketForStaff: mocks.readTicketForStaff,
  replyToTicketAsStaff: mocks.replyToTicketAsStaff,
  moveTicketForStaff: mocks.moveTicketForStaff,
}));

import { NextRequest } from 'next/server';
import { PLATFORM_ADMIN_ENV_VAR } from '@/features/admin/lib/platform-admin-access';
import { TicketClosedError } from '@/lib/support/tickets/service';
import { GET as listRoute } from '../route';
import { GET as readRoute, PATCH as moveRoute, POST as replyRoute } from '../[ticketId]/route';

const OPERATOR = 'user_operator';
const CUSTOMER = 'user_customer';
const TICKET_ID = '0b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c55';
const BASE = 'https://agiworkforce.com/api/support/staff/tickets';

const TICKET = {
  id: TICKET_ID,
  subject: 'Export never arrives',
  message: 'No email came.',
  status: 'in_progress',
  priority: 'normal',
  supportTier: null,
  handoffSessionId: null,
  diagnostics: null,
  createdAt: '2026-09-21T09:00:00.000Z',
  updatedAt: '2026-09-21T09:05:00.000Z',
  resolvedAt: null,
  userId: CUSTOMER,
  email: 'customer@example.com',
};
const THREAD = {
  ticket: TICKET,
  replies: [
    {
      id: 'reply-1',
      ticketId: TICKET_ID,
      message: 'Re-queued.',
      isStaff: true,
      createdAt: '2026-09-21T09:05:00.000Z',
    },
  ],
};

const context = (ticketId = TICKET_ID) => ({ params: Promise.resolve({ ticketId }) });

function reply(body: unknown, ticketId = TICKET_ID): NextRequest {
  return new NextRequest(`${BASE}/${ticketId}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('staff support ticket routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv(PLATFORM_ADMIN_ENV_VAR, OPERATOR);
    mocks.caller.current = { userId: OPERATOR };
    mocks.staff.current = null;
    mocks.requireCsrfToken.mockResolvedValue(null);
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.listStaffTickets.mockResolvedValue({ tickets: [TICKET], nextOffset: null });
    mocks.readTicketForStaff.mockResolvedValue(THREAD);
    mocks.replyToTicketAsStaff.mockResolvedValue(THREAD);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe('for anyone who is not a platform operator', () => {
    beforeEach(() => {
      mocks.caller.current = { userId: CUSTOMER };
    });

    it('answers 404 to the queue and never reads it', async () => {
      const response = await listRoute(new NextRequest(BASE));

      expect(response.status).toBe(404);
      expect(mocks.listStaffTickets).not.toHaveBeenCalled();
    });

    it('answers 404 to a thread and never reads it', async () => {
      const response = await readRoute(new NextRequest(`${BASE}/${TICKET_ID}`), context());

      expect(response.status).toBe(404);
      expect(mocks.readTicketForStaff).not.toHaveBeenCalled();
    });

    it('answers 404 to a reply and stores nothing', async () => {
      const response = await replyRoute(reply({ reply: 'Resolved.', resolve: true }), context());

      expect(response.status).toBe(404);
      expect(mocks.replyToTicketAsStaff).not.toHaveBeenCalled();
      expect(mocks.recordAuditEvent).not.toHaveBeenCalled();
    });

    it('answers 404 to an operator id carried by a developer token', async () => {
      mocks.caller.current = { userId: OPERATOR, surfaceClass: 'developer' };

      const response = await replyRoute(reply({ reply: 'Resolved.' }), context());

      expect(response.status).toBe(404);
      expect(mocks.replyToTicketAsStaff).not.toHaveBeenCalled();
    });

    it('answers 404 to everyone when the operator allowlist is unset', async () => {
      mocks.caller.current = { userId: OPERATOR };
      vi.stubEnv(PLATFORM_ADMIN_ENV_VAR, '');

      const response = await listRoute(new NextRequest(BASE));

      expect(response.status).toBe(404);
      expect(mocks.listStaffTickets).not.toHaveBeenCalled();
    });
  });

  it('lists the queue for an operator and records the access', async () => {
    const response = await listRoute(new NextRequest(`${BASE}?offset=25`));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ tickets: [TICKET], nextOffset: null });
    expect(mocks.listStaffTickets).toHaveBeenCalledWith({ staffUserId: OPERATOR, offset: 25 });
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: OPERATOR,
        eventType: 'data_accessed',
        detail: expect.objectContaining({ resourceType: 'support_ticket', status: 'listed' }),
      }),
    );
  });

  it('refuses an offset that is not a whole number', async () => {
    const response = await listRoute(new NextRequest(`${BASE}?offset=-3`));

    expect(response.status).toBe(400);
    expect(mocks.listStaffTickets).not.toHaveBeenCalled();
  });

  it('reads a thread as the operator and records whose ticket it was', async () => {
    const response = await readRoute(new NextRequest(`${BASE}/${TICKET_ID}`), context());

    expect(response.status).toBe(200);
    expect(mocks.readTicketForStaff).toHaveBeenCalledWith(TICKET_ID, OPERATOR);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        detail: expect.objectContaining({
          resourceId: TICKET_ID,
          targetUserId: CUSTOMER,
          status: 'read',
        }),
      }),
    );
  });

  it('stores a reply as the operator who wrote it, and records it', async () => {
    const response = await replyRoute(
      reply({ reply: '  Fixed on our side.  ', resolve: true }),
      context(),
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual(THREAD);
    expect(mocks.replyToTicketAsStaff).toHaveBeenCalledWith({
      ticketId: TICKET_ID,
      staffUserId: OPERATOR,
      message: 'Fixed on our side.',
      resolve: true,
    });
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: OPERATOR,
        eventType: 'data_accessed',
        detail: expect.objectContaining({ targetUserId: CUSTOMER, status: 'replied' }),
      }),
    );
  });

  it('leaves the status alone unless the operator asks to resolve', async () => {
    await replyRoute(reply({ reply: 'Which workspace?' }), context());

    expect(mocks.replyToTicketAsStaff).toHaveBeenCalledWith(
      expect.objectContaining({ resolve: false }),
    );
  });

  it('stops at CSRF before writing anything', async () => {
    mocks.requireCsrfToken.mockResolvedValue(new Response(null, { status: 403 }));

    const response = await replyRoute(reply({ reply: 'x' }), context());

    expect(response.status).toBe(403);
    expect(mocks.replyToTicketAsStaff).not.toHaveBeenCalled();
  });

  it('refuses an empty reply before it reaches the service', async () => {
    const response = await replyRoute(reply({ reply: '   ' }), context());

    expect(response.status).toBe(400);
    expect(mocks.replyToTicketAsStaff).not.toHaveBeenCalled();
  });

  it('answers 404 for a ticket id that is not an id', async () => {
    const response = await replyRoute(
      reply({ reply: 'x' }, 'not-a-ticket'),
      context('not-a-ticket'),
    );

    expect(response.status).toBe(404);
    expect(mocks.replyToTicketAsStaff).not.toHaveBeenCalled();
  });

  it('tells the operator a closed ticket takes no replies', async () => {
    mocks.replyToTicketAsStaff.mockRejectedValue(new TicketClosedError());

    const response = await replyRoute(reply({ reply: 'Late answer.' }), context());
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(JSON.stringify(body)).toContain('This ticket is closed, so it takes no more replies.');
  });
});

describe('staff ticket status', () => {
  const previous = process.env[PLATFORM_ADMIN_ENV_VAR];

  beforeEach(() => {
    process.env[PLATFORM_ADMIN_ENV_VAR] = OPERATOR;
    mocks.caller.current = { userId: OPERATOR };
    mocks.moveTicketForStaff.mockReset();
    mocks.recordAuditEvent.mockClear();
  });

  afterEach(() => {
    if (previous === undefined) delete process.env[PLATFORM_ADMIN_ENV_VAR];
    else process.env[PLATFORM_ADMIN_ENV_VAR] = previous;
  });

  function move(body: unknown): NextRequest {
    return new NextRequest(`${BASE}/${TICKET_ID}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  it('moves a ticket as the operator and audits the old and new status', async () => {
    mocks.moveTicketForStaff.mockResolvedValue({
      previous: 'in_progress',
      thread: { ...THREAD, ticket: { ...TICKET, status: 'closed' } },
    });

    const response = await moveRoute(move({ to: 'closed' }), context());

    expect(response.status).toBe(200);
    expect(mocks.moveTicketForStaff).toHaveBeenCalledWith({
      ticketId: TICKET_ID,
      staffUserId: OPERATOR,
      to: 'closed',
    });
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: OPERATOR,
        eventType: 'admin_policy_changed',
        detail: expect.objectContaining({
          resourceType: 'support_ticket',
          resourceId: TICKET_ID,
          targetUserId: CUSTOMER,
          changesBefore: ['in_progress'],
          changesAfter: ['closed'],
        }),
      }),
    );
  });

  it('refuses a status the ticket model does not have', async () => {
    const response = await moveRoute(move({ to: 'archived' }), context());
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(mocks.moveTicketForStaff).not.toHaveBeenCalled();
  });

  it('answers 404 to anyone who is not a platform operator', async () => {
    mocks.caller.current = { userId: CUSTOMER };
    const response = await moveRoute(move({ to: 'closed' }), context());
    expect(response.status).toBe(404);
    expect(mocks.moveTicketForStaff).not.toHaveBeenCalled();
  });
});

describe('staff roles on the ticket routes', () => {
  const previous = process.env[PLATFORM_ADMIN_ENV_VAR];
  const asRole = (role: string) => {
    mocks.caller.current = { userId: 'user_staff' };
    mocks.staff.current = { kind: 'staff', role, email: 'staff@company.test' };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env[PLATFORM_ADMIN_ENV_VAR] = OPERATOR;
    mocks.staff.current = null;
    mocks.requireCsrfToken.mockResolvedValue(null);
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.listStaffTickets.mockResolvedValue({ tickets: [TICKET], nextOffset: null });
    mocks.readTicketForStaff.mockResolvedValue(THREAD);
    mocks.replyToTicketAsStaff.mockResolvedValue(THREAD);
    mocks.moveTicketForStaff.mockResolvedValue({ previous: 'open', thread: THREAD });
  });

  afterEach(() => {
    if (previous === undefined) delete process.env[PLATFORM_ADMIN_ENV_VAR];
    else process.env[PLATFORM_ADMIN_ENV_VAR] = previous;
  });

  it('lets Support list, read, reply and move, and names its role on every record', async () => {
    asRole('support');
    expect((await listRoute(new NextRequest(BASE))).status).toBe(200);
    expect((await readRoute(new NextRequest(`${BASE}/${TICKET_ID}`), context())).status).toBe(200);
    expect((await replyRoute(reply({ reply: 'On it.' }), context())).status).toBe(201);
    const move = new NextRequest(`${BASE}/${TICKET_ID}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ to: 'closed' }),
    });
    expect((await moveRoute(move, context())).status).toBe(200);
    expect(mocks.replyToTicketAsStaff).toHaveBeenCalledWith(
      expect.objectContaining({ staffUserId: 'user_staff' }),
    );
    const calls = mocks.recordAuditEvent.mock.calls as unknown as Array<
      [{ detail: { actorRole?: string } }]
    >;
    const roles = calls.map(([event]) => event.detail.actorRole);
    expect(roles).toEqual(['support', 'support', 'support', 'support']);
  });

  it.each(['finance', 'operations', 'engineering', 'analyst'])(
    'answers 404 to the %s role on every ticket route, even with a spent rate limit',
    async (role) => {
      asRole(role);
      mocks.withRateLimit.mockResolvedValue(new Response(null, { status: 429 }));
      const move = new NextRequest(`${BASE}/${TICKET_ID}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ to: 'closed' }),
      });
      expect((await listRoute(new NextRequest(BASE))).status).toBe(404);
      expect((await readRoute(new NextRequest(`${BASE}/${TICKET_ID}`), context())).status).toBe(
        404,
      );
      expect((await replyRoute(reply({ reply: 'x' }), context())).status).toBe(404);
      expect((await moveRoute(move, context())).status).toBe(404);
      expect(mocks.listStaffTickets).not.toHaveBeenCalled();
      expect(mocks.replyToTicketAsStaff).not.toHaveBeenCalled();
      expect(mocks.moveTicketForStaff).not.toHaveBeenCalled();
    },
  );
});
