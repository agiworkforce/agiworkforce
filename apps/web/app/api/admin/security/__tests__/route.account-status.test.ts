import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

type StepUpAuthModule = typeof import('@/lib/server/step-up-auth');

vi.mock('@/lib/server/step-up-auth', async (importOriginal) => ({
  ...(await importOriginal<StepUpAuthModule>()),
  requireStepUp: (...args: unknown[]) => mockRequireStepUp(...args),
}));

const {
  mockAssertAccountActive,
  mockGetClerkAuthUser,
  mockExecute,
  mockGetUser,
  mockGetDashboardSummary,
  mockLogSecurityEvent,
  mockBanUser,
  mockUnbanUser,
  mockRecordAction,
  mockSettleStep,
  mockQueueRetry,
  mockRequireStepUp,
  mockQuery,
  mockRecordAuditEvent,
  stripe,
} = vi.hoisted(() => ({
  mockQuery: vi.fn(),
  mockRecordAuditEvent: vi.fn(),
  stripe: {
    subscriptions: { retrieve: vi.fn(), update: vi.fn() },
    subscriptionSchedules: { retrieve: vi.fn(), release: vi.fn() },
    invoices: { list: vi.fn(), update: vi.fn() },
  },
  mockRequireStepUp: vi.fn(),
  mockRecordAction: vi.fn(),
  mockSettleStep: vi.fn(),
  mockQueueRetry: vi.fn(),
  mockUnbanUser: vi.fn(),
  mockAssertAccountActive: vi.fn(),
  mockGetClerkAuthUser: vi.fn(),
  mockExecute: vi.fn(),
  mockGetUser: vi.fn(),
  mockGetDashboardSummary: vi.fn(),
  mockLogSecurityEvent: vi.fn(),
  mockBanUser: vi.fn(),
}));

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule7>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule6>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule5>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule4>()),
  recordAuditEvent: (...args: unknown[]) => mockRecordAuditEvent(...args),
  logSecurityEvent: (...args: unknown[]) => mockLogSecurityEvent(...args),
  BLOCK_APPEAL_PATH: '/support',
  logRateLimitExceeded: vi.fn(),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule3>()),
  getNeonDb: vi.fn(() => ({
    query: (...args: unknown[]) => mockQuery(...args),
    execute: (...args: unknown[]) => mockExecute(...args),
  })),
}));
vi.mock('@/lib/server/stripe-client', () => ({
  getStripeClient: () => stripe,
  getStripeClientOrNull: () => stripe,
}));
vi.mock('@/lib/server/admin-account-actions', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule2>()),
  recordAdminAccountAction: (...args: unknown[]) => mockRecordAction(...args),
  settleAccountProviderStep: (...args: unknown[]) => mockSettleStep(...args),
  queueAccountProviderStepRetry: (...args: unknown[]) => mockQueueRetry(...args),
}));
vi.mock('@/lib/services/security-monitoring-service', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule1>()),
  SecurityMonitoringService: {
    getDashboardSummary: (...args: unknown[]) => mockGetDashboardSummary(...args),
  },
}));
vi.mock('@clerk/nextjs/server', () => ({
  clerkClient: async () => ({
    users: {
      getUser: (...args: unknown[]) => mockGetUser(...args),
      banUser: (...args: unknown[]) => mockBanUser(...args),
      unbanUser: (...args: unknown[]) => mockUnbanUser(...args),
    },
  }),
}));

vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  getClerkAuthUser: (...args: unknown[]) => mockGetClerkAuthUser(...args),
  assertAccountActive: (...args: unknown[]) => mockAssertAccountActive(...args),
  getClerkAuthorizedParties: () =>
    (process.env['CLERK_AUTHORIZED_PARTIES'] ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
}));

import { GET, POST } from '../route';
import { createError } from '@/lib/errors';
import { PLATFORM_ADMIN_ENV_VAR } from '@/features/admin/lib/platform-admin-access';

const ADMIN_ID = 'user_admin_1';
const TARGET_ID = 'user_target_2';
const STEP = { actionId: 'action-1', userId: TARGET_ID };

