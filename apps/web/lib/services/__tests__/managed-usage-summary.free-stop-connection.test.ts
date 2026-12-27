import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DataLayerConfigError, type DatabaseAdapter } from '@agiworkforce/data-layer';

type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');
type LoggerModule = typeof import('@/lib/logger');
type PromotionModule = typeof import('@/lib/services/usage-limit-promotion-service');
type RollingUsageModule = typeof import('@/lib/server/rolling-usage');
type FreeTrialModule = typeof import('@/lib/services/free-trial-service');
type BonusCreditModule = typeof import('@/lib/services/bonus-credit-service');
type CreditServiceModule = typeof import('@/lib/services/credit-service');

/**
 * Which connection the Free admission preview runs on. The preview function
 * (0485) answers only for the account its connection is claimed for, so a read
 * on the service connection has to claim the summarised account for that one
 * read, and a connection that already carries a claim is never rebound.
 */

const mocks = vi.hoisted(() => ({
  freeUsage: vi.fn(),
  warn: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: mocks.warn },
}));
vi.mock('@/lib/services/credit-service', async (importOriginal) => ({
  ...(await importOriginal<CreditServiceModule>()),
  CreditService: { getBalance: vi.fn(async () => null) },
}));
vi.mock('@/lib/services/usage-limit-promotion-service', async (importOriginal) => ({
  ...(await importOriginal<PromotionModule>()),
  readSummaryPromotions: vi.fn(async () => null),
}));
vi.mock('@/lib/services/effective-subscription-service', async () => {
  const { usageAllowanceSubject } = await vi.importActual<EntitlementResolutionModule>(
    '@/lib/services/entitlement-resolution',
  );
  return {
    resolveEntitlementBundle: async () => ({ subscription: null, plan: 'free', entitled: false }),
    usageAllowanceSubject,
  };
});
vi.mock('@/lib/server/spendable-credits', () => ({
  spendShortfall: vi.fn(async () => null),
  getSpendableCredits: vi.fn(async () => ({
    availableCents: 0,
    overageEnabled: false,
    selfServe: true,
  })),
}));
vi.mock('@/lib/server/rolling-usage', async (importOriginal) => ({
  ...(await importOriginal<RollingUsageModule>()),
  getRollingUsage: vi.fn(async () => ({ usedMicrousd: 0, usedCents: 0, halfUsedAt: null })),
  getAccountOverageMicrousd: vi.fn(async () => 0),
}));
vi.mock('@/lib/services/free-trial-service', async (importOriginal) => ({
  ...(await importOriginal<FreeTrialModule>()),
  getFreeTrialPublicUsage: mocks.freeUsage,
}));
vi.mock('@/lib/services/bonus-credit-service', async (importOriginal) => ({
  ...(await importOriginal<BonusCreditModule>()),
  getPrepaidCreditBalances: vi.fn(async () => null),
}));

const { getManagedUsageSummary } = await import('../managed-usage-summary-service');
const { buildHandoffAccountContext } = await import('@/lib/support/handoff/account-context');

const CUSTOMER = 'user_customer';
const CHAT_PAUSED = { decision: 'refuse', reason: 'feature_paused', reset_at: null };

interface Statement {
  sql: string;
  params: unknown[];
  /** True for a statement sent inside a transaction this connection opened for the read. */
  inOwnTransaction: boolean;
}

/**
 * A connection that answers the two statements the stop is read with, and records every statement
 * with where it ran. `claimedFor` is what current_app_user_id() reads on it; `openTransaction`
 * makes it a caller's transaction, which cannot open a second one.
 */
function connection(options: {
  claimedFor: string | null | Error;
  openTransaction?: boolean;
  preview?: typeof CHAT_PAUSED;
}) {
  const statements: Statement[] = [];
  const answer =
    (inOwnTransaction: boolean) =>
    async (sql: string, params: unknown[] = []) => {
      statements.push({ sql, params, inOwnTransaction });
      if (sql.includes('current_app_user_id()')) {
        if (options.claimedFor instanceof Error) throw options.claimedFor;
        return [{ claimed_for: options.claimedFor }];
      }
      if (sql.includes('free_usage_admission_preview')) {
        const claim = inOwnTransaction
          ? statements.findLast((entry) => entry.sql.includes('request.jwt.claim.sub'))?.params[0]
          : options.claimedFor;
        if (claim !== params[0]) throw new Error('free usage preview for another account');
        return (params[1] as string[]).map(() => options.preview ?? CHAT_PAUSED);
      }
      return [];
    };
  const execute =
    (inOwnTransaction: boolean) =>
    async (sql: string, params: unknown[] = []) => {
      statements.push({ sql, params, inOwnTransaction });
      return 0;
    };
  const db = {
    query: answer(false),
    execute: execute(false),
    transaction: async <T>(run: (tx: DatabaseAdapter) => Promise<T>) => {
      if (options.openTransaction) {
        throw new DataLayerConfigError(
          'PostgresDatabaseAdapter does not support nested transactions.',
        );
      }
      return run({ query: answer(true), execute: execute(true) } as unknown as DatabaseAdapter);
    },
  } as unknown as DatabaseAdapter;
  const sent = (fragment: string) => statements.filter((entry) => entry.sql.includes(fragment));
  return { db, statements, sent };
}

