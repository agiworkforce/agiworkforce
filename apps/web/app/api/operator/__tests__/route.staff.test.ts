import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  PINO_LEVELS: vi.fn(),
  loggerOptions: vi.fn(),
  resolveLogLevel: vi.fn(),
  shouldUsePrettyLogTransport: vi.fn(),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  requireCsrfToken: vi.fn(async () => null),
}));

const who = vi.hoisted(() => ({ id: 'operator_1' }));
vi.mock('@clerk/nextjs/server', () => ({ auth: vi.fn(async () => ({ userId: who.id })) }));
vi.mock('@/lib/api-auth', () => ({
  getClerkAuthorizedParties: vi.fn(),
  getCookieSessionAuthUser: vi.fn(),
  getOptionalAuthUser: vi.fn(),
  getSuspendedAccountUser: vi.fn(),
  isAccountUnavailableError: vi.fn(),
  getClerkAuthUser: vi.fn(async () => ({ userId: who.id })),
  assertAccountActive: vi.fn(async () => {}),
  getSessionHolder: vi.fn(),
}));
vi.mock('@/lib/server/account-security/gate', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  assertAccountSecurity: vi.fn(async () => undefined),
  isPasskeyRequiredError: vi.fn(() => false),
  PasskeyRequiredError: class PasskeyRequiredError extends Error {},
  subjectSessionPassesAccountSecurity: vi.fn(async () => true),
}));

// Who the staff console resolves each signed-in account to. The real capability
// registry and the real guard run on top of this.
const staff = vi.hoisted(() => ({ roles: new Map<string, string>() }));
vi.mock('@/lib/server/staff-access', () => ({
  STAFF_IDENTITY_CACHE_TTL_MS: vi.fn(),
  clearStaffIdentityCache: vi.fn(),
  resolveStaffContext: vi.fn(async (userId: string) => {
    if (userId === 'operator_1') return { kind: 'platform_admin' };
    const role = staff.roles.get(userId);
    return role ? { kind: 'staff', role, email: `${userId}@agiworkforce.com` } : null;
  }),
}));

const audits = vi.hoisted(() => [] as Array<Record<string, unknown>>);
const securityEvents = vi.hoisted(() => [] as Array<Record<string, unknown>>);
const securityOptions = vi.hoisted(() => [] as Array<Record<string, unknown> | undefined>);
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  recordAuditEvent: vi.fn(async (event: Record<string, unknown>) => {
    audits.push(event);
  }),
  logSecurityEvent: vi.fn(
    async (event: Record<string, unknown>, options?: Record<string, unknown>) => {
      securityEvents.push(event);
      securityOptions.push(options);
    },
  ),
  BLOCK_APPEAL_PATH: '/support',
  logAuthFailure: vi.fn(async () => undefined),
  logRateLimitExceeded: vi.fn(),
}));

// A database that behaves like the real one where the limits depend on it: the
// per-day counter lives in a table a transaction can roll back, and a handle
// inside a transaction refuses to open another one.
const database = vi.hoisted(() => {
  const state = {
    limits: {
      support_grant_max_microusd: 50_000_000,
      support_money_total_microusd_per_day: 100_000_000,
      support_usage_resets_per_day: 20,
      finance_grant_max_microusd: 500_000_000,
      finance_refund_max_microusd: 100_000_000,
      finance_money_total_microusd_per_day: 1_000_000_000,
      finance_plan_changes_per_day: 20,
      test_account_override_days: 30,
    } as Record<string, number>,
    used: new Map<string, number>(),
    log: [] as Array<{ handle: string; kind: 'read-limits' | 'reserve' | 'other' }>,
    transactions: 0,
  };
  function handle(label: string): Record<string, unknown> {
    const self: Record<string, unknown> = {
      label,
      query: vi.fn(async (sql: string, params: unknown[] = []) => {
        if (sql.includes('from public.staff_limits')) {
          state.log.push({ handle: label, kind: 'read-limits' });
          return [state.limits];
        }
        if (sql.includes('staff_limit_usage')) {
          state.log.push({ handle: label, kind: 'reserve' });
          const key = `${String(params[0])}|${String(params[1])}`;
          const used = state.used.get(key) ?? 0;
          const amount = Number(params[3]);
          if (used + amount > Number(params[2])) return [];
          state.used.set(key, used + amount);
          return [{ used: used + amount, usage_day: '2026-12-08' }];
        }
        state.log.push({ handle: label, kind: 'other' });
        return [];
      }),
      execute: vi.fn(async () => 0),
      transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
        if (label !== 'root') throw new Error('nested transactions are not supported');
        state.transactions += 1;
        const snapshot = new Map(state.used);
        try {
          return await fn(handle(`tx${state.transactions}`));
        } catch (error) {
          state.used = snapshot;
          throw error;
        }
      }),
    };
    return self;
  }
  return { state, root: handle('root'), handle };
});
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getNeonDb: () => database.root,
}));