function adminRequest(url: string, method: 'GET' | 'POST', body?: unknown) {
  return new Request(url, {
    method,
    headers: {
      authorization: 'Bearer test-admin-token',
      'content-type': 'application/json',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }) as never;
}

const originalAllowlist = process.env[PLATFORM_ADMIN_ENV_VAR];

beforeEach(() => {
  vi.clearAllMocks();
  process.env[PLATFORM_ADMIN_ENV_VAR] = ADMIN_ID;
  mockGetClerkAuthUser.mockResolvedValue({ userId: ADMIN_ID });
  mockGetUser.mockResolvedValue({ publicMetadata: { role: 'admin' } });
  mockAssertAccountActive.mockResolvedValue(undefined);
  mockGetDashboardSummary.mockResolvedValue({ metrics: {}, alerts: [], top_ips: [] });
  mockExecute.mockResolvedValue(undefined);
  mockLogSecurityEvent.mockResolvedValue(undefined);
  mockBanUser.mockResolvedValue(undefined);
  mockUnbanUser.mockResolvedValue(undefined);
  mockRecordAction.mockResolvedValue(STEP);
  mockSettleStep.mockResolvedValue(undefined);
  mockQueueRetry.mockResolvedValue(true);
  mockRequireStepUp.mockResolvedValue({});
  mockQuery.mockResolvedValue([]);
  mockRecordAuditEvent.mockResolvedValue(undefined);
});

afterEach(() => {
  if (originalAllowlist === undefined) {
    delete process.env[PLATFORM_ADMIN_ENV_VAR];
  } else {
    process.env[PLATFORM_ADMIN_ENV_VAR] = originalAllowlist;
  }
});

describe('GET /api/admin/security, suspended admin', () => {
  it('reads account status for the id proved by the token', async () => {
    await GET(adminRequest('https://app.test/api/admin/security', 'GET'));
    expect(mockAssertAccountActive).toHaveBeenCalledWith(ADMIN_ID);
  });

  it('refuses a suspended admin with 403 and never reaches the dashboard service', async () => {
    mockAssertAccountActive.mockRejectedValue(
      createError.forbidden('Your account has been suspended. Please contact support.'),
    );

    const response = await GET(adminRequest('https://app.test/api/admin/security', 'GET'));

    expect(response.status).toBe(403);
    expect(mockGetDashboardSummary).not.toHaveBeenCalled();
  });

  it('propagates the fail-closed 503 when the status lookup itself fails', async () => {
    mockAssertAccountActive.mockRejectedValue(
      createError.serviceUnavailable('Unable to verify account status. Please try again shortly.'),
    );

    const response = await GET(adminRequest('https://app.test/api/admin/security', 'GET'));

    expect(response.status).toBe(503);
    expect(mockGetDashboardSummary).not.toHaveBeenCalled();
  });
});

describe('POST /api/admin/security, suspended admin cannot act on other accounts', () => {
  it.each(['suspend-user', 'ban-user', 'reactivate-user'])(
    'refuses %s and writes no account_status row',
    async (action) => {
      mockAssertAccountActive.mockRejectedValue(createError.forbidden('suspended'));

      const response = await POST(
        adminRequest(`https://app.test/api/admin/security?action=${action}`, 'POST', {
          userId: TARGET_ID,
          reason: 'escalation test',
        }),
      );

      expect(response.status).toBe(403);
      expect(mockExecute).not.toHaveBeenCalled();
      expect(mockBanUser).not.toHaveBeenCalled();
      expect(mockLogSecurityEvent).not.toHaveBeenCalled();
    },
  );
});

describe('POST /api/admin/security, an active admin is unaffected', () => {
  it('still bans a target account and records the audit event', async () => {
    const response = await POST(
      adminRequest('https://app.test/api/admin/security?action=ban-user', 'POST', {
        userId: TARGET_ID,
        reason: 'abuse',
      }),
    );

    expect(response.status).toBe(200);
    expect(mockExecute).toHaveBeenCalledWith(expect.stringContaining("'banned'"), [TARGET_ID]);
    expect(mockLogSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({ userId: ADMIN_ID, eventType: 'admin_action' }),
      { required: true },
    );
    expect(mockRequireStepUp).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: ADMIN_ID,
        action: 'admin.account_status',
        resourceId: `account-status|ban-user|${TARGET_ID}`,
      }),
    );
  });

  it('changes nothing when the step-up proof is missing or stale', async () => {
    mockRequireStepUp.mockRejectedValueOnce(createError.forbidden('Confirm it is you.'));

    const response = await POST(
      adminRequest('https://app.test/api/admin/security?action=suspend-user', 'POST', {
        userId: TARGET_ID,
        reason: 'abuse',
      }),
    );

    expect(response.status).toBe(403);
    expect(mockExecute).not.toHaveBeenCalled();
    expect(mockBanUser).not.toHaveBeenCalled();
  });
});

