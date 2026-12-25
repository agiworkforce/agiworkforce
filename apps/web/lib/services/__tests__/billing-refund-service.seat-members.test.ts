import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MICROUSD_PER_LEDGER_CENT } from '@/lib/server/managed-usage-policy';
import type { NormalizedCharge, NormalizedSubscriptionPayment } from '@/lib/server/payments/domain';

type StripeProviderModule = typeof import('@/lib/server/payments/stripe-provider');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type NotificationModule = typeof import('../notification-service');
type LoggerModule = typeof import('@/lib/logger');

const mocks = vi.hoisted(() => ({
  retrieveStripeCharge: vi.fn(),
  refundStripeCharge: vi.fn(),
  findStripeRefundsForRequest: vi.fn(),
  readStripeSubscriptionPayment: vi.fn(),
  readStripeCustomerCountry: vi.fn(),
  listStripeCustomerCharges: vi.fn(),
  getNeonDb: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/settings-registry', async (importOriginal) => ({
  ...(await importOriginal<SettingsRegistryModule>()),
  readSettingStrict: (await import('./helpers/refund-policy-settings'))
    .readRefundPolicySettingStrict,
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/payments/stripe-provider', async (importOriginal) => ({
  ...(await importOriginal<StripeProviderModule>()),
  retrieveStripeCharge: mocks.retrieveStripeCharge,
  refundStripeCharge: mocks.refundStripeCharge,
  findStripeRefundsForRequest: mocks.findStripeRefundsForRequest,
  readStripeSubscriptionPayment: mocks.readStripeSubscriptionPayment,
  readStripeCustomerCountry: mocks.readStripeCustomerCountry,
  listStripeCustomerCharges: mocks.listStripeCustomerCharges,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: mocks.getNeonDb,
}));
vi.mock('../notification-service', async (importOriginal) => ({
  ...(await importOriginal<NotificationModule>()),
  insertNotification: vi.fn(async () => 'inserted'),
}));

import {
  fileRefundRequest,
  listRefundableCharges,
  lookupAccountBilling,
} from '../billing-refund-service';

type SettingsRegistryModule = typeof import('@/lib/server/settings-registry');

const OWNER_ID = 'team-owner-1';
const CUSTOMER_ID = 'cus_teamowner1';
const SUBSCRIPTION_ROW_ID = '22222222-2222-4222-8222-222222222222';
const CHARGE_ID = 'ch_teamplan001';
const NOW = new Date('2026-10-20T12:00:00.000Z');
const DAY_MS = 86_400_000;
const PLAN_PERIOD = {
  startsAt: new Date(NOW.getTime() - 2 * DAY_MS),
  endsAt: new Date(NOW.getTime() + 28 * DAY_MS),
};
const ALLOWANCE_CENTS = 5_000;

interface MemberRow {
  user_id: string;
  subscription_id: string;
  usedCents?: number;
}

interface Ledger {
  ownerUsedCents: number;
  memberRows: MemberRow[];
  licensedSeats?: number;
  inserted: unknown[][];
}

/**
 * The filer's connection sees only the filer's rows; member credit rows are
 * visible only on the privileged connection, as row-level security makes them.
 */