const stepUp = vi.hoisted(() => ({ requireStepUp: vi.fn(async () => ({})) }));
vi.mock('@/lib/server/step-up-auth', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  requireStepUp: stepUp.requireStepUp,
}));

const storage = vi.hoisted(() => ({ getPrivateObject: vi.fn() }));
vi.mock('@/lib/server/object-storage', () => storage);

const metrics = vi.hoisted(() => ({
  previewBulkUsageReset: vi.fn(),
  resetAllUsersUsage: vi.fn(),
  grantBonusCredits: vi.fn(),
  resetUserUsage: vi.fn(),
  readOperatorOverview: vi.fn(),
  readRecentUsers: vi.fn(),
}));
const inbox = vi.hoisted(() => ({ readFeedbackInbox: vi.fn() }));
vi.mock('@/features/admin/services/feedback-inbox', () => inbox);
vi.mock('@/features/admin/services/operator-metrics', () => metrics);

vi.mock('@/features/admin/services/founder-feedback', () => ({
  setFeedbackTriageStatus: vi.fn(),
  openTicketFromFeedback: vi.fn(),
}));

const accounts = vi.hoisted(() => ({
  MAX_OPERATOR_RESETS_PER_GRANT: 10,
  lookupFounderAccount: vi.fn(),
  listResetPromotionOptions: vi.fn(),
  grantOperatorBankedResets: vi.fn(),
  applyBankedResetForAccount: vi.fn(),
}));
vi.mock('@/features/admin/services/founder-accounts', () => accounts);

const kpis = vi.hoisted(() => ({ readFounderKpis: vi.fn() }));
vi.mock('@/features/admin/services/founder-kpis', () => kpis);

const costs = vi.hoisted(() => ({ readOperatorCosts: vi.fn() }));
vi.mock('@/features/admin/services/operator-cost-metrics', () => costs);

import { PLATFORM_ADMIN_ENV_VAR } from '@/features/admin/lib/platform-admin-access';

process.env[PLATFORM_ADMIN_ENV_VAR] = 'operator_1';

import { NextRequest } from 'next/server';
import {
  RESET_ALL_STEP_UP_RESOURCE,
  BULK_RESET_CONFIRMATION,
} from '@/features/admin/lib/operator-actions';
import { sanitizeAuditDetail } from '@/lib/security-audit';
import { StepUpRequiredError } from '@/lib/server/step-up-auth';
import { creditGrantResource, usageResetResource } from '@/features/admin/lib/step-up-resources';
import { GET, POST } from '../route';

function get(query: string): NextRequest {
  return new NextRequest(`http://localhost:3000/api/operator?${query}`);
}

function post(body: unknown, raw?: string): NextRequest {
  return new NextRequest('http://localhost:3000/api/operator', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: raw ?? JSON.stringify(body),
  });
}

function signIn(id: string, role?: string): void {
  who.id = id;
  if (role) staff.roles.set(id, role);
}

