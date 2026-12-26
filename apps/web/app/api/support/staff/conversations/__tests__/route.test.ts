import { beforeEach, describe, expect, it, vi } from 'vitest';
type ModuleLibServerNeonDb = typeof import('@/lib/server/neon-db');
type ModuleSecurityAudit = typeof import('@/lib/security-audit');
type ModuleStaffActor = typeof import('@/app/api/admin/staff-actor');
type ModuleDeskHttp = typeof import('@/app/api/support/staff/desk-http');
type ModuleDeskStore = typeof import('@/lib/support/tickets/desk-store');
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  guard: vi.fn(),
  list: vi.fn(),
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
  actorHolds: () => false,
}));
vi.mock('@/app/api/support/staff/desk-http', async (importOriginal) => ({
  ...(await importOriginal<ModuleDeskHttp>()),
  requireDeskActor: mocks.guard,
}));
vi.mock('@/lib/support/tickets/desk-store', async (importOriginal) => ({
  ...(await importOriginal<ModuleDeskStore>()),
  listStaffConversations: mocks.list,
}));

import { encodeDeskCursor } from '@/lib/support/tickets/desk-store';

import { GET } from '../route';

const URL = 'https://agiworkforce.com/api/support/staff/conversations';

describe('GET /api/support/staff/conversations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.guard.mockResolvedValue({
      userId: 'user_support',
      staff: { kind: 'staff', role: 'support' },
    });
    mocks.list.mockResolvedValue([]);
  });

  it('answers the guard’s refusal and reads nothing', async () => {
    mocks.guard.mockResolvedValue(new Response(null, { status: 404 }));
    expect((await GET(new NextRequest(URL))).status).toBe(404);
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it.each([
    ['whose time is not one', 'abc'],
    ['in month 13', '2026-13-01T00:00:00.000000Z'],
  ])('refuses a page link %s before it reaches the database', async (_what, sortValue) => {
    const cursor = encodeDeskCursor({ sortValue, id: '0b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c51' });
    const response = await GET(new NextRequest(`${URL}?state=all&cursor=${cursor}`));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { details: { reason: 'invalid_cursor' } },
    });
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it('lists the conversations the assistant holds, a page at a time, without emails for a viewer who may not see them', async () => {
    mocks.list.mockResolvedValue(
      [1, 2, 3].map((n) => ({
        conversationId: `0b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c5${n}`,
        sortKey: `2026-12-13T10:0${n}:00.000000Z`,
      })),
    );
    const response = await GET(new NextRequest(`${URL}?handler=ai&limit=2`));
    expect(response.status).toBe(200);
    expect(mocks.list).toHaveBeenCalledWith(expect.anything(), {
      state: 'active',
      handler: 'ai',
      canSeeEmail: false,
      limit: 3,
      cursor: null,
    });
    const body = (await response.json()) as { conversations: unknown[]; nextCursor: string | null };
    expect(body.conversations).toHaveLength(2);
    expect(body.conversations[0]).not.toHaveProperty('sortKey');
    expect(body.nextCursor).not.toBeNull();
    expect(mocks.audit).toHaveBeenCalledTimes(1);
  });

  it.each(['finished', 'all'])('lists %s conversations and records the read', async (state) => {
    const response = await GET(new NextRequest(`${URL}?state=${state}`));
    expect(response.status).toBe(200);
    expect(mocks.list).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ state, handler: undefined, limit: 26 }),
    );
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'data_accessed',
        detail: expect.objectContaining({ resourceId: state, status: 'listed' }),
      }),
    );
  });

  it('records every page of a list a specialist reads, and a polled first page once', async () => {
    const reader = { userId: 'user_reader', staff: { kind: 'staff', role: 'support' } };
    mocks.guard.mockResolvedValue(reader);
    const cursor = encodeURIComponent(
      encodeDeskCursor({
        sortValue: '2026-12-13T10:02:00.000000Z',
        id: '0b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c52',
      }),
    );
    for (const query of [
      '?state=all',
      '?state=all',
      `?state=all&cursor=${cursor}`,
      `?state=finished&cursor=${cursor}`,
      `?state=active&cursor=${cursor}`,
    ]) {
      mocks.audit.mockClear();
      expect((await GET(new NextRequest(`${URL}${query}`))).status).toBe(200);
      expect(mocks.audit, query).toHaveBeenCalledTimes(1);
    }
    mocks.audit.mockClear();
    await GET(new NextRequest(`${URL}?handler=ai`));
    await GET(new NextRequest(`${URL}?handler=ai`));
    expect(mocks.audit).toHaveBeenCalledTimes(1);
  });

  it('refuses an unknown filter', async () => {
    expect((await GET(new NextRequest(`${URL}?handler=robot`))).status).toBe(400);
  });
});
