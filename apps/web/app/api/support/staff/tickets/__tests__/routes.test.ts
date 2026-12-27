import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ModuleLibServerNeonDb = typeof import('@/lib/server/neon-db');
type ModuleLibSupportTicketsDeskService = typeof import('@/lib/support/tickets/desk-service');
type ModuleDeskStore = typeof import('@/lib/support/tickets/desk-store');
type ModuleServer = typeof import('next/server');
type ApiAuthModule = typeof import('@/lib/api-auth');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type AuditModule = typeof import('@/lib/security-audit');
type StaffAccessModule = typeof import('@/lib/server/staff-access');
type CaseServiceModule = typeof import('@/lib/support/tickets/case-service');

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
  logSecurityEvent: vi.fn(async () => undefined),
  readDeskInbox: vi.fn(),
  readDeskCaseDetail: vi.fn(),
  readDeskCasePoll: vi.fn(),
  replyToCase: vi.fn(),
  addCaseNote: vi.fn(),
  updateCase: vi.fn(),
  takeOverCase: vi.fn(),
  returnCaseToAssistant: vi.fn(),
  mutationResponse: vi.fn(),
  listDeskNotes: vi.fn(),
  tx: { query: vi.fn() },
  after: vi.fn(),
}));

vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<ModuleServer>()),
  after: mocks.after,
}));
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ApiAuthModule>()),
  getClerkAuthUser: async () => mocks.caller.current,
  assertAccountActive: mocks.assertAccountActive,
}));
vi.mock('@/lib/server/staff-access', async (importOriginal) => ({
  ...(await importOriginal<StaffAccessModule>()),
  resolveStaffContext: async () => mocks.staff.current,
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: mocks.requireCsrfToken,
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: mocks.withRateLimit,
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<AuditModule>()),
  recordAuditEvent: mocks.recordAuditEvent,
  logSecurityEvent: mocks.logSecurityEvent,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibServerNeonDb>()),
  getNeonDb: () => ({
    transaction: async (fn: (tx: unknown) => unknown) => fn(mocks.tx),
    query: vi.fn(),
  }),
}));
vi.mock('@/lib/support/tickets/desk-service', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibSupportTicketsDeskService>()),
  readDeskInbox: mocks.readDeskInbox,
  readDeskCaseDetail: mocks.readDeskCaseDetail,
  readDeskCasePoll: mocks.readDeskCasePoll,
}));
vi.mock('@/lib/support/tickets/desk-store', async (importOriginal) => ({
  ...(await importOriginal<ModuleDeskStore>()),
  listDeskNotes: mocks.listDeskNotes,
}));
vi.mock('@/lib/support/tickets/case-service', async (importOriginal) => ({
  ...(await importOriginal<CaseServiceModule>()),
  replyToCase: mocks.replyToCase,
  addCaseNote: mocks.addCaseNote,
  updateCase: mocks.updateCase,
  takeOverCase: mocks.takeOverCase,
  returnCaseToAssistant: mocks.returnCaseToAssistant,
}));
vi.mock('@/app/api/support/staff/desk-response', () => ({
  mutationResponse: mocks.mutationResponse,
}));

import { NextRequest } from 'next/server';
import {
  StaleCaseVersionError,
  UnseenCustomerMessageError,
} from '@/lib/support/tickets/case-service';
import { GET as inboxRoute } from '../route';
import { GET as readRoute, PATCH as patchRoute } from '../[ticketId]/route';
import { POST as replyRoute } from '../[ticketId]/replies/route';
import { POST as noteRoute } from '../[ticketId]/notes/route';
import { POST as takeoverRoute } from '../[ticketId]/takeover/route';
import { POST as returnRoute } from '../[ticketId]/return-to-assistant/route';

const STAFF = 'user_support';
const TICKET_ID = '0b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c55';
const BASE = 'https://agiworkforce.com/api/support/staff/tickets';
const SUPPORT = { kind: 'staff', role: 'support', email: 'sam@agiworkforce.com' };
const FINANCE = { kind: 'staff', role: 'finance', email: 'fin@agiworkforce.com' };

const context = (ticketId = TICKET_ID) => ({ params: Promise.resolve({ ticketId }) });

