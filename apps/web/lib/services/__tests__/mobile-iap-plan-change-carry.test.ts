import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { MOBILE_IAP_PRODUCT_DEFINITIONS } from '@agiworkforce/types';
import { carriesUsageIntoPlanChange } from '@/lib/billing/plan-upgrade';
import { TIER_ORDER } from '@/lib/server/stripe-plan-change';
import type { VerifiedMobileIapPurchase } from '@/lib/server/mobile-iap-store-verification';
import { recordVerifiedMobileIapPurchase } from '../mobile-iap-ledger-service';
import {
  processMobileIapLifecycleEvent,
  type MobileIapLifecycleEvent,
} from '../mobile-iap-notification-service';
import { SubscriptionService } from '../subscription-service';

/**
 * BILLING-UPGRADE-RULE-DIVERGES-01: both store paths decide whether a plan
 * change carries the usage already spent through the same owner the Stripe
 * webhook uses, `carriesUsageIntoPlanChange`, at the catalog versions the
 * carry then reads. The store paths used to rank by the self-serve ladder,
 * which has no Team plan, so a Team to Max change reset usage there while the
 * web path carried it.
 */

type CogsModule = typeof import('../cogs-ledger-service');
type StoreTestGateModule = typeof import('@/lib/feature-flags/store-test-purchase-gate');

vi.mock('../cogs-ledger-service', async (importOriginal) => ({
  ...(await importOriginal<CogsModule>()),
  recordCogsAdjustment: vi.fn(async () => undefined),
}));

vi.mock('@/lib/feature-flags/store-test-purchase-gate', async (importOriginal) => ({
  ...(await importOriginal<StoreTestGateModule>()),
  readStoreTestPurchasesAllowed: vi.fn(async () => false),
}));

const PREVIOUS_CATALOG_VERSION = 4;
const NEXT_CATALOG_VERSION = 5;

const STORE_PLAN_TIERS = MOBILE_IAP_PRODUCT_DEFINITIONS.filter(
  (item) => item.kind === 'subscription',
).map((item) => item.planTier!);

function storePlan(planTier: string) {
  return {
    ...MOBILE_IAP_PRODUCT_DEFINITIONS.find(
      (item) => item.kind === 'subscription' && item.planTier === planTier,
    )!,
    productId: `fixture.${planTier}`,
  };
}

function fakeDb(answer: (sql: string) => Record<string, unknown>[] | undefined) {
  const query = vi.fn(async (sql: string, _params?: readonly unknown[]) => answer(sql) ?? []);
  const db = {
    query,
    execute: vi.fn(async () => undefined),
    transaction: vi.fn(async (callback: (tx: DatabaseAdapter) => Promise<unknown>) =>
      callback(db as unknown as DatabaseAdapter),
    ),
  } as unknown as DatabaseAdapter;
  return db;
}

function spyOnPeriodGrants() {
  return {
    carry: vi.spyOn(SubscriptionService, 'carryCreditsForUpgradePeriod').mockResolvedValue('acct'),
    allocate: vi.spyOn(SubscriptionService, 'allocateCreditsForPeriod').mockResolvedValue('acct'),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a plan change the app verifies (store ledger)', () => {
  function appVerified(previousTier: string, nextTier: string) {
    const db = fakeDb((sql) => {
      if (sql.includes('from public.mobile_iap_transactions')) return [];
      if (sql.includes('insert into public.mobile_iap_transactions')) return [{ id: 'receipt-1' }];
      if (sql.includes('from public.subscriptions')) {
        return [
          {
            id: 'sub-1',
            plan_tier: previousTier,
            plan_catalog_version: PREVIOUS_CATALOG_VERSION,
            status: 'active',
            stripe_subscription_id: null,
            apple_original_transaction_id: 'original-apple-1',
            google_purchase_token: null,
            current_period_start: '2026-08-01T00:00:00.000Z',
            current_period_end: '2026-09-01T00:00:00.000Z',
          },
        ];
      }
      if (sql.includes('insert into public.subscriptions')) {
        return [{ id: 'sub-1', plan_catalog_version: NEXT_CATALOG_VERSION }];
      }
      return undefined;
    });
    const verified: VerifiedMobileIapPurchase = {
      platform: 'ios',
      product: storePlan(nextTier) as VerifiedMobileIapPurchase['product'],
      storeTransactionId: 'transaction-change-1',
      purchaseTokenHash: 'token-hash-change-1',
      originalTransactionId: 'original-apple-1',
      purchasedAt: new Date('2026-08-15T00:00:00.000Z'),
      expiresAt: new Date('2026-09-15T00:00:00.000Z'),
      environment: 'production',
      entitlementStatus: 'active',
    };
    return recordVerifiedMobileIapPurchase({
      db,
      userId: 'user-1',
      purchaseToken: 'fixture-token',
      verified,
    });
  }

  it('carries usage on a Team to Max change, at both catalog versions', async () => {
    const { carry, allocate } = spyOnPeriodGrants();

    await expect(appVerified('team', 'max')).resolves.toMatchObject({ status: 'active' });

    expect(carry).toHaveBeenCalledWith(
      'user-1',
      'sub-1',
      'team',
      'max',
      expect.any(Date),
      new Date('2026-09-15T00:00:00.000Z'),
      expect.anything(),
      { previous: PREVIOUS_CATALOG_VERSION, next: NEXT_CATALOG_VERSION },
    );
    expect(allocate).not.toHaveBeenCalled();
  });

  it.each(Object.keys(TIER_ORDER).flatMap((from) => STORE_PLAN_TIERS.map((to) => [from, to])))(
    'decides a %s to %s change as the shared rule does',
    async (from, to) => {
      const { carry, allocate } = spyOnPeriodGrants();
      const carries = carriesUsageIntoPlanChange(
        { tier: from, catalogVersion: PREVIOUS_CATALOG_VERSION },
        { tier: to, catalogVersion: NEXT_CATALOG_VERSION },
      );

      await appVerified(from, to);

      expect(carry).toHaveBeenCalledTimes(carries ? 1 : 0);
      expect(allocate).toHaveBeenCalledTimes(carries ? 0 : 1);
    },
  );
});

