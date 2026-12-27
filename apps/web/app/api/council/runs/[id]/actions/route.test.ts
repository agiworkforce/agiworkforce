import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type SecurityAuditModule = typeof import('@/lib/security-audit');
type CouncilActionsModule = typeof import('@/lib/council/actions');
type CouncilStoreModule = typeof import('@/lib/council/store');

const mocks = vi.hoisted(() => ({
  scoped: vi.fn(),
  access: vi.fn(),
  audit: vi.fn(),
  act: vi.fn(),
  load: vi.fn(),
  view: vi.fn(),
}));

type RateLimitModule = typeof import('@/lib/rate-limit');
type CsrfModule = typeof import('@/lib/csrf');
type AdultEligibilityGateModule = typeof import('@/lib/server/adult-eligibility-gate');
type ViewModule = typeof import('@/lib/council/view');

type RlsDbModule = typeof import('@/lib/server/rls-db');

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: mocks.scoped,
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/security-audit', async (actual) => ({
  ...(await actual<SecurityAuditModule>()),
  recordAuditEvent: mocks.audit,
}));
vi.mock('@/lib/server/adult-eligibility-gate', async (importOriginal) => ({
  ...(await importOriginal<AdultEligibilityGateModule>()),
  buildAdultEligibilityGateResponse: vi.fn(async () => null),
}));
vi.mock('@/lib/server/terms-gate', () => ({
  checkTermsStanding: vi.fn(async () => ({})),
}));
vi.mock('@/lib/council/access', () => ({ readCouncilAccess: mocks.access }));
vi.mock('@/lib/council/actions', async (actual) => ({
  ...(await actual<CouncilActionsModule>()),
  applyCouncilAction: mocks.act,
}));
vi.mock('@/lib/council/store', async (actual) => ({
  ...(await actual<CouncilStoreModule>()),
  loadCouncil: mocks.load,
}));
vi.mock('@/lib/council/view', async (importOriginal) => ({
  ...(await importOriginal<ViewModule>()),
  viewCouncil: mocks.view,
  viewCouncilAgent: vi.fn(),
}));

import { POST } from './route';

const RUN = '3f0c7b0e-6a55-4d0c-9a0e-2f4a8f1f0a01';
const NEXT = '3f0c7b0e-6a55-4d0c-9a0e-2f4a8f1f0a09';

const send = (body: unknown) =>
  POST(
    new NextRequest(`http://localhost/api/council/runs/${RUN}/actions`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: RUN }) },
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.scoped.mockResolvedValue({ db: {}, userId: 'user_1', organizationId: null });
  mocks.access.mockResolvedValue({ allowed: true, planTier: 'max' });
  mocks.act.mockResolvedValue(RUN);
  mocks.load.mockImplementation(async (_db, key) => ({ runId: key.runId, agents: [] }));
  mocks.view.mockImplementation(async (_db, key) => ({ runId: key.runId }));
});

describe('what a person does to a council', () => {
  it.each([
    { action: 'resume' },
    { action: 'finish' },
    { action: 'approve_plan' },
    { action: 'continue' },
    { action: 'set_limit', spend: { unit: 'plan_percent', value: 10 } },
  ])('refuses “$action”, which spends, when they may not have one now', async (body) => {
    mocks.access.mockResolvedValue({
      allowed: false,
      planTier: 'free',
      reason: 'plan',
      message: 'Council is included in a paid plan.',
      code: 'plan_upgrade_required',
      status: 403,
    });
    expect((await send(body)).status).toBe(403);
    expect(mocks.act).not.toHaveBeenCalled();
  });

  it('always lets them pause or stop it', async () => {
    mocks.access.mockResolvedValue({ allowed: false, status: 403 });
    expect((await send({ action: 'pause' })).status).toBe(200);
    expect((await send({ action: 'cancel' })).status).toBe(200);
    expect(mocks.act).toHaveBeenCalledTimes(2);
  });

  it('turns away an action that does not exist, or one with more in it than it takes', async () => {
    expect((await send({ action: 'delete_everything' })).status).toBe(400);
    expect((await send({ action: 'message', body: '' })).status).toBe(400);
    expect(mocks.act).not.toHaveBeenCalled();
  });

  it('answers with the council that goes on, which is a new one after “continue”', async () => {
    mocks.act.mockResolvedValue(NEXT);
    const reply = await (await send({ action: 'continue' })).json();
    expect(reply).toEqual({ run: { runId: NEXT } });
    expect(mocks.audit.mock.calls.map(([event]) => [event.userId, event.detail])).toEqual([
      ['user_1', { resourceId: NEXT, status: 'council_continue' }],
    ]);
  });
});