describe('POST /api/admin/security reactivation reports the provider step', () => {
  function reactivate() {
    return POST(
      adminRequest('https://app.test/api/admin/security?action=reactivate-user', 'POST', {
        userId: TARGET_ID,
        reason: 'appeal upheld',
      }),
    );
  }

  it('says the reactivation is incomplete when the provider unban fails', async () => {
    mockUnbanUser.mockRejectedValue(new Error('provider unavailable'));

    const response = await reactivate();
    const body = (await response.json()) as Record<string, unknown>;

    expect(mockExecute).toHaveBeenCalledWith(expect.stringContaining("'active'"), [TARGET_ID]);
    expect(mockUnbanUser).toHaveBeenCalledWith(TARGET_ID);
    expect(body).toMatchObject({
      success: false,
      complete: false,
      provider_status: 'failed',
      account_status: 'active',
    });
    expect(String(body['message'])).not.toContain('has been reactivated');
    expect(mockLogSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        details: expect.objectContaining({ action: 'reactivate-user', providerStatus: 'failed' }),
      }),
    );
  });

  it('reports a completed reactivation when the provider unban succeeds', async () => {
    const response = await reactivate();

    expect(await response.json()).toMatchObject({
      success: true,
      complete: true,
      provider_status: 'completed',
      retry_queued: false,
      action_id: 'action-1',
      message: `User ${TARGET_ID} has been reactivated`,
    });
    expect(mockSettleStep).toHaveBeenCalledWith(expect.anything(), STEP, { ok: true });
    expect(mockQueueRetry).not.toHaveBeenCalled();
  });

  it('records the action and its provider step before calling the provider', async () => {
    await reactivate();

    expect(mockRecordAction).toHaveBeenCalledWith(expect.anything(), {
      userId: TARGET_ID,
      action: 'reactivate-user',
      accountStatus: 'active',
      providerSuspended: false,
      requestedByUserId: ADMIN_ID,
    });
    expect(mockRecordAction.mock.invocationCallOrder[0]).toBeLessThan(
      mockUnbanUser.mock.invocationCallOrder[0]!,
    );
  });

  it('stores the failed provider step and queues its retry', async () => {
    const failure = new Error('provider unavailable');
    mockUnbanUser.mockRejectedValue(failure);

    const body = (await (await reactivate()).json()) as Record<string, unknown>;

    expect(mockSettleStep).toHaveBeenCalledWith(expect.anything(), STEP, {
      ok: false,
      error: failure,
    });
    expect(mockQueueRetry).toHaveBeenCalledWith(expect.anything(), STEP);
    expect(body).toMatchObject({ complete: false, retry_queued: true, action_id: 'action-1' });
    expect(String(body['message'])).toContain('retried automatically');
  });

  it('asks the operator to resubmit when the action could not be stored', async () => {
    mockRecordAction.mockResolvedValue(null);
    mockUnbanUser.mockRejectedValue(new Error('provider unavailable'));

    const body = (await (await reactivate()).json()) as Record<string, unknown>;

    expect(mockQueueRetry).not.toHaveBeenCalled();
    expect(mockSettleStep).not.toHaveBeenCalled();
    expect(body).toMatchObject({ complete: false, retry_queued: false, action_id: null });
    expect(String(body['message'])).toContain('Submit again to retry it.');
  });

  it('still bans at the provider when the action could not be stored', async () => {
    mockRecordAction.mockResolvedValue(null);

    const response = await POST(
      adminRequest('https://app.test/api/admin/security?action=ban-user', 'POST', {
        userId: TARGET_ID,
        reason: 'abuse',
      }),
    );

    expect(mockBanUser).toHaveBeenCalledWith(TARGET_ID);
    expect(await response.json()).toMatchObject({ complete: true, provider_status: 'completed' });
  });
});