function createDbs(ledger: Ledger) {
  const scoped = {
    query: async (sql: string, params: unknown[] = []) => {
      if (sql.includes('pg_advisory_xact_lock')) return [{}];
      if (sql.includes('from public.billing_refund_requests request')) return [];
      if (
        /from public\.billing_refund_requests\s+where user_id = \$1 and charge_id = \$2/u.test(sql)
      )
        return [];
      if (sql.includes('count(*) as refunds')) return [{ refunds: 0 }];
      if (sql.includes('from profiles where stripe_customer_id')) {
        return [{ id: OWNER_ID, email: null, stripe_customer_id: CUSTOMER_ID }];
      }
      if (sql.includes('select plan_tier, status, stripe_customer_id from subscriptions')) {
        return [{ plan_tier: 'team', status: 'active', stripe_customer_id: CUSTOMER_ID }];
      }
      if (sql.includes('from public.billing_disputes')) return [];
      if (/from public\.billing_refund_requests\s+where user_id = \$1 order by/u.test(sql))
        return [];
      if (sql.includes('from token_credits')) {
        return [
          {
            credits_allocated_microusd: ALLOWANCE_CENTS * MICROUSD_PER_LEDGER_CENT,
            credits_used_microusd: ledger.ownerUsedCents * MICROUSD_PER_LEDGER_CENT,
            top_up_allocated_microusd: 0,
          },
        ];
      }
      if (sql.includes('from subscriptions where user_id')) {
        return [
          {
            id: SUBSCRIPTION_ROW_ID,
            current_period_start: PLAN_PERIOD.startsAt,
            current_period_end: PLAN_PERIOD.endsAt,
          },
        ];
      }
      if (/^\s*insert into public\.billing_refund_requests/u.test(sql)) {
        ledger.inserted.push(params);
        return [
          {
            id: 'request-1',
            user_id: params[0],
            charge_id: params[1],
            charge_kind: params[2],
            charge_amount_cents: params[3],
            charge_currency: params[4],
            charge_created_at: params[5],
            reason: params[6],
            details: params[7] ?? null,
            statutory_withdrawal: params[8],
            billing_country: params[9] ?? null,
            assessment: params[10],
            assessed_refund_cents: params[11] ?? null,
            status: 'pending',
            refund_amount_cents: null,
            decision_note: null,
            decided_at: null,
            created_at: NOW.toISOString(),
          },
        ];
      }
      if (sql.includes('usage_credits_hold_references')) return [{ held_charges: [] }];
      throw new Error(`Unexpected SQL on the filer connection: ${sql}`);
    },
    execute: async () => 0,
    transaction: async <T>(fn: (tx: DatabaseAdapter) => Promise<T>) =>
      fn(scoped as unknown as DatabaseAdapter),
  };
  const privileged = {
    query: async (sql: string, params: unknown[] = []) => {
      if (sql.includes('from public.token_credits member_credits')) {
        const members = ledger.memberRows.filter(
          (row) => row.subscription_id === params[0] && row.user_id !== params[1],
        );
        return [
          {
            member_rows: members.length,
            allowance_microusd: members.length * ALLOWANCE_CENTS * MICROUSD_PER_LEDGER_CENT,
            used_microusd: members.reduce(
              (sum, row) =>
                sum + Math.min(row.usedCents ?? 0, ALLOWANCE_CENTS) * MICROUSD_PER_LEDGER_CENT,
              0,
            ),
            largest_allowance_microusd:
              members.length > 0 ? ALLOWANCE_CENTS * MICROUSD_PER_LEDGER_CENT : 0,
            licensed_seats: ledger.licensedSeats ?? null,
          },
        ];
      }
      throw new Error('settlement is not modelled in this fake');
    },
  };
  return {
    scoped: scoped as unknown as DatabaseAdapter,
    privileged: privileged as unknown as DatabaseAdapter,
  };
}

function planCharge(overrides: Partial<NormalizedCharge> = {}): NormalizedCharge {
  return {
    reference: CHARGE_ID,
    paymentReference: 'pi_teamplan001',
    customerReference: CUSTOMER_ID,
    kind: 'subscription',
    amount: { currency: 'usd', minorUnits: 10_000 },
    refundedMinorUnits: 0,
    createdAt: new Date(NOW.getTime() - 2 * DAY_MS),
    settled: true,
    disputed: false,
    billingCountry: 'US',
    cardCountry: 'US',
    receiptUrl: null,
    purchasedLedgerCents: null,
    withdrawalConsent: null,
    ...overrides,
  } as NormalizedCharge;
}

function payment(
  servicePeriod: NormalizedSubscriptionPayment['servicePeriod'],
): NormalizedSubscriptionPayment {
  return {
    subscriptionReference: 'sub_team_1',
    servicePeriod,
    withdrawalConsent: { version: 'withdrawal-2026-01', acceptedAt: PLAN_PERIOD.startsAt },
  } as NormalizedSubscriptionPayment;
}

function file(db: DatabaseAdapter) {
  return fileRefundRequest({
    db,
    userId: OWNER_ID,
    customerId: CUSTOMER_ID,
    chargeId: CHARGE_ID,
    reason: 'accidental_purchase',
    details: null,
    now: NOW,
  });
}

let ledger: Ledger;

beforeEach(() => {
  vi.clearAllMocks();
  ledger = { ownerUsedCents: 0, memberRows: [], inserted: [] };
  mocks.findStripeRefundsForRequest.mockResolvedValue({ active: null, failedAttempts: 0 });
  mocks.readStripeCustomerCountry.mockResolvedValue(null);
  mocks.readStripeSubscriptionPayment.mockResolvedValue(payment(PLAN_PERIOD));
});