const TARGET = 'user_target';
const ACCOUNT = {
  id: TARGET,
  email: 'ada@example.com',
  displayName: 'Ada',
  accountStatus: 'active',
  createdAt: '2026-11-01T00:00:00.000Z',
  planTier: 'plus',
  subscriptionStatus: 'active',
  creditsAllocated: 1000,
  creditsUsed: 400,
  periodEnd: '2026-12-01T00:00:00.000Z',
  bankedResets: 1,
  resets: [],
  ledger: [
    {
      id: 'tx_1',
      type: 'reset',
      credits: 400,
      description: null,
      source: 'operator_dashboard_reset',
      at: '2026-11-20T00:00:00.000Z',
    },
  ],
  feedbackCount: 2,
  openTickets: 1,
  workspaces: [{ id: 'org_1', name: 'Acme', role: 'member' }],
  upgradeAccessOverride: false,
};

function usedToday(userId: string, key: string): number {
  return database.state.used.get(`${userId}|${key}`) ?? 0;
}

beforeEach(() => {
  vi.clearAllMocks();
  audits.length = 0;
  securityEvents.length = 0;
  securityOptions.length = 0;
  staff.roles.clear();
  who.id = 'operator_1';
  database.state.used = new Map();
  database.state.log = [];
  database.state.transactions = 0;
  database.state.limits = {
    support_grant_max_microusd: 50_000_000,
    support_money_total_microusd_per_day: 100_000_000,
    support_usage_resets_per_day: 20,
    finance_grant_max_microusd: 500_000_000,
    finance_refund_max_microusd: 100_000_000,
    finance_money_total_microusd_per_day: 1_000_000_000,
    finance_plan_changes_per_day: 20,
    test_account_override_days: 30,
  };
  stepUp.requireStepUp.mockResolvedValue({});
  metrics.resetUserUsage.mockResolvedValue({ reset: true, clearedCredits: 1_000 });
  metrics.resetAllUsersUsage.mockResolvedValue({ affectedUsers: 3, clearedCredits: 2468 });
  metrics.previewBulkUsageReset.mockResolvedValue({ affectedUsers: 3, clearedCredits: 2468 });
  metrics.grantBonusCredits.mockResolvedValue({
    granted: true,
    grantId: 'grant_1',
    credits: 2_000,
    expiresAt: '2026-12-26T00:00:00.000Z',
  });
  accounts.lookupFounderAccount.mockResolvedValue(ACCOUNT);
  accounts.listResetPromotionOptions.mockResolvedValue([
    { id: 'goodwill', description: 'Goodwill', plans: ['plus'], resetValidDays: 30 },
  ]);
  accounts.grantOperatorBankedResets.mockImplementation(async (input: { count: number }) => ({
    granted: input.count,
    expiresAt: '2026-12-30T00:00:00.000Z',
    referenceId: 'operator-1',
  }));
  accounts.applyBankedResetForAccount.mockResolvedValue({
    status: 'applied',
    grantId: 'grant_9',
    promotionId: 'goodwill',
    appliedAt: '2026-12-08T00:00:00.000Z',
    refreshedCredits: 10,
  });
  metrics.readOperatorOverview.mockResolvedValue({
    users: { total: 10, last7: 2, last30: 5 },
    subscriptions: { byTier: [{ tier: 'plus', status: 'active', count: 3 }] },
    feedback: { total: 4, last7: 1 },
    beta: { pending: 1, approved: 2, rejected: 0 },
    growth: [{ day: '2026-12-01', signups: 2 }],
  });
  inbox.readFeedbackInbox.mockResolvedValue({
    feedback: [{ id: 'f1', userId: 'user_1' }],
    nextCursor: null,
  });
  metrics.readRecentUsers.mockResolvedValue([{ id: TARGET }]);
  kpis.readFounderKpis.mockResolvedValue({
    windowDays: 30,
    generatedAt: '2026-12-08T00:00:00.000Z',
    signups: { state: 'value', value: { total: 1, last7: 1, last30: 1 } },
    activeAccounts: { state: 'empty' },
    paying: { state: 'empty' },
    money: {
      state: 'value',
      value: { revenueUsd: 10, creditsUsed: 1, providerCostUsd: 2, grossMargin: 0.8 },
    },
    toolErrors: { state: 'empty' },
    queues: { state: 'empty' },
    waitlist: { state: 'empty' },
  });
  costs.readOperatorCosts.mockResolvedValue({
    windows: [
      {
        days: 7,
        from: 'a',
        to: 'b',
        cogs: {
          providerCostCents: 100,
          billedCents: 900,
          grossMarginCents: 800,
          refundCents: 5,
          cacheReadUnits: 7,
        },
        tasks: { deliveredTasks: 1 },
        activeAccounts: 1,
        costPerActiveAccountCents: 100,
        costWithNoAccountCents: 0,
      },
    ],
    organizations: [
      {
        organizationId: 'org_1',
        organizationName: 'Acme',
        providerCostCents: 50,
        membersWithSpend: 2,
        ceilingMicrousd: 1,
        settledMicrousd: 2,
        topMembers: [{ userId: 'user_1' }],
      },
    ],
  });
});

