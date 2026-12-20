import { NextResponse, NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
type ModuleLibServerNeonDb = typeof import('@/lib/server/neon-db');
type ModuleLibSupportTicketsDeskService = typeof import('@/lib/support/tickets/desk-service');
type ModuleSecurityAudit = typeof import('@/lib/security-audit');
type ModuleStaffActor = typeof import('@/app/api/admin/staff-actor');
type ModuleDeskHttp = typeof import('@/app/api/support/staff/desk-http');

vi.mock('server-only', () => ({}));

const CONVERSATION = '5b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c56';

const mocks = vi.hoisted(() => ({
  guard: vi.fn(),
  read: vi.fn(),
  audit: vi.fn(async () => undefined),
}));

vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibServerNeonDb>()),
  getNeonDb: () => ({}),
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<ModuleSecurityAudit>()),
  recordAuditEvent: mocks.audit,
}));
vi.mock('@/app/api/admin/staff-actor', async (importOriginal) => ({
  ...(await importOriginal<ModuleStaffActor>()),
  actorRoleOf: () => 'support',
}));
vi.mock('@/app/api/support/staff/desk-http', async (importOriginal) => ({
  ...(await importOriginal<ModuleDeskHttp>()),
  requireDeskActor: mocks.guard,
}));
vi.mock('@/lib/support/tickets/desk-service', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibSupportTicketsDeskService>()),
  readStaffConversationDetail: mocks.read,
}));

import { GET } from '../route';

const request = (query = '') =>
  new NextRequest(
    `https://agiworkforce.com/api/support/staff/conversations/${CONVERSATION}${query}`,
  );
const context = (conversationId = CONVERSATION) => ({
  params: Promise.resolve({ conversationId }),
});
const DETAIL = {
  conversation: { id: CONVERSATION },
  referenceId: 'AGI-20261213-ABCDEF12',
  ticketId: null,
  messages: [{ seq: 1, author: 'customer', body: 'Where is the export?' }],
  nextAfter: 1,
  serverTime: '2026-12-13T12:00:00.000Z',
};

describe('GET /api/support/staff/conversations/[conversationId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.guard.mockResolvedValue({
      userId: 'user_support',
      staff: { kind: 'staff', role: 'support' },
    });
    mocks.read.mockResolvedValue({ detail: DETAIL, ownerUserId: 'user_c' });
  });

  it('returns the thread read-only, without the owner, and records the read', async () => {
    const response = await GET(request(), context());
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual(DETAIL);
    expect(JSON.stringify(body)).not.toContain('user_c');
    expect(mocks.guard).toHaveBeenCalledWith(expect.anything(), { write: false });
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'data_accessed',
        detail: expect.objectContaining({
          resourceId: CONVERSATION,
          targetUserId: 'user_c',
          status: 'read',
        }),
      }),
    );
  });

  it('records a poll only when it returns new rows', async () => {
    mocks.read.mockResolvedValue({ detail: { ...DETAIL, messages: [] }, ownerUserId: null });
    const response = await GET(request('?after=4'), context());
    expect(response.status).toBe(200);
    expect(mocks.read).toHaveBeenCalledWith(expect.anything(), CONVERSATION, 4);
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it('answers whatever the guard answers when the caller is not support staff', async () => {
    mocks.guard.mockResolvedValue(NextResponse.json({ error: 'not found' }, { status: 404 }));
    const response = await GET(request(), context());
    expect(response.status).toBe(404);
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it('is not found for a malformed or unknown id', async () => {
    expect((await GET(request(), context('nope'))).status).toBe(404);
    mocks.read.mockResolvedValue(null);
    expect((await GET(request(), context())).status).toBe(404);
  });
});