describe('plan refunds judge the usage the charge funded, members included', () => {
  it('assesses an owner who used nothing on a plan nobody else draws on as unused', async () => {
    const { scoped, privileged } = createDbs(ledger);
    mocks.getNeonDb.mockReturnValue(privileged);
    mocks.retrieveStripeCharge.mockResolvedValue(planCharge());

    const { request } = await file(scoped);

    expect(request.assessment).toBe('unused_within_policy');
  });

  it('sends a team plan charge to review when seat members drew on it while the owner did not', async () => {
    ledger.memberRows.push({ user_id: 'member-1', subscription_id: SUBSCRIPTION_ROW_ID });
    const { scoped, privileged } = createDbs(ledger);
    mocks.getNeonDb.mockReturnValue(privileged);
    mocks.retrieveStripeCharge.mockResolvedValue(planCharge());

    const { request } = await file(scoped);

    expect(request.assessment).toBe('needs_review');
    expect(request.assessedRefundCents).toBeNull();
    expect(mocks.refundStripeCharge).not.toHaveBeenCalled();
  });

  it('does not pro-rate a statutory withdrawal by the owner share alone when members drew on the plan', async () => {
    ledger.memberRows.push({ user_id: 'member-1', subscription_id: SUBSCRIPTION_ROW_ID });
    const { scoped, privileged } = createDbs(ledger);
    mocks.getNeonDb.mockReturnValue(privileged);
    mocks.retrieveStripeCharge.mockResolvedValue(
      planCharge({ billingCountry: 'DE', cardCountry: 'DE' }),
    );

    const { request } = await file(scoped);

    expect(request.assessment).toBe('needs_review');
    expect(mocks.refundStripeCharge).not.toHaveBeenCalled();
  });

  it.each([
    {
      state: 'carries no consent record',
      payment: { ...payment(PLAN_PERIOD), withdrawalConsent: null },
    },
    { state: 'cannot be read', payment: null },
  ])(
    'sends a seat-funding withdrawal to review when the payment $state',
    async ({ payment: subscriptionPayment }) => {
      ledger.memberRows.push({ user_id: 'member-1', subscription_id: SUBSCRIPTION_ROW_ID });
      const { scoped, privileged } = createDbs(ledger);
      mocks.getNeonDb.mockReturnValue(privileged);
      mocks.readStripeSubscriptionPayment.mockResolvedValue(subscriptionPayment);
      mocks.retrieveStripeCharge.mockResolvedValue(
        planCharge({ billingCountry: 'DE', cardCountry: 'DE' }),
      );

      const { request } = await file(scoped);

      expect(request.assessment).toBe('needs_review');
      expect(mocks.refundStripeCharge).not.toHaveBeenCalled();
    },
  );

  it('shows no withdrawal amount for a seat-funding plan charge, matching what filing decides', async () => {
    ledger.memberRows.push({ user_id: 'member-1', subscription_id: SUBSCRIPTION_ROW_ID });
    const { scoped, privileged } = createDbs(ledger);
    mocks.getNeonDb.mockReturnValue(privileged);
    mocks.listStripeCustomerCharges.mockResolvedValue([
      planCharge({ billingCountry: 'DE', cardCountry: 'DE' }),
    ]);

    const [view] = await listRefundableCharges(scoped, OWNER_ID, CUSTOMER_ID, NOW);

    expect(view).toMatchObject({ withdrawalEligible: true, withdrawalRefundCents: null });
    expect(view).not.toHaveProperty('statutoryOwedCents');
  });

  it('shows the operator what a seat-funding plan charge is owed on withdrawal', async () => {
    ledger.ownerUsedCents = 1_000;
    ledger.memberRows.push({
      user_id: 'member-1',
      subscription_id: SUBSCRIPTION_ROW_ID,
      usedCents: 4_000,
    });
    const { scoped, privileged } = createDbs(ledger);
    mocks.getNeonDb.mockReturnValue(privileged);
    mocks.listStripeCustomerCharges.mockResolvedValue([
      planCharge({ billingCountry: 'DE', cardCountry: 'DE' }),
    ]);

    const account = await lookupAccountBilling(scoped, CUSTOMER_ID, NOW);

    expect(account?.charges[0]).toMatchObject({
      withdrawalRefundCents: null,
      statutoryOwedCents: 5_000,
      statutoryOwedProrated: true,
    });
  });

  it('does not call a plan charge unused from a later credit period it did not pay for', async () => {
    const { scoped, privileged } = createDbs(ledger);
    mocks.getNeonDb.mockReturnValue(privileged);
    mocks.retrieveStripeCharge.mockResolvedValue(
      planCharge({ createdAt: new Date(NOW.getTime() - 5 * DAY_MS) }),
    );
    mocks.readStripeSubscriptionPayment.mockResolvedValue(
      payment({
        startsAt: new Date(NOW.getTime() - 5 * DAY_MS),
        endsAt: new Date(NOW.getTime() - 3 * DAY_MS),
      }),
    );

    const { request } = await file(scoped);

    expect(request.assessment).toBe('needs_review');
    expect(mocks.refundStripeCharge).not.toHaveBeenCalled();
  });
});

