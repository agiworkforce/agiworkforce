import { beforeEach, describe, expect, it, vi } from 'vitest';
type ModuleLibServerNeonDb = typeof import('@/lib/server/neon-db');
type ModuleStaffActor = typeof import('@/app/api/admin/staff-actor');
type ModuleDeskHttp = typeof import('@/app/api/support/staff/desk-http');
type ModuleCaseService = typeof import('@/lib/support/tickets/case-service');
type ModuleNextServer = typeof import('next/server');
type ModuleAssistantTurn = typeof import('@/lib/support/conversation/assistant-turn');
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  guard: vi.fn(),
  service: vi.fn(),
  audit: vi.fn(async () => undefined),
  mutationResponse: vi.fn(async () => ({
    case: {},
    conversation: { id: 'c1d2e3f4-6f3b-4c0a-9f36-6b3e1f2a7c55' },
    messages: [],
    nextAfter: 0,
    replayed: false,
  })),
  after: vi.fn(),
  answer: vi.fn(async () => true),
  tx: { query: vi.fn(async () => [{ version: 2 }]) },
}));

vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<ModuleNextServer>()),
  after: mocks.after,
}));
vi.mock('@/lib/support/conversation/assistant-turn', async (importOriginal) => ({
  ...(await importOriginal<ModuleAssistantTurn>()),
  answerReturnedConversation: mocks.answer,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibServerNeonDb>()),
  getNeonDb: () => ({
    transaction: async (fn: (tx: unknown) => unknown) => fn(mocks.tx),
    query: vi.fn(),
  }),
}));
vi.mock('@/app/api/admin/staff-actor', async (importOriginal) => ({
  ...(await importOriginal<ModuleStaffActor>()),
  auditStaffChange: mocks.audit,
  field: (name: string, value: unknown) => `${name}=${JSON.stringify(value)}`,
  actorRoleOf: () => 'support',
}));
vi.mock('@/app/api/support/staff/desk-http', async (importOriginal) => ({
  ...(await importOriginal<ModuleDeskHttp>()),
  requireDeskActor: mocks.guard,
  dispatchNotificationsAfterResponse: vi.fn(),
}));
vi.mock('@/app/api/support/staff/desk-response', () => ({
  mutationResponse: mocks.mutationResponse,
}));
vi.mock('@/lib/support/tickets/case-service', async (importOriginal) => ({
  ...(await importOriginal<ModuleCaseService>()),
  returnCaseToAssistant: mocks.service,
}));

import { SUPPORT_MESSAGE_ROUTE_MAX_DURATION_SECONDS } from '@/lib/support/conversation/config';

import { maxDuration, POST } from '../route';

const URL =
  'https://agiworkforce.com/api/support/staff/tickets/0b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c55/return-to-assistant';
const context = { params: Promise.resolve({ ticketId: '0b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c55' }) };

function post(body: unknown): NextRequest {
  return new NextRequest(URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/support/staff/tickets/[ticketId]/return-to-assistant', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.guard.mockResolvedValue({
      userId: 'user_support',
      staff: { kind: 'staff', role: 'support', email: 's@agiworkforce.com' },
    });
  });

  it('refuses before touching the case when the guard refuses', async () => {
    mocks.guard.mockResolvedValue(new Response(null, { status: 404 }));
    expect((await POST(post({ expectedVersion: 3 }), context)).status).toBe(404);
    expect(mocks.service).not.toHaveBeenCalled();
  });

  it('refuses a body that does not fit the contract', async () => {
    expect((await POST(post({ unexpected: true }), context)).status).toBe(400);
    expect(mocks.service).not.toHaveBeenCalled();
  });

  it('answers what the customer still waits on after the response, inside the time a turn needs', async () => {
    expect(maxDuration).toBe(SUPPORT_MESSAGE_ROUTE_MAX_DURATION_SECONDS);
    mocks.service.mockResolvedValue({ ticketId: 't1', messages: [], replayed: false });
    const sent = post({ expectedVersion: 3 });
    expect((await POST(sent, context)).status).toBe(200);
    expect(mocks.answer).not.toHaveBeenCalled();
    expect(mocks.after).toHaveBeenCalledTimes(1);
    await (mocks.after.mock.calls[0]![0] as () => Promise<unknown>)();
    expect(mocks.answer).toHaveBeenCalledWith({
      request: sent,
      conversationId: 'c1d2e3f4-6f3b-4c0a-9f36-6b3e1f2a7c55',
    });
  });

  it('answers nothing when the hand-back was refused', async () => {
    const { StaleCaseVersionError } = await import('@/lib/support/tickets/case-service');
    mocks.service.mockRejectedValue(new StaleCaseVersionError(4));
    expect((await POST(post({ expectedVersion: 3 }), context)).status).toBe(409);
    expect(mocks.after).not.toHaveBeenCalled();
  });

  it('runs the change in one transaction with its audit record', async () => {
    mocks.service.mockResolvedValue({
      ticketId: '0b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c55',
      messages: [],
      replayed: false,
      noteId: 'n1',
    });
    const response = await POST(post({ expectedVersion: 3 }), context);
    expect(response.status).toBeLessThan(300);
    expect(mocks.service).toHaveBeenCalledWith(mocks.tx, {
      ticketId: '0b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c55',
      staffUserId: 'user_support',
      expectedVersion: 3,
    });
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.anything(),
      { db: mocks.tx },
    );
  });
});