function post(path: string, body: unknown): NextRequest {
  return new NextRequest(`${BASE}/${TICKET_ID}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const MUTATION = {
  case: { ticketId: TICKET_ID },
  conversation: {},
  messages: [],
  nextAfter: 0,
  replayed: false,
};

describe('support desk routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.caller.current = { userId: STAFF };
    mocks.staff.current = SUPPORT;
    mocks.requireCsrfToken.mockResolvedValue(null);
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.mutationResponse.mockResolvedValue(MUTATION);
    mocks.readDeskInbox.mockResolvedValue({
      cases: [],
      nextCursor: null,
      counts: {},
      serverTime: '',
    });
    mocks.readDeskCaseDetail.mockResolvedValue({
      case: { customer: { userId: 'user_c' } },
      messages: [],
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe('for someone without tickets.manage', () => {
    it.each([
      ['a customer', null],
      ['Finance', FINANCE],
    ])('answers 404 to %s and touches nothing', async (_who, staff) => {
      mocks.staff.current = staff;
      expect((await inboxRoute(new NextRequest(BASE))).status).toBe(404);
      expect((await readRoute(new NextRequest(`${BASE}/${TICKET_ID}`), context())).status).toBe(
        404,
      );
      expect(
        (
          await replyRoute(
            post('/replies', { clientMessageId: 'abcdefgh1', body: 'hi' }),
            context(),
          )
        ).status,
      ).toBe(404);
      expect(mocks.readDeskInbox).not.toHaveBeenCalled();
      expect(mocks.replyToCase).not.toHaveBeenCalled();
    });
  });

  it('lists the inbox for a view and records the read', async () => {
    const response = await inboxRoute(new NextRequest(`${BASE}?view=overdue&priority=high`));
    expect(response.status).toBe(200);
    expect(mocks.readDeskInbox).toHaveBeenCalledWith(
      expect.anything(),
      { userId: STAFF, canSeeAccount: true },
      expect.objectContaining({ view: 'overdue', priority: 'high' }),
    );
    expect(mocks.recordAuditEvent).toHaveBeenCalledTimes(1);
  });

  it('records each page and filter of the inbox once, however often it is polled', async () => {
    const cursor = Buffer.from('page-two').toString('base64url');
    for (const query of ['?view=closed', `?view=closed&cursor=${cursor}`, '?view=closed&q=ada']) {
      mocks.recordAuditEvent.mockClear();
      await inboxRoute(new NextRequest(`${BASE}${query}`));
      await inboxRoute(new NextRequest(`${BASE}${query}`));
      expect(mocks.recordAuditEvent, query).toHaveBeenCalledTimes(1);
    }
  });

  it('refuses an unknown view or filter', async () => {
    expect((await inboxRoute(new NextRequest(`${BASE}?view=everything`))).status).toBe(400);
    expect((await inboxRoute(new NextRequest(`${BASE}?sql=1`))).status).toBe(400);
  });

  it('records every full read, and a poll only when it returns rows the caller had not read', async () => {
    mocks.readDeskCasePoll.mockResolvedValueOnce({ messages: [] });
    mocks.readDeskCasePoll.mockResolvedValueOnce({ messages: [{ seq: 13 }] });
    await readRoute(new NextRequest(`${BASE}/${TICKET_ID}`), context());
    await readRoute(new NextRequest(`${BASE}/${TICKET_ID}?after=12`), context());
    await readRoute(new NextRequest(`${BASE}/${TICKET_ID}?after=12`), context());
    expect(mocks.readDeskCasePoll).toHaveBeenCalledWith(expect.anything(), TICKET_ID, 12);
    expect(mocks.readDeskCaseDetail).toHaveBeenCalledTimes(1);
    expect(mocks.recordAuditEvent).toHaveBeenCalledTimes(2);
  });

  it('sends a public reply with the client id, inside one transaction with its audit record', async () => {
    mocks.replyToCase.mockResolvedValue({
      ticketId: TICKET_ID,
      messages: [],
      replayed: false,
      status: 'resolved',
    });
    const response = await replyRoute(
      post('/replies', {
        clientMessageId: 'client-id-1',
        body: 'We refunded it.',
        then: 'resolved',
        lastSeenSeq: 4,
      }),
      context(),
    );
    expect(response.status).toBe(201);
    expect(mocks.replyToCase).toHaveBeenCalledWith(mocks.tx, {
      ticketId: TICKET_ID,
      staffUserId: STAFF,
      clientMessageId: 'client-id-1',
      body: 'We refunded it.',
      then: 'resolved',
      lastSeenSeq: 4,
    });
    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        details: expect.objectContaining({ action: 'support_reply_sent' }),
      }),
      expect.objectContaining({ db: mocks.tx }),
    );
    expect(mocks.after).toHaveBeenCalledTimes(1);
  });

  it('resolves nothing without the last message read, and says when a newer one was there', async () => {
    const reply = { clientMessageId: 'client-id-1', body: 'We refunded it.', then: 'resolved' };
    expect((await replyRoute(post('/replies', reply), context())).status).toBe(400);
    expect(mocks.replyToCase).not.toHaveBeenCalled();

    mocks.replyToCase.mockRejectedValue(new UnseenCustomerMessageError(9));
    const response = await replyRoute(post('/replies', { ...reply, lastSeenSeq: 4 }), context());
    expect(response.status).toBe(409);
    const body = (await response.json()) as { error: { details?: unknown } };
    expect(body.error.details).toEqual({ reason: 'unseen_customer_message', currentVersion: 9 });
    expect(mocks.logSecurityEvent).not.toHaveBeenCalled();
  });

  it('answers a retried reply with 200 and writes no second audit record', async () => {
    mocks.replyToCase.mockResolvedValue({ ticketId: TICKET_ID, messages: [], replayed: true });
    const response = await replyRoute(
      post('/replies', { clientMessageId: 'client-id-1', body: 'We refunded it.' }),
      context(),
    );
    expect(response.status).toBe(200);
    expect(mocks.logSecurityEvent).not.toHaveBeenCalled();
  });

  it('needs a CSRF token on every write', async () => {
    mocks.requireCsrfToken.mockResolvedValue(new Response(null, { status: 403 }));
    expect(
      (await replyRoute(post('/replies', { clientMessageId: 'client-id-1', body: 'x' }), context()))
        .status,
    ).toBe(403);
    expect(
      (await noteRoute(post('/notes', { clientNoteId: 'note-id-1', body: 'x' }), context())).status,
    ).toBe(403);
    expect(mocks.replyToCase).not.toHaveBeenCalled();
    expect(mocks.addCaseNote).not.toHaveBeenCalled();
  });

  it('answers a stale change with 409 and the version the server holds', async () => {
    mocks.updateCase.mockRejectedValue(new StaleCaseVersionError(7));
    const response = await patchRoute(
      new NextRequest(`${BASE}/${TICKET_ID}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ expectedVersion: 5, priority: 'high' }),
      }),
      context(),
    );
    expect(response.status).toBe(409);
    const body = (await response.json()) as { error: { details?: unknown } };
    expect(body.error.details).toEqual({ reason: 'stale_version', currentVersion: 7 });
  });

  it('refuses a change that names nothing', async () => {
    const response = await patchRoute(
      new NextRequest(`${BASE}/${TICKET_ID}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ expectedVersion: 5 }),
      }),
      context(),
    );
    expect(response.status).toBe(400);
    expect(mocks.updateCase).not.toHaveBeenCalled();
  });

  it('takes over and returns to the assistant with the version read', async () => {
    mocks.takeOverCase.mockResolvedValue({ ticketId: TICKET_ID, messages: [], replayed: false });
    mocks.returnCaseToAssistant.mockResolvedValue({
      ticketId: TICKET_ID,
      messages: [],
      replayed: false,
    });
    expect((await takeoverRoute(post('/takeover', { expectedVersion: 3 }), context())).status).toBe(
      200,
    );
    expect(
      (await returnRoute(post('/return-to-assistant', { expectedVersion: 4 }), context())).status,
    ).toBe(200);
    expect(mocks.takeOverCase).toHaveBeenCalledWith(mocks.tx, {
      ticketId: TICKET_ID,
      staffUserId: STAFF,
      expectedVersion: 3,
    });
    expect(mocks.returnCaseToAssistant).toHaveBeenCalledWith(mocks.tx, {
      ticketId: TICKET_ID,
      staffUserId: STAFF,
      expectedVersion: 4,
    });
  });

  it('answers 404 for a case id that is not a uuid', async () => {
    const response = await readRoute(new NextRequest(`${BASE}/not-a-case`), context('not-a-case'));
    expect(response.status).toBe(404);
    expect(mocks.readDeskCaseDetail).not.toHaveBeenCalled();
  });
});