describe('who reaches an operator view', () => {
  it('answers 404 to an account with no role, on reads and writes alike', async () => {
    who.id = 'customer_1';
    expect((await GET(get('view=account&q=x'))).status).toBe(404);
    expect((await POST(post({ action: 'reset-usage', userId: TARGET }))).status).toBe(404);
    expect(accounts.lookupFounderAccount).not.toHaveBeenCalled();
    expect(metrics.resetUserUsage).not.toHaveBeenCalled();
  });

  it('answers 404, not 400, to a malformed body from an account with no role', async () => {
    who.id = 'customer_1';
    expect((await POST(post(null, '{not json'))).status).toBe(404);
    expect((await POST(post({ action: 'drop-tables' }))).status).toBe(404);
  });

  it('reports a malformed body to the CEO once the guard has passed', async () => {
    expect((await POST(post(null, '{not json'))).status).toBe(400);
  });

  it('keeps an unmapped action to the CEO, whatever role is asking', async () => {
    signIn('staff_support', 'support');
    expect((await POST(post({ action: 'refresh-plugin-directory' }))).status).toBe(404);
    expect((await POST(post({ action: 'drop-tables' }))).status).toBe(404);
  });

  it('refuses a role without the capability with 404, for views and actions', async () => {
    signIn('staff_ops', 'operations');
    expect((await GET(get('view=account&q=x'))).status).toBe(404);
    expect((await GET(get('view=feedback'))).status).toBe(404);
    signIn('staff_finance', 'finance');
    expect((await POST(post({ action: 'reset-usage', userId: TARGET }))).status).toBe(404);
    expect((await GET(get('view=feedback'))).status).toBe(404);
    expect((await GET(get('view=users'))).status).toBe(404);
    expect(metrics.resetUserUsage).not.toHaveBeenCalled();
  });

  it('keeps the fleet-wide reset and its preview to the CEO', async () => {
    signIn('staff_support', 'support');
    expect((await POST(post({ action: 'preview-reset-all' }))).status).toBe(404);
    expect(
      (await POST(post({ action: 'reset-all-usage', confirm: BULK_RESET_CONFIRMATION }))).status,
    ).toBe(404);
    expect(metrics.resetAllUsersUsage).not.toHaveBeenCalled();
  });
});