function fileWithdrawal(db: DatabaseAdapter) {
  return fileRefundRequest({
    db,
    userId: OWNER_ID,
    customerId: CUSTOMER_ID,
    chargeId: CHARGE_ID,
    reason: 'statutory_withdrawal',
    details: null,
    now: NOW,
  });
}

describe('a reviewed team plan withdrawal records what the refund policy says is owed', () => {
  it('records the whole payment as owed when no consent to immediate access is recorded', async () => {
    ledger.memberRows.push({ user_id: 'member-1', subscription_id: SUBSCRIPTION_ROW_ID });
    const { scoped, privileged } = createDbs(ledger);
    mocks.getNeonDb.mockReturnValue(privileged);
    mocks.readStripeSubscriptionPayment.mockResolvedValue({
      ...payment(PLAN_PERIOD),
      withdrawalConsent: null,
    });
    mocks.retrieveStripeCharge.mockResolvedValue(
      planCharge({ billingCountry: 'DE', cardCountry: 'DE' }),
    );

    const { request } = await fileWithdrawal(scoped);

    expect(request).toMatchObject({ assessment: 'needs_review', assessedRefundCents: 10_000 });
    expect(mocks.refundStripeCharge).not.toHaveBeenCalled();
  });

  it('prorates a consented withdrawal by every seat member’s use, not the owner’s alone', async () => {
    ledger.ownerUsedCents = 1_000;
    ledger.memberRows.push(
      { user_id: 'member-1', subscription_id: SUBSCRIPTION_ROW_ID, usedCents: 4_000 },
      { user_id: 'member-2', subscription_id: SUBSCRIPTION_ROW_ID, usedCents: 0 },
    );
    const { scoped, privileged } = createDbs(ledger);
    mocks.getNeonDb.mockReturnValue(privileged);
    mocks.retrieveStripeCharge.mockResolvedValue(
      planCharge({ billingCountry: 'DE', cardCountry: 'DE' }),
    );

    const { request } = await fileWithdrawal(scoped);

    expect(request).toMatchObject({ assessment: 'needs_review', assessedRefundCents: 6_667 });
    expect(mocks.refundStripeCharge).not.toHaveBeenCalled();
  });

  it('records the owed amount when an EU filer names another reason inside the 14 days', async () => {
    ledger.memberRows.push({ user_id: 'member-1', subscription_id: SUBSCRIPTION_ROW_ID });
    const { scoped, privileged } = createDbs(ledger);
    mocks.getNeonDb.mockReturnValue(privileged);
    mocks.retrieveStripeCharge.mockResolvedValue(
      planCharge({ billingCountry: 'FR', cardCountry: 'FR' }),
    );

    const { request } = await file(scoped);

    expect(request).toMatchObject({ assessment: 'needs_review', assessedRefundCents: 10_000 });
    expect(mocks.refundStripeCharge).not.toHaveBeenCalled();
  });
});

describe('a licensed seat with no usage row counts as wholly unused', () => {
  it('owes a reviewed withdrawal the unused share of all three licensed seats when one seat has no row', async () => {
    ledger.licensedSeats = 3;
    ledger.ownerUsedCents = 1_000;
    ledger.memberRows.push({
      user_id: 'member-1',
      subscription_id: SUBSCRIPTION_ROW_ID,
      usedCents: 4_000,
    });
    const { scoped, privileged } = createDbs(ledger);
    mocks.getNeonDb.mockReturnValue(privileged);
    mocks.retrieveStripeCharge.mockResolvedValue(
      planCharge({ billingCountry: 'DE', cardCountry: 'DE' }),
    );

    const { request } = await fileWithdrawal(scoped);

    expect(request).toMatchObject({ assessment: 'needs_review', assessedRefundCents: 6_667 });
    expect(mocks.refundStripeCharge).not.toHaveBeenCalled();
  });

  it('refunds an owner-only withdrawal by the share of every licensed seat, not the owner row alone', async () => {
    ledger.licensedSeats = 3;
    ledger.ownerUsedCents = 2_500;
    const { scoped, privileged } = createDbs(ledger);
    mocks.getNeonDb.mockReturnValue(privileged);
    mocks.retrieveStripeCharge.mockResolvedValue(
      planCharge({ billingCountry: 'DE', cardCountry: 'DE' }),
    );

    const { request } = await fileWithdrawal(scoped);

    expect(request).toMatchObject({
      assessment: 'statutory_withdrawal',
      assessedRefundCents: 8_333,
    });
  });
});