describe('a plan change the store reports (store notification)', () => {
  function storeReported(previousTier: string, nextTier: string) {
    const db = fakeDb((sql) => {
      if (sql.includes('insert into public.mobile_iap_notification_receipts')) {
        return [{ notification_id: 'notice-1' }];
      }
      if (sql.includes('from public.mobile_iap_transactions receipt')) {
        return [
          {
            id: 'receipt-1',
            user_id: 'user-1',
            app_account_token: '00000000-0000-4000-8000-000000000001',
            units_granted: 0,
            intended_amount_cents: 0,
            refunded_amount_cents: 0,
            refund_state_signed_at: null,
            environment: 'production',
          },
        ];
      }
      if (sql.includes('update public.mobile_iap_accounts')) return [{ user_id: 'user-1' }];
      if (sql.includes('update public.subscriptions')) {
        return [
          {
            id: 'sub-1',
            plan_catalog_version: NEXT_CATALOG_VERSION,
            previous_plan_tier: previousTier,
            previous_plan_catalog_version: PREVIOUS_CATALOG_VERSION,
            previous_period_end: '2026-08-15T00:00:00.000Z',
          },
        ];
      }
      if (sql.includes('from public.subscriptions')) {
        return [
          {
            plan_tier: previousTier,
            status: 'active',
            stripe_subscription_id: null,
            apple_original_transaction_id: 'original-1',
            google_purchase_token: null,
            current_period_end: '2999-01-01T00:00:00.000Z',
          },
        ];
      }
      if (sql.includes('get_or_create_credit_account')) {
        return [{ get_or_create_credit_account: 'account-1' }];
      }
      return undefined;
    });
    const event: MobileIapLifecycleEvent = {
      platform: 'ios',
      notificationId: 'notice-1',
      eventType: 'fixture-event',
      product: storePlan(nextTier),
      storeTransactionId: 'transaction-1',
      purchaseTokenHash: 'hash-1',
      originalTransactionId: 'original-1',
      appAccountToken: '00000000-0000-4000-8000-000000000001',
      purchasedAt: new Date('2026-08-01T00:00:00.000Z'),
      expiresAt: new Date('2026-09-01T00:00:00.000Z'),
      entitlementStatus: 'active',
      cancelAtPeriodEnd: false,
      environment: 'production',
    };
    return processMobileIapLifecycleEvent({ db, event });
  }

  it('carries usage on a Team to Max change, at both catalog versions', async () => {
    const { carry, allocate } = spyOnPeriodGrants();

    await expect(storeReported('team', 'max')).resolves.toBe('processed');

    expect(carry).toHaveBeenCalledWith(
      'user-1',
      'sub-1',
      'team',
      'max',
      new Date('2026-08-01T00:00:00.000Z'),
      new Date('2026-09-01T00:00:00.000Z'),
      expect.anything(),
      { previous: PREVIOUS_CATALOG_VERSION, next: NEXT_CATALOG_VERSION },
    );
    expect(allocate).not.toHaveBeenCalled();
  });

  it.each(Object.keys(TIER_ORDER).flatMap((from) => STORE_PLAN_TIERS.map((to) => [from, to])))(
    'decides a %s to %s change as the shared rule does',
    async (from, to) => {
      const { carry, allocate } = spyOnPeriodGrants();
      const carries = carriesUsageIntoPlanChange(
        { tier: from, catalogVersion: PREVIOUS_CATALOG_VERSION },
        { tier: to, catalogVersion: NEXT_CATALOG_VERSION },
      );

      await storeReported(from, to);

      expect(carry).toHaveBeenCalledTimes(carries ? 1 : 0);
      expect(allocate).toHaveBeenCalledTimes(carries ? 0 : 1);
    },
  );
});