describe('usage resets for one account', () => {
  it('lets the CEO reset, takes no slot, and audits the actor, target, before and after', async () => {
    const res = await POST(post({ action: 'reset-usage', userId: TARGET }));
    expect(res.status).toBe(200);
    expect(usedToday('operator_1', 'support_usage_resets_per_day')).toBe(0);
    expect(securityEvents.at(-1)).toMatchObject({
      userId: 'operator_1',
      eventType: 'admin_action',
      details: {
        action: 'reset-usage',
        actorRole: 'platform_admin',
        target: TARGET,
        before: ['credits_used=1000'],
        after: ['credits_used=0'],
      },
    });
  });

  it('lets Support reset within twenty a day and refuses the twenty-first, naming the CEO', async () => {
    signIn('staff_support', 'support');
    for (let n = 0; n < 20; n += 1) {
      expect((await POST(post({ action: 'reset-usage', userId: TARGET }))).status).toBe(200);
    }
    const refused = await POST(post({ action: 'reset-usage', userId: TARGET }));
    expect(refused.status).toBe(403);
    const body = (await refused.json()) as { error: { message: string } };
    expect(body.error.message).toMatch(/CEO/);
    expect(metrics.resetUserUsage).toHaveBeenCalledTimes(20);
    expect(usedToday('staff_support', 'support_usage_resets_per_day')).toBe(20);
  });

  it('reads the limit from the store, so a lowered limit applies at once', async () => {
    signIn('staff_support', 'support');
    database.state.limits['support_usage_resets_per_day'] = 1;
    expect((await POST(post({ action: 'reset-usage', userId: TARGET }))).status).toBe(200);
    expect((await POST(post({ action: 'reset-usage', userId: TARGET }))).status).toBe(403);
  });

  it('counts on the same transaction handle that writes the reset', async () => {
    signIn('staff_support', 'support');
    await POST(post({ action: 'reset-usage', userId: TARGET }));
    const reserve = database.state.log.find((entry) => entry.kind === 'reserve');
    const [, , handle] = metrics.resetUserUsage.mock.calls[0] as [
      string,
      string,
      { label: string },
    ];
    expect(reserve?.handle).toBe(handle.label);
    expect(handle.label).not.toBe('root');
    expect(database.state.log.some((e) => e.handle === 'root' && e.kind === 'reserve')).toBe(false);
  });

  it('does not spend a slot on an account with no credit period', async () => {
    signIn('staff_support', 'support');
    metrics.resetUserUsage.mockResolvedValue({ reset: false, clearedCredits: 0 });
    const res = await POST(post({ action: 'reset-usage', userId: TARGET }));
    expect(res.status).toBe(200);
    expect(usedToday('staff_support', 'support_usage_resets_per_day')).toBe(0);
  });

  it('refuses without a step-up proof, tells the page which action to confirm, and writes nothing', async () => {
    signIn('staff_support', 'support');
    stepUp.requireStepUp.mockRejectedValue(new StepUpRequiredError('admin.usage_reset', 'missing'));
    const res = await POST(post({ action: 'reset-usage', userId: TARGET }));
    expect(res.status).toBe(403);
    const body = (await res.json()) as {
      error: { code: string; details: { action: string; consequence: string } };
    };
    expect(body.error.code).toBe('STEP_UP_REQUIRED');
    expect(body.error.details.action).toBe('admin.usage_reset');
    expect(body.error.details.consequence).toMatch(
      /Usage limits reset for one account or everyone\. This can['’]t be undone\./,
    );
    expect(metrics.resetUserUsage).not.toHaveBeenCalled();
    expect(usedToday('staff_support', 'support_usage_resets_per_day')).toBe(0);
    expect(securityEvents).toHaveLength(0);
  });

  it('writes the audit record on the transaction that writes the reset, as a required record', async () => {
    signIn('staff_support', 'support');
    await POST(post({ action: 'reset-usage', userId: TARGET }));
    const [, , handle] = metrics.resetUserUsage.mock.calls[0] as [string, string, unknown];
    expect(securityOptions.at(-1)).toMatchObject({ required: true, db: handle });
  });

  it('fails the reset and gives back its slot when the audit record cannot be written', async () => {
    signIn('staff_support', 'support');
    const { logSecurityEvent } = await import('@/lib/security-audit');
    vi.mocked(logSecurityEvent).mockRejectedValueOnce(new Error('audit table down'));

    const res = await POST(post({ action: 'reset-usage', userId: TARGET }));

    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(usedToday('staff_support', 'support_usage_resets_per_day')).toBe(0);
  });

  it('binds the proof to the target account and the actor', async () => {
    signIn('staff_support', 'support');
    await POST(post({ action: 'reset-usage', userId: TARGET }));
    expect(stepUp.requireStepUp).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'staff_support',
        action: 'admin.usage_reset',
        resourceId: usageResetResource(TARGET),
      }),
    );
  });

  it('records the staff role in an audit entry that survives the audit sanitiser', async () => {
    signIn('staff_support', 'support');
    await POST(post({ action: 'feedback-status' }));
    await GET(get('view=feedback'));
    const read = audits.find((event) => event['eventType'] === 'data_accessed');
    const detail = sanitizeAuditDetail(read?.['detail'] as never);
    expect(detail['actorRole']).toBe('support');
  });
});

