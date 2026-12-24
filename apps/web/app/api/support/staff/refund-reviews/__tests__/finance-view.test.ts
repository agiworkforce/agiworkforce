import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
type ModuleLibServerNeonDb = typeof import('@/lib/server/neon-db');
type ModuleLibSupportActionsRefundReview = typeof import('@/lib/support/actions/refund-review');
type ModuleSecurityAudit = typeof import('@/lib/security-audit');
type ModuleStaffActor = typeof import('@/app/api/admin/staff-actor');
type ModuleDeskStore = typeof import('@/lib/support/tickets/desk-store');
type ModuleDeskHttp = typeof import('@/app/api/support/staff/desk-http');

vi.mock('server-only', () => ({}));

/** Written into the customer's first message, the handover and the message preview. */
const CANARY = 'CANARY-7f3a-customer-words';
const TICKET = '0b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c55';

const mocks = vi.hoisted(() => ({
  guard: vi.fn(),
  inbox: vi.fn(),
  readCase: vi.fn(),
  review: vi.fn(),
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
  actorRoleOf: () => 'finance',
}));
vi.mock('@/app/api/support/staff/desk-http', async (importOriginal) => ({
  ...(await importOriginal<ModuleDeskHttp>()),
  requireDeskActor: mocks.guard,
}));
vi.mock('@/lib/support/tickets/desk-store', async (importOriginal) => ({
  ...(await importOriginal<ModuleDeskStore>()),
  listDeskInbox: mocks.inbox,
  readDeskCase: mocks.readCase,
}));
vi.mock('@/lib/support/actions/refund-review', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibSupportActionsRefundReview>()),
  getRefundReviewForTicket: mocks.review,
}));

import { GET as LIST } from '../route';
import { GET as READ } from '../[ticketId]/route';

const ROW = {
  ticketId: TICKET,
  reference: 'AGI-20261213-ABCDEF12',
  conversationId: '5b4a4c1e-6f3b-4c0a-9f36-6b3e1f2a7c56',
  title: `${CANARY}: I was charged twice`,
  customer: { userId: 'user_c', displayName: 'Casey', email: null, plan: 'Premium' },
  category: 'refund',
  lastCustomerMessagePreview: `${CANARY} preview`,
};
const CASE = {
  ...ROW,
  handover: { issue: `Customer's words: ${CANARY}`, summary: CANARY },
  diagnostics: null,
};
const REVIEW = {
  requestId: 'req_1',
  ticketId: TICKET,
  status: 'pending',
  reason: 'duplicate_charge',
  reasonLabel: 'I was charged twice',
  details: 'Charged twice for December; please refund one.',
  chargeKind: 'plan',
  chargeAmountCents: 2500,
  chargeCurrency: 'usd',
  assessment: 'needs_review',
};

describe('the refund review views Finance reads', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.guard.mockResolvedValue({
      userId: 'user_finance',
      staff: { kind: 'staff', role: 'finance' },
    });
    mocks.inbox.mockResolvedValue({ cases: [ROW], nextCursor: null });
    mocks.readCase.mockResolvedValue(CASE);
    mocks.review.mockResolvedValue(REVIEW);
  });

  it('lists reviews with the money and no customer words', async () => {
    const response = await LIST(
      new NextRequest('https://agiworkforce.com/api/support/staff/refund-reviews'),
    );
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).not.toContain(CANARY);
    const body = JSON.parse(text) as {
      reviews: { case: { title: string }; issue: string; review: { chargeAmountCents: number } }[];
    };
    expect(body.reviews[0]?.review.chargeAmountCents).toBe(2500);
    expect(body.reviews[0]?.case.title).toBe('Refund request: I was charged twice');
    expect(body.reviews[0]?.issue).toBe('Refund of a plan payment requested: I was charged twice.');
    // What the customer wrote on the refund request itself is for this decision.
    expect(text).toContain('Charged twice for December; please refund one.');
  });

  it('reads one review with the money and no customer words', async () => {
    const response = await READ(
      new NextRequest(`https://agiworkforce.com/api/support/staff/refund-reviews/${TICKET}`),
      { params: Promise.resolve({ ticketId: TICKET }) },
    );
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).not.toContain(CANARY);
    expect(text).toContain('2500');
    expect(text).toContain('Charged twice for December; please refund one.');
  });
});
