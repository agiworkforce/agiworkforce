import { beforeEach, describe, expect, it, vi } from 'vitest';
type ModuleLogger = typeof import('@/lib/logger');
type ModuleNeonDb = typeof import('@/lib/server/neon-db');
type ModuleStaffActor = typeof import('@/app/api/admin/staff-actor');
type ModuleDeskHttp = typeof import('@/app/api/support/staff/desk-http');
type ModuleDeskService = typeof import('@/lib/support/tickets/desk-service');
type ModuleDeskStore = typeof import('@/lib/support/tickets/desk-store');
type ModuleReview = typeof import('@/lib/support/conversation/review');
type ModuleMetrics = typeof import('@/lib/support/analytics/metrics');
type ModuleRefundReview = typeof import('@/lib/support/actions/refund-review');
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));

const CUSTOMER_TEXT = 'Two charges on my invoice';
const ID = '0b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c55';

const db = vi.hoisted(() => ({ query: vi.fn(async () => []), execute: vi.fn() }));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ModuleLogger>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ModuleNeonDb>()),
  getNeonDb: () => db,
}));
vi.mock('@/app/api/admin/staff-actor', async (importOriginal) => ({
  ...(await importOriginal<ModuleStaffActor>()),
  actorRoleOf: () => 'support',
  actorHolds: () => false,
}));
vi.mock('@/app/api/support/staff/desk-http', async (importOriginal) => ({
  ...(await importOriginal<ModuleDeskHttp>()),
  requireDeskActor: async () => ({
    userId: 'user_support',
    staff: { kind: 'staff', role: 'support' },
  }),
}));

const text = { body: CUSTOMER_TEXT };
const caseRow = { ticketId: ID, title: CUSTOMER_TEXT, customer: { userId: 'user_c' } };
vi.mock('@/lib/support/tickets/desk-service', async (importOriginal) => ({
  ...(await importOriginal<ModuleDeskService>()),
  readDeskInbox: async () => ({ cases: [caseRow] }),
  readDeskCaseDetail: async () => ({ case: caseRow, messages: [text] }),
  readDeskCasePoll: async () => ({ messages: [text] }),
  readStaffConversationDetail: async () => ({ detail: { messages: [text] }, ownerUserId: null }),
}));
vi.mock('@/lib/support/tickets/desk-store', async (importOriginal) => ({
  ...(await importOriginal<ModuleDeskStore>()),
  listDeskInbox: async () => ({ cases: [caseRow] }),
  listStaffConversations: async () => [
    { conversationId: ID, sortKey: '2026-12-13T10:01:00.000000Z', title: CUSTOMER_TEXT },
  ],
  readDeskCase: async () => caseRow,
}));
vi.mock('@/lib/support/conversation/review', async (importOriginal) => ({
  ...(await importOriginal<ModuleReview>()),
  listReviewItems: async () => ({ items: [text], nextCursor: null }),
}));
vi.mock('@/lib/support/analytics/metrics', async (importOriginal) => ({
  ...(await importOriginal<ModuleMetrics>()),
  readSupportMetrics: async () => ({ unansweredQuestions: { recent: [text] } }),
}));
vi.mock('@/lib/support/actions/refund-review', async (importOriginal) => ({
  ...(await importOriginal<ModuleRefundReview>()),
  getRefundReviewForTicket: async () => ({ requestId: 'request_1' }),
}));

import { GET as conversationRoute } from '../conversations/[conversationId]/route';
import { GET as conversationsRoute } from '../conversations/route';
import { GET as metricsRoute } from '../metrics/route';
import { GET as refundReviewRoute } from '../refund-reviews/[ticketId]/route';
import { GET as refundReviewsRoute } from '../refund-reviews/route';
import { GET as reviewRoute } from '../review/route';
import { GET as caseRoute } from '../tickets/[ticketId]/route';
import { GET as inboxRoute } from '../tickets/route';

const request = (path: string) =>
  new NextRequest(`https://agiworkforce.com/api/support/staff/${path}`);
const ticket = { params: Promise.resolve({ ticketId: ID }) };
const conversation = { params: Promise.resolve({ conversationId: ID }) };
const WINDOW = 'from=2026-12-01T00:00:00.000Z&to=2026-12-02T00:00:00.000Z';

const READS: readonly [string, () => Promise<Response>][] = [
  ['the inbox', () => inboxRoute(request('tickets?view=overdue'))],
  ['a case', () => caseRoute(request(`tickets/${ID}`), ticket)],
  ['new messages of a case', () => caseRoute(request(`tickets/${ID}?after=3`), ticket)],
  ['the live conversations', () => conversationsRoute(request('conversations'))],
  ['the finished conversations', () => conversationsRoute(request('conversations?state=finished'))],
  ['one conversation', () => conversationRoute(request(`conversations/${ID}`), conversation)],
  ['the review list', () => reviewRoute(request('review'))],
  ['the unanswered questions', () => metricsRoute(request(`metrics?${WINDOW}`))],
  ['the refund reviews', () => refundReviewsRoute(request('refund-reviews'))],
  ['a refund review', () => refundReviewRoute(request(`refund-reviews/${ID}`), ticket)],
];

beforeEach(() => {
  vi.clearAllMocks();
});

describe('a staff read whose audit row cannot be written', () => {
  it.each(READS)('answers no customer text for %s, and records the next read', async (_, read) => {
    db.execute.mockRejectedValue(new Error('could not extend file: No space left on device'));
    const refused = await read();
    expect(refused.status).toBe(500);
    const answer = await refused.text();
    expect(answer).not.toContain(CUSTOMER_TEXT);
    expect(answer).not.toContain('No space left');

    db.execute.mockReset();
    db.execute.mockResolvedValue(1);
    expect((await read()).status).toBe(200);
    expect(db.execute.mock.calls.filter(([sql]) => /security_audit_logs/.test(sql))).toHaveLength(
      1,
    );
  });
});