describe('credit grants', () => {
  const grant = (amountMicrousd: number) =>
    post({ action: 'grant-credits', userId: TARGET, amountMicrousd, reason: 'Outage' });

  it('lets Support grant up to its limit, exactly', async () => {
    signIn('staff_support', 'support');
    expect((await POST(grant(50_000_000))).status).toBe(200);
    expect(stepUp.requireStepUp).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'admin.credit_grant',
        resourceId: creditGrantResource(TARGET, 50_000_000),
      }),
    );
    expect(securityEvents.at(-1)).toMatchObject({
      details: {
        action: 'grant-credits',
        actorRole: 'support',
        limit_key: 'support_grant_max_microusd',
        limit_max: 50_000_000,
        before: ['bonus_grant=null'],
      },
    });
  });

  it('refuses a Support grant above its limit before asking for a proof', async () => {
    signIn('staff_support', 'support');
    const res = await POST(grant(50_000_001));
    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: { message: string } };
    expect(body.error.message).toMatch(/CEO/);
    expect(stepUp.requireStepUp).not.toHaveBeenCalled();
    expect(metrics.grantBonusCredits).not.toHaveBeenCalled();
  });

  it('lets Finance grant up to its larger limit and no more', async () => {
    signIn('staff_finance', 'finance');
    expect((await POST(grant(500_000_000))).status).toBe(200);
    database.state.limits['finance_grant_max_microusd'] = 100_000_000;
    expect((await POST(grant(100_000_001))).status).toBe(403);
  });

  it('lets the CEO grant above a role limit, up to the per-request ceiling', async () => {
    expect((await POST(grant(500_000_000))).status).toBe(200);
    expect((await POST(grant(500_000_001))).status).toBeGreaterThanOrEqual(400);
    expect(metrics.grantBonusCredits).toHaveBeenCalledTimes(1);
  });

  it('refuses without a step-up proof and grants nothing', async () => {
    signIn('staff_finance', 'finance');
    stepUp.requireStepUp.mockRejectedValue(
      new StepUpRequiredError('admin.credit_grant', 'missing'),
    );
    expect((await POST(grant(1_000_000))).status).toBe(403);
    expect(metrics.grantBonusCredits).not.toHaveBeenCalled();
  });
});