describe('POST /api/admin/security and the plan of the account', () => {
  const SUBSCRIPTION_ID = 'sub_target2';
  const TAG = 'account_suspension_stopped_renewal';

  function storedPlan(row: Record<string, unknown>) {
    mockQuery.mockImplementation(async (sql: string) =>
      sql.includes('from public.subscriptions')
        ? [
            {
              plan_tier: 'premium',
              status: 'active',
              stripe_customer_id: 'cus_target2',
              stripe_subscription_id: SUBSCRIPTION_ID,
              apple_original_transaction_id: null,
              google_purchase_token: null,
              current_period_end: null,
              ...row,
            },
          ]
        : [],
    );
  }

  function liveSubscription(patch: Record<string, unknown> = {}) {
    stripe.subscriptions.retrieve.mockResolvedValue({
      id: SUBSCRIPTION_ID,
      status: 'active',
      cancel_at_period_end: false,
      cancel_at: null,
      canceled_at: null,
      schedule: null,
      metadata: {},
      ...patch,
    });
  }

  async function act(action: string): Promise<Record<string, unknown>> {
    const response = await POST(
      adminRequest(`https://app.test/api/admin/security?action=${action}`, 'POST', {
        userId: TARGET_ID,
        reason: 'abuse',
      }),
    );
    expect(response.status).toBe(200);
    return (await response.json()) as Record<string, unknown>;
  }

  beforeEach(() => {
    storedPlan({});
    liveSubscription();
    stripe.subscriptions.update.mockImplementation(
      async (_id: string, patch: { cancel_at_period_end?: boolean }) => ({
        id: SUBSCRIPTION_ID,
        cancel_at_period_end: patch.cancel_at_period_end,
        canceled_at: patch.cancel_at_period_end ? 1_790_000_000 : null,
      }),
    );
    stripe.subscriptionSchedules.release.mockResolvedValue({});
  });

  it.each(['suspend-user', 'ban-user'])('stops the web renewal on %s', async (action) => {
    const body = await act(action);

    expect(stripe.subscriptions.update).toHaveBeenCalledTimes(1);
    expect(stripe.subscriptions.update).toHaveBeenCalledWith(
      SUBSCRIPTION_ID,
      { cancel_at_period_end: true, metadata: { [TAG]: STEP.actionId } },
      expect.anything(),
    );
    expect(mockExecute).toHaveBeenCalledWith(
      expect.stringContaining('set cancel_at_period_end = $3'),
      [TARGET_ID, SUBSCRIPTION_ID, true, expect.any(String)],
    );
    expect(body).toMatchObject({ complete: true, plan_status: 'stopped' });
    expect(String(body['message'])).toContain('no longer renews');
    expect(mockRecordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: TARGET_ID,
        eventType: 'plan_changed',
        detail: expect.objectContaining({ status: 'cancel_scheduled' }),
      }),
    );
  });

  it('stops a renewal that is being retried after a failed payment, and its retries', async () => {
    storedPlan({ status: 'past_due' });
    liveSubscription({ status: 'past_due' });
    stripe.invoices.list.mockImplementation(async function* () {
      yield { id: 'in_renewal', auto_advance: true };
    });

    const body = await act('suspend-user');

    expect(stripe.invoices.update).toHaveBeenCalledWith(
      'in_renewal',
      { auto_advance: false },
      expect.anything(),
    );
    expect(body).toMatchObject({ plan_status: 'stopped' });
    expect(String(body['message'])).not.toContain('already paid for');
  });

  it('removes a scheduled plan change to stop the renewal, and leaves no tag to undo it', async () => {
    liveSubscription({ schedule: 'sub_sched_2' });
    stripe.subscriptionSchedules.retrieve.mockResolvedValue({
      id: 'sub_sched_2',
      status: 'active',
      end_behavior: 'release',
      current_phase: { start_date: 1, end_date: 2 },
      phases: [{ start_date: 1 }, { start_date: 2 }],
    });

    const body = await act('suspend-user');

    expect(stripe.subscriptionSchedules.release).toHaveBeenCalledWith(
      'sub_sched_2',
      {},
      expect.anything(),
    );
    expect(stripe.subscriptions.update).toHaveBeenLastCalledWith(
      SUBSCRIPTION_ID,
      { cancel_at_period_end: true, metadata: { account_suspension_removed_change: '' } },
      expect.anything(),
    );
    expect(String(body['message'])).toContain('scheduled plan change was removed');
  });

  it('leaves a plan the customer already cancelled as it is', async () => {
    liveSubscription({ cancel_at_period_end: true });

    expect(await act('suspend-user')).toMatchObject({ plan_status: 'already_ending' });
    expect(stripe.subscriptions.update).not.toHaveBeenCalled();
  });

  it('says a store keeps charging, since only the customer can stop that', async () => {
    storedPlan({ stripe_subscription_id: null, apple_original_transaction_id: 'apple-1' });

    const body = await act('suspend-user');

    expect(body).toMatchObject({ complete: true, plan_status: 'store_billed' });
    expect(String(body['message'])).toContain('Apple');
    expect(stripe.subscriptions.retrieve).not.toHaveBeenCalled();
  });

  it('asks for a retry when the renewal could not be stopped, and still bans', async () => {
    stripe.subscriptions.update.mockRejectedValue(new Error('billing unavailable'));

    const body = await act('ban-user');

    expect(mockBanUser).toHaveBeenCalledWith(TARGET_ID);
    expect(body).toMatchObject({ success: false, complete: false, plan_status: 'failed' });
    expect(String(body['message'])).toContain('Submit again');
  });

  it('says so when the plan cannot be matched to a purchase', async () => {
    storedPlan({ stripe_subscription_id: null });

    expect(await act('suspend-user')).toMatchObject({ complete: false, plan_status: 'failed' });
  });

  it('never asks Stripe about an account with no paid plan', async () => {
    storedPlan({ plan_tier: 'free', status: 'none', stripe_subscription_id: null });

    expect(await act('suspend-user')).toMatchObject({ complete: true, plan_status: 'none' });
    expect(stripe.subscriptions.retrieve).not.toHaveBeenCalled();
  });

  it('turns renewal back on at reactivation when the suspension stopped it', async () => {
    liveSubscription({ cancel_at_period_end: true, metadata: { [TAG]: 'action-0' } });

    const body = await act('reactivate-user');

    expect(stripe.subscriptions.update).toHaveBeenCalledWith(
      SUBSCRIPTION_ID,
      { cancel_at_period_end: false, metadata: { [TAG]: '' } },
      expect.anything(),
    );
    expect(body).toMatchObject({ complete: true, plan_status: 'restored' });
  });

  it('does not renew a plan the customer cancelled before the suspension', async () => {
    liveSubscription({ cancel_at_period_end: true });

    expect(await act('reactivate-user')).toMatchObject({ complete: true, plan_status: 'none' });
    expect(stripe.subscriptions.update).not.toHaveBeenCalled();
  });
});