describe('Free program stop: the connection the admission preview runs on', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.freeUsage.mockResolvedValue({
      usagePercentage: 25,
      resetAt: '2026-10-01T00:00:00.000Z',
      sessionUsagePercentage: 50,
      sessionResetAt: '2026-09-27T15:00:00.000Z',
      weeklyUsagePercentage: 20,
      weeklyResetAt: '2026-10-03T00:00:00.000Z',
      hasUsageRemaining: true,
      monthlyUsedMicrousd: 0,
      weeklyUsedMicrousd: 0,
      fiveHourUsedMicrousd: 0,
    });
  });

  it('staff desk: reads a customer stop on the service connection, which carries no claim', async () => {
    const service = connection({ claimedFor: null });

    const context = await buildHandoffAccountContext(service.db, CUSTOMER);

    expect(context.hasUsageRemaining).toBe(false);
    expect(mocks.warn).not.toHaveBeenCalled();
  });

  it('support assistant: claims the summarised account for that one read, in a transaction of its own', async () => {
    // A pooled connection that carried a claim before reads an empty string, not null.
    const service = connection({ claimedFor: '' });

    const summary = await getManagedUsageSummary(service.db, CUSTOMER);

    expect(summary.has_usage_remaining).toBe(false);
    expect(summary.program_stop).toMatchObject({ reason: 'feature_paused', resets_at: null });
    const order = service.statements.filter((entry) => entry.inOwnTransaction);
    expect(order.map((entry) => entry.sql.trim().split(/\s+/).slice(0, 4).join(' '))).toEqual([
      'set local role app_rls',
      "select set_config('request.jwt.claim.sub', $1, true),",
      'select preview.decision, preview.reason, preview.reset_at',
    ]);
    expect(order[1]?.params).toEqual([CUSTOMER, '']);
    expect(order[2]?.params[0]).toBe(CUSTOMER);
    // Nothing that binds or needs the claim is sent on the shared connection itself.
    expect(
      service.statements.filter(
        (entry) => !entry.inOwnTransaction && !entry.sql.includes('current_app_user_id()'),
      ),
    ).toEqual([]);
    expect(service.sent('free_usage_admission_preview')).toHaveLength(1);
    expect(mocks.warn).not.toHaveBeenCalled();
  });

  it('reads its own account on a connection already claimed for it, binding nothing', async () => {
    const claimed = connection({ claimedFor: CUSTOMER });

    const summary = await getManagedUsageSummary(claimed.db, CUSTOMER);

    expect(summary.program_stop).toMatchObject({ reason: 'feature_paused' });
    expect(claimed.sent('free_usage_admission_preview')).toEqual([
      expect.objectContaining({ inOwnTransaction: false }),
    ]);
    expect(claimed.sent('set_config')).toEqual([]);
    expect(claimed.sent('set local role')).toEqual([]);
    expect(mocks.warn).not.toHaveBeenCalled();
  });

  it('never replaces a claim for another account, and sends the function nothing to refuse', async () => {
    const staffClaimed = connection({ claimedFor: 'user_staff' });

    const summary = await getManagedUsageSummary(staffClaimed.db, CUSTOMER);

    expect(summary.has_usage_remaining).toBe(true);
    expect(summary).not.toHaveProperty('program_stop');
    expect(staffClaimed.sent('free_usage_admission_preview')).toEqual([]);
    expect(staffClaimed.sent('set_config')).toEqual([]);
    expect(staffClaimed.sent('set local role')).toEqual([]);
    expect(mocks.warn).toHaveBeenCalledTimes(1);
    expect(mocks.warn).toHaveBeenCalledWith(
      { userId: CUSTOMER },
      'Free program stop not read: the connection is claimed for another account',
    );
  });

  it('not covered, by design: inside a caller transaction (fixtures only) the stop is not read, no claim is bound and nothing is sent that could abort it', async () => {
    const callerTransaction = connection({ claimedFor: null, openTransaction: true });

    const summary = await getManagedUsageSummary(callerTransaction.db, CUSTOMER);

    // The stop this connection would answer is lost: the summary says usage remains. No
    // production caller hands the summary a transaction; admission still refuses the turn.
    expect(summary.has_usage_remaining).toBe(true);
    expect(summary).not.toHaveProperty('program_stop');
    expect(callerTransaction.statements.map((entry) => entry.sql)).toEqual([
      'select public.current_app_user_id() as claimed_for',
    ]);
    expect(mocks.warn).toHaveBeenCalledTimes(1);
    expect(mocks.warn).toHaveBeenCalledWith(
      { error: expect.any(DataLayerConfigError), userId: CUSTOMER },
      'Free program stop not read: no connection could be claimed for the account',
    );
  });

  it('treats a claim it cannot read as one that is there, and binds nothing over it', async () => {
    const unreadable = connection({ claimedFor: new Error('connection reset') });

    const summary = await getManagedUsageSummary(unreadable.db, CUSTOMER);

    expect(summary.has_usage_remaining).toBe(true);
    expect(unreadable.sent('set_config')).toEqual([]);
    expect(unreadable.sent('set local role')).toEqual([]);
    expect(unreadable.sent('free_usage_admission_preview')).toEqual([
      expect.objectContaining({ inOwnTransaction: false }),
    ]);
  });

  it('asks the connection nothing once the Free ledger says the account is out of usage', async () => {
    mocks.freeUsage.mockResolvedValue({
      usagePercentage: 100,
      resetAt: '2026-10-01T00:00:00.000Z',
      sessionUsagePercentage: 100,
      sessionResetAt: '2026-09-27T15:00:00.000Z',
      weeklyUsagePercentage: 20,
      weeklyResetAt: '2026-10-03T00:00:00.000Z',
      hasUsageRemaining: false,
      monthlyUsedMicrousd: 0,
      weeklyUsedMicrousd: 0,
      fiveHourUsedMicrousd: 0,
    });
    const service = connection({ claimedFor: null });

    const summary = await getManagedUsageSummary(service.db, CUSTOMER);

    expect(summary.has_usage_remaining).toBe(false);
    expect(service.statements).toEqual([]);
  });
});