describe('banked resets count against the same daily limit', () => {
  const bank = (count: number) =>
    post({
      action: 'grant-banked-reset',
      userId: TARGET,
      promotionId: 'goodwill',
      count,
      reason: 'Outage',
    });

  it('counts every reset banked, so two grants of ten fill the day and a third is refused', async () => {
    signIn('staff_support', 'support');
    expect((await POST(bank(10))).status).toBe(200);
    expect((await POST(bank(10))).status).toBe(200);
    expect(usedToday('staff_support', 'support_usage_resets_per_day')).toBe(20);
    expect((await POST(bank(1))).status).toBe(403);
    expect(accounts.grantOperatorBankedResets).toHaveBeenCalledTimes(2);
  });

  it('refuses a grant that would pass the limit whole and leaves the count where it was', async () => {
    signIn('staff_support', 'support');
    database.state.used.set('staff_support|support_usage_resets_per_day', 15);
    expect((await POST(bank(10))).status).toBe(403);
    expect(usedToday('staff_support', 'support_usage_resets_per_day')).toBe(15);
    expect(accounts.grantOperatorBankedResets).not.toHaveBeenCalled();
  });

  it('writes the grant on the counting transaction and audits before and after with the role', async () => {
    signIn('staff_support', 'support');
    await POST(bank(2));
    const [, handle] = accounts.grantOperatorBankedResets.mock.calls[0] as [
      unknown,
      { label: string },
    ];
    expect(handle.label).not.toBe('root');
    expect(audits.at(-1)).toMatchObject({
      eventType: 'usage_limit_reset_applied',
      detail: {
        actorRole: 'support',
        changesBefore: ['banked_resets_granted=0'],
        changesAfter: ['banked_resets_granted=2'],
      },
    });
  });

  it('refuses without a step-up proof', async () => {
    signIn('staff_support', 'support');
    stepUp.requireStepUp.mockRejectedValue(new StepUpRequiredError('admin.usage_reset', 'missing'));
    expect((await POST(bank(1))).status).toBe(403);
    expect(accounts.grantOperatorBankedResets).not.toHaveBeenCalled();
  });

  it('uses a reset inside one transaction even though the service opens its own', async () => {
    signIn('staff_support', 'support');
    accounts.applyBankedResetForAccount.mockImplementation(
      async (
        _id: string,
        handle: { transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> },
      ) =>
        handle.transaction(async () => ({
          status: 'applied',
          grantId: 'grant_9',
          promotionId: 'goodwill',
          appliedAt: '2026-12-08T00:00:00.000Z',
          refreshedCredits: 1,
        })),
    );
    const res = await POST(post({ action: 'use-banked-reset', userId: TARGET }));
    expect(res.status).toBe(200);
    expect(usedToday('staff_support', 'support_usage_resets_per_day')).toBe(1);
    expect(database.state.transactions).toBe(1);
  });

  it('gives the slot back when the account refuses the reset', async () => {
    signIn('staff_support', 'support');
    accounts.applyBankedResetForAccount.mockResolvedValue({
      status: 'refused',
      reason: 'not_near_limit',
    });
    const res = await POST(post({ action: 'use-banked-reset', userId: TARGET }));
    expect(res.status).toBe(200);
    expect(usedToday('staff_support', 'support_usage_resets_per_day')).toBe(0);
    expect(audits.at(-1)).toMatchObject({
      outcome: 'denied',
      detail: { status: 'refused', actorRole: 'support' },
    });
  });
});

describe('the fleet-wide reset', () => {
  it('asks for a proof bound to the whole fleet and audits the role, before and after', async () => {
    const res = await POST(post({ action: 'reset-all-usage', confirm: BULK_RESET_CONFIRMATION }));
    expect(res.status).toBe(200);
    expect(stepUp.requireStepUp).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'admin.usage_reset',
        resourceId: RESET_ALL_STEP_UP_RESOURCE,
      }),
    );
    expect(securityEvents.at(-1)).toMatchObject({
      details: { actorRole: 'platform_admin', after: ['accounts_with_usage=0', 'credits_used=0'] },
    });
  });

  it('refuses without a proof and clears nothing', async () => {
    stepUp.requireStepUp.mockRejectedValue(new StepUpRequiredError('admin.usage_reset', 'missing'));
    const res = await POST(post({ action: 'reset-all-usage', confirm: BULK_RESET_CONFIRMATION }));
    expect(res.status).toBe(403);
    expect(metrics.resetAllUsersUsage).not.toHaveBeenCalled();
  });
});