describe('the guard rejects non-operators before touching account status', () => {
  it('returns 404 for a signed-in org owner who is not on the allowlist', async () => {
    mockGetClerkAuthUser.mockResolvedValue({ userId: 'user_org_owner_2' });
    mockGetUser.mockResolvedValue({ publicMetadata: { role: 'owner' } });

    const response = await GET(adminRequest('https://app.test/api/admin/security', 'GET'));

    expect(response.status).toBe(404);
    expect(mockAssertAccountActive).not.toHaveBeenCalled();
    expect(mockGetDashboardSummary).not.toHaveBeenCalled();
  });

  it('propagates 401 when no credential is presented', async () => {
    mockGetClerkAuthUser.mockRejectedValue(createError.unauthorized());

    const response = await GET(
      new Request('https://app.test/api/admin/security', { method: 'GET' }) as never,
    );

    expect(response.status).toBe(401);
    expect(mockAssertAccountActive).not.toHaveBeenCalled();
  });
});

type ImportedModule7 = typeof import('@/lib/rate-limit');
type ImportedModule6 = typeof import('@/lib/csrf');
type ImportedModule5 = typeof import('@/lib/logger');
type ImportedModule4 = typeof import('@/lib/security-audit');
type ImportedModule3 = typeof import('@/lib/server/neon-db');
type ImportedModule2 = typeof import('@/lib/server/admin-account-actions');
type ImportedModule1 = typeof import('@/lib/services/security-monitoring-service');
type ImportedModule0 = typeof import('@/lib/api-auth');
