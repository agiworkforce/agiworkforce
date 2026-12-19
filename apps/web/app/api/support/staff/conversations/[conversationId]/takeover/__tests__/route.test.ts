import { beforeEach, describe, expect, it, vi } from 'vitest';
type ModuleLibServerNeonDb = typeof import('@/lib/server/neon-db');
type ModuleStaffActor = typeof import('@/app/api/admin/staff-actor');
type ModuleDeskHttp = typeof import('@/app/api/support/staff/desk-http');
type ModuleCaseService = typeof import('@/lib/support/tickets/case-service');
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));

const CONVERSATION = '5b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c56';
const TICKET = '0b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c55';

const mocks = vi.hoisted(() => ({
  guard: vi.fn(),
  open: vi.fn(),
  takeOver: vi.fn(),
  audit: vi.fn(async () => undefined),
  tx: { query: vi.fn(async () => [{ version: 4 }]) },
}));

vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibServerNeonDb>()),
  getNeonDb: () => ({ transaction: async (fn: (tx: unknown) => unknown) => fn(mocks.tx) }),
}));
vi.mock('@/app/api/admin/staff-actor', async (importOriginal) => ({
  ...(await importOriginal<ModuleStaffActor>()),
  auditStaffChange: mocks.audit,
  field: (name: string, value: unknown) => `${name}=${JSON.stringify(value)}`,
}));
vi.mock('@/app/api/support/staff/desk-http', async (importOriginal) => ({
  ...(await importOriginal<ModuleDeskHttp>()),
  requireDeskActor: mocks.guard,
}));
vi.mock('@/app/api/support/staff/desk-response', () => ({
  mutationResponse: vi.fn(async () => ({ case: { ticketId: TICKET } })),
}));
vi.mock('@/lib/support/tickets/case-service', async (importOriginal) => ({
  ...(await importOriginal<ModuleCaseService>()),
  openOrReopenCase: mocks.open,
  takeOverCase: mocks.takeOver,
}));

import { POST } from '../route';

const request = () =>
  new NextRequest(
    `https://agiworkforce.com/api/support/staff/conversations/${CONVERSATION}/takeover`,
    {
      method: 'POST',
      body: '{}',
    },
  );
const context = (conversationId = CONVERSATION) => ({
  params: Promise.resolve({ conversationId }),
});

describe('POST /api/support/staff/conversations/[conversationId]/takeover', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.guard.mockResolvedValue({
      userId: 'user_support',
      staff: { kind: 'staff', role: 'support' },
    });
    mocks.open.mockResolvedValue({ ticketId: TICKET, created: true, reopened: false, events: [] });
    mocks.takeOver.mockResolvedValue({ ticketId: TICKET, messages: [], replayed: false });
  });

  it('opens a staff-initiated case and takes it with the version it just read, in one transaction', async () => {
    const response = await POST(request(), context());
    expect(response.status).toBe(201);
    expect(mocks.open).toHaveBeenCalledWith(mocks.tx, {
      conversationId: CONVERSATION,
      escalationReason: 'staff_initiated',
      actor: { kind: 'staff', userId: 'user_support' },
    });
    expect(mocks.takeOver).toHaveBeenCalledWith(mocks.tx, {
      ticketId: TICKET,
      staffUserId: 'user_support',
      expectedVersion: 4,
    });
    expect(mocks.audit).toHaveBeenCalledTimes(1);
  });

  it('answers 404 for an id that is not a conversation id', async () => {
    expect((await POST(request(), context('nope'))).status).toBe(404);
    expect(mocks.open).not.toHaveBeenCalled();
  });

  it('answers the guard’s refusal and changes nothing', async () => {
    mocks.guard.mockResolvedValue(new Response(null, { status: 404 }));
    expect((await POST(request(), context())).status).toBe(404);
    expect(mocks.open).not.toHaveBeenCalled();
  });
});