describe('account lookup by role', () => {
  it('gives Support the whole lookup, the reset promotions and the ledger', async () => {
    signIn('staff_support', 'support');
    const body = (await (await GET(get('view=account&q=ada'))).json()) as {
      account: Record<string, unknown>;
      resetPromotions: unknown[];
      viewer: { role: string; capabilities: string[] };
    };
    expect(body.account['workspaces']).toEqual(ACCOUNT.workspaces);
    expect(body.account['feedbackCount']).toBe(2);
    expect(body.account['ledger']).toEqual(ACCOUNT.ledger);
    expect(body.resetPromotions).toHaveLength(1);
    expect(body.viewer.role).toBe('support');
    expect(body.viewer.capabilities).toContain('usage.reset_one');
    expect(audits.at(-1)).toMatchObject({
      eventType: 'data_accessed',
      detail: {
        resourceType: 'account',
        targetUserId: TARGET,
        actorRole: 'support',
        scope: 'full',
      },
    });
  });

  it('gives Finance billing and the ledger only, with no profile, feedback or workspace fields', async () => {
    signIn('staff_finance', 'finance');
    const body = (await (await GET(get('view=account&q=ada'))).json()) as {
      account: Record<string, unknown>;
      resetPromotions: unknown[];
      viewer: { capabilities: string[] };
    };
    expect(Object.keys(body.account).sort()).toEqual(
      [
        'bankedResets',
        'creditsAllocated',
        'creditsUsed',
        'email',
        'id',
        'ledger',
        'periodEnd',
        'planTier',
        'resets',
        'subscriptionStatus',
        'upgradeAccessOverride',
      ].sort(),
    );
    expect(body.resetPromotions).toEqual([]);
    expect(body.viewer.capabilities).not.toContain('usage.reset_one');
    expect(audits.at(-1)).toMatchObject({ detail: { actorRole: 'finance', scope: 'billing' } });
  });

  it('audits the account list a Support lookup reads, with the role', async () => {
    signIn('staff_support', 'support');
    expect((await GET(get('view=users'))).status).toBe(200);
    expect(audits.at(-1)).toMatchObject({
      eventType: 'data_accessed',
      detail: { resourceType: 'account_list', actorRole: 'support' },
    });
  });
});

describe('field filtering on the aggregate views', () => {
  async function overviewFor(role: string): Promise<Record<string, unknown>> {
    signIn(`staff_${role}`, role);
    const body = (await (await GET(get('view=overview'))).json()) as {
      overview: Record<string, unknown>;
    };
    return body.overview;
  }

  it('gives each role only the slice it holds', async () => {
    expect(Object.keys(await overviewFor('finance'))).toEqual(['subscriptions']);
    expect(Object.keys(await overviewFor('support'))).toEqual(['feedback']);
    expect(Object.keys(await overviewFor('operations'))).toEqual([]);
    expect(Object.keys(await overviewFor('analyst')).sort()).toEqual(
      ['beta', 'feedback', 'growth', 'subscriptions', 'users'].sort(),
    );
  });

  it('gives the CEO the whole overview', async () => {
    who.id = 'operator_1';
    const body = (await (await GET(get('view=overview'))).json()) as {
      overview: Record<string, unknown>;
    };
    expect(Object.keys(body.overview).sort()).toEqual(
      ['beta', 'feedback', 'growth', 'subscriptions', 'users'].sort(),
    );
  });

  it('withholds money from Engineering and feedback queues from Finance in the key numbers', async () => {
    signIn('staff_engineering', 'engineering');
    const engineering = (await (await GET(get('view=kpis'))).json()) as {
      kpis: Record<string, unknown>;
    };
    expect(Object.keys(engineering.kpis).sort()).toEqual(
      ['generatedAt', 'toolErrors', 'windowDays'].sort(),
    );
    signIn('staff_finance', 'finance');
    const finance = (await (await GET(get('view=kpis'))).json()) as {
      kpis: Record<string, unknown>;
    };
    expect(finance.kpis['money']).toBeDefined();
    expect(finance.kpis['queues']).toBeUndefined();
  });

  it('gives Engineering provider cost without revenue, margin or ceilings', async () => {
    signIn('staff_engineering', 'engineering');
    const body = (await (await GET(get('view=costs'))).json()) as {
      costs: {
        windows: Array<{ cogs: Record<string, unknown> }>;
        organizations: Array<Record<string, unknown>>;
      };
    };
    expect(body.costs.windows[0]?.cogs).toEqual({ providerCostCents: 100, cacheReadUnits: 7 });
    expect(Object.keys(body.costs.organizations[0] ?? {}).sort()).toEqual(
      ['membersWithSpend', 'organizationId', 'organizationName', 'providerCostCents'].sort(),
    );
  });

  it('gives Finance the full cost view', async () => {
    signIn('staff_finance', 'finance');
    const body = (await (await GET(get('view=costs'))).json()) as {
      costs: { windows: Array<{ cogs: Record<string, unknown> }> };
    };
    expect(body.costs.windows[0]?.cogs['billedCents']).toBe(900);
  });
});
