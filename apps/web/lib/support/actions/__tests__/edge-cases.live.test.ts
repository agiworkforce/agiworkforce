import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { NormalizedCharge } from '@/lib/server/payments/domain';

type LoggerModule = typeof import('@/lib/logger');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type SecurityAuditModule = typeof import('@/lib/security-audit');

/**
 * The founder's refund edge cases, through the real tool registry, cards and
 * confirm path on the local database, with the payment provider stubbed (no
 * Stripe call is made): an invalid refund policy setting, missing payment
 * records, a partial refund in another currency, and a store-billed purchase.
 * Each case runs in a transaction that is rolled back. Opt in with
 * AGI_TEST_LIVE_SUPPORT_TOOLS=1 and a loopback AGI_LIVE_DATABASE_URL.
 */

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const live =
  process.env['AGI_TEST_LIVE_SUPPORT_TOOLS'] === '1' &&
  (() => {
    try {
      return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(liveDatabaseUrl).hostname);
    } catch {
      return false;
    }
  })();

const stripe = vi.hoisted(() => ({
  charges: [] as unknown[],
  listError: null as Error | null,
  refunds: [] as { amountMinorUnits: number; chargeReference: string }[],
}));
const scope = vi.hoisted(() => ({ db: null as unknown }));

type StripeProviderModule = typeof import('@/lib/server/payments/stripe-provider');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(async () => undefined),
  logSecurityEvent: vi.fn(async () => undefined),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => scope.db,
}));
vi.mock('@/lib/server/payments/stripe-provider', async (importOriginal) => ({
  ...(await importOriginal<StripeProviderModule>()),
  isStripeConfigured: () => true,
  listStripeCustomerCharges: vi.fn(async () => {
    if (stripe.listError) throw stripe.listError;
    return stripe.charges;
  }),
  retrieveStripeCharge: vi.fn(
    async (reference: string) =>
      (stripe.charges as NormalizedCharge[]).find((charge) => charge.reference === reference) ??
      null,
  ),
  readStripeSubscriptionPayment: vi.fn(async () => null),
  readStripeCustomerCountry: vi.fn(async () => null),
  findStripeRefundsForRequest: vi.fn(async () => ({ active: null, failedAttempts: 0 })),
  cancelStripeSubscriptionNow: vi.fn(async () => false),
  refundStripeCharge: vi.fn(
    async (input: { chargeReference: string; amountMinorUnits: number }) => {
      stripe.refunds.push(input);
      const charge = (stripe.charges as NormalizedCharge[]).find(
        (candidate) => candidate.reference === input.chargeReference,
      )!;
      return {
        outcome: 'refunded',
        refund: {
          reference: `re_edge${stripe.refunds.length}`,
          status: 'succeeded',
          amount: { currency: charge.amount.currency, minorUnits: input.amountMinorUnits },
        },
      };
    },
  ),
}));

const { createSupportToolInvoker } = await import('@/lib/support/tools');
const { issueSupportActionToken } = await import('../issue');
const { confirmSupportAction } = await import('../service');
const { clearSettingsCache } = await import('@/lib/server/settings-registry');

class RollBack extends Error {}
const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;
afterAll(async () => {
  await database?.dispose();
});

/** The services open their own transactions; inside the rolled-back one they become savepoints. */
function nestable(tx: DatabaseAdapter): DatabaseAdapter {
  let savepoints = 0;
  const adapter: DatabaseAdapter = new Proxy(tx, {
    get(target, property) {
      if (property === 'transaction') {
        return async <T>(run: (inner: DatabaseAdapter) => Promise<T>): Promise<T> => {
          const savepoint = `edge_${(savepoints += 1)}`;
          await target.execute(`savepoint ${savepoint}`);
          try {
            const result = await run(adapter);
            await target.execute(`release savepoint ${savepoint}`);
            return result;
          } catch (error) {
            await target.execute(`rollback to savepoint ${savepoint}`);
            throw error;
          }
        };
      }
      const value: unknown = Reflect.get(target, property, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  return adapter;
}

async function inRolledBackTransaction(run: (db: DatabaseAdapter) => Promise<void>): Promise<void> {
  try {
    await database!.transaction(async (tx) => {
      const db = nestable(tx);
      scope.db = db;
      await run(db);
      throw new RollBack();
    });
  } catch (error) {
    if (!(error instanceof RollBack)) throw error;
  } finally {
    scope.db = null;
    clearSettingsCache();
  }
}

const CUSTOMER = 'cus_edgecase000001';

async function seedAccount(db: DatabaseAdapter, customerId: string | null) {
  const userId = `user_supportedge_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  await db.execute('insert into public.profiles (id, stripe_customer_id) values ($1, $2)', [
    userId,
    customerId,
  ]);
  const [conversation] = await db.query<{ id: string }>(
    `insert into public.support_handoff_sessions
       (reference_id, owner_user_id, owner_session_key, surface, status)
     values ($1, $2, $2, 'web-app', 'active') returning id`,
    [`SUP-${randomUUID().slice(0, 8)}`, userId],
  );
  const invoker = await createSupportToolInvoker({
    db,
    conversationId: conversation!.id,
    viewer: { kind: 'customer', userId, sessionKey: userId },
  });
  return { userId, conversationId: conversation!.id, invoker };
}

function charge(overrides: Partial<NormalizedCharge> = {}): NormalizedCharge {
  return {
    reference: `ch_edge${randomUUID().replace(/-/g, '').slice(0, 12)}`,
    paymentReference: 'pi_edge0000001',
    customerReference: CUSTOMER,
    kind: 'subscription',
    amount: { currency: 'usd', minorUnits: 2_000 },
    refundedMinorUnits: 0,
    createdAt: new Date(Date.now() - 86_400_000),
    settled: true,
    disputed: false,
    billingCountry: 'DE',
    cardCountry: 'DE',
    receiptUrl: null,
    purchasedLedgerCents: null,
    withdrawalConsent: null,
    ...overrides,
  };
}

async function refOf(invoker: Awaited<ReturnType<typeof seedAccount>>['invoker'], key: string) {
  const listed = await invoker.invoke('billing.transactions', {}, { idempotencyKey: key });
  return (listed.findings['payments'] as { ref: string }[])[0]!.ref;
}

async function confirm(userId: string, conversationId: string, proposalId: string) {
  const opened = await issueSupportActionToken({
    db: scope.db as DatabaseAdapter,
    userId,
    conversationId,
    proposalId,
  });
  return confirmSupportAction({
    db: scope.db as DatabaseAdapter,
    userId,
    proposalId,
    confirmationToken: opened.confirmationToken!,
    surface: 'web',
  });
}

beforeEach(() => {
  stripe.charges = [];
  stripe.listError = null;
  stripe.refunds = [];
  clearSettingsCache();
});

// llm-guardrail-allow: needs AGI_TEST_LIVE_SUPPORT_TOOLS=1 and AGI_LIVE_DATABASE_URL at a loopback Postgres holding the migration chain through 0482; every write runs in a transaction that is rolled back.
describe.skipIf(!live)('refund edge cases through the assistant (live database)', () => {
  it('fails closed on a refund policy setting outside its bounds: review, a case, and the customer told', async () => {
    await inRolledBackTransaction(async (db) => {
      const paid = charge();
      stripe.charges = [paid];
      const { userId, conversationId, invoker } = await seedAccount(db, CUSTOMER);
      const ref = await refOf(invoker, 'edge-tx-1');
      const valid = await invoker.invoke(
        'refund.eligibility',
        { chargeRef: ref },
        { idempotencyKey: 'edge-elig-valid' },
      );
      expect(valid.findings['payments']).toEqual([
        expect.objectContaining({ outcome: 'automatic' }),
      ]);

      await db.execute(
        `insert into public.platform_settings (key, value) values ('REFUND_UNUSED_WINDOW_DAYS', '999'::jsonb)`,
      );
      clearSettingsCache();
      const invalid = await invoker.invoke(
        'refund.eligibility',
        { chargeRef: ref },
        { idempotencyKey: 'edge-elig-invalid' },
      );
      expect(invalid.findings['payments']).toEqual([
        expect.objectContaining({ outcome: 'review' }),
      ]);

      const card = await invoker.invoke(
        'refund.request',
        { chargeRef: ref, reason: 'statutory_withdrawal' },
        { idempotencyKey: 'edge-card-invalid' },
      );
      expect(card.status).toBe('succeeded');
      expect(card.proposal!.facts).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            label: 'What happens next',
            value: expect.stringMatching(/billing team reviews/),
          }),
        ]),
      );
      await confirm(userId, conversationId, card.proposal!.proposalId);
      expect(stripe.refunds).toEqual([]);
      const [request] = await db.query<{
        assessment: string;
        status: string;
        support_ticket_id: string | null;
      }>(
        'select assessment, status, support_ticket_id from public.billing_refund_requests where user_id = $1',
        [userId],
      );
      expect(request).toMatchObject({ assessment: 'needs_review', status: 'pending' });
      expect(request!.support_ticket_id).not.toBeNull();
      const [event] = await db.query<{ state: string }>(
        `select payload->>'state' as state from public.support_handoff_messages
          where session_id = $1 and event_type = 'refund_update'`,
        [conversationId],
      );
      expect(event?.state).toBe('in_review');
    });
  });

  it('answers honestly when there is no web customer, the customer was deleted, or the payment is not listed', async () => {
    await inRolledBackTransaction(async (db) => {
      const noCustomer = await seedAccount(db, null);
      const none = await noCustomer.invoker.invoke(
        'billing.transactions',
        {},
        { idempotencyKey: 'edge-none-1' },
      );
      expect(none).toMatchObject({ status: 'succeeded', findings: { web_payment_count: 0 } });
      const guessed = await noCustomer.invoker.invoke(
        'refund.request',
        { chargeRef: 'charge_0123456789ab', reason: 'other' },
        { idempotencyKey: 'edge-none-2' },
      );
      expect(guessed).toMatchObject({ status: 'refused', errorCode: 'unknown_charge' });
      expect(guessed.summary).toMatch(/can’t find that payment.*A person can look it up/);

      const deleted = await seedAccount(db, 'cus_edgedeleted0001');
      stripe.listError = Object.assign(new Error('No such customer'), {
        type: 'StripeInvalidRequestError',
        code: 'resource_missing',
        statusCode: 404,
      });
      const gone = await deleted.invoker.invoke(
        'billing.transactions',
        {},
        { idempotencyKey: 'edge-del-1' },
      );
      expect(gone).toMatchObject({ status: 'succeeded', findings: { web_payment_count: 0 } });

      // Older than the payments listed: a ref for a charge the listing does not hold matches nothing.
      stripe.listError = null;
      stripe.charges = Array.from({ length: 3 }, () => charge());
      const listed = await seedAccount(db, CUSTOMER);
      const older = await listed.invoker.invoke(
        'refund.request',
        { chargeRef: 'charge_fedcba987654', reason: 'other' },
        { idempotencyKey: 'edge-old-1' },
      );
      expect(older).toMatchObject({ status: 'refused', errorCode: 'unknown_charge' });
    });
  });

  it('offers a partial refund of a euro payment in euros and never more than is left', async () => {
    await inRolledBackTransaction(async (db) => {
      const euro = charge({
        amount: { currency: 'eur', minorUnits: 5_000 },
        refundedMinorUnits: 2_000,
      });
      stripe.charges = [euro];
      const { userId, conversationId, invoker } = await seedAccount(db, CUSTOMER);
      const ref = await refOf(invoker, 'edge-eur-1');
      const card = await invoker.invoke(
        'refund.request',
        { chargeRef: ref, reason: 'statutory_withdrawal' },
        { idempotencyKey: 'edge-eur-card' },
      );
      const facts = Object.fromEntries(
        card.proposal!.facts!.map((fact) => [fact.label, fact.value]),
      );
      expect(facts['Payment']).toMatch(/€50\.00/);
      expect(facts['Refund']).toBe(
        '€30.00 (what is left of the payment; €20.00 was already refunded) to the card you paid with',
      );
      await confirm(userId, conversationId, card.proposal!.proposalId);
      expect(stripe.refunds).toEqual([
        expect.objectContaining({ chargeReference: euro.reference, amountMinorUnits: 3_000 }),
      ]);
    });
  });

  it('formats a zero-decimal currency without inventing cents', async () => {
    await inRolledBackTransaction(async (db) => {
      stripe.charges = [charge({ amount: { currency: 'jpy', minorUnits: 1_500 } })];
      const { invoker } = await seedAccount(db, CUSTOMER);
      const listed = await invoker.invoke(
        'billing.transactions',
        {},
        { idempotencyKey: 'edge-jpy-1' },
      );
      expect((listed.findings['payments'] as { amount: string }[])[0]!.amount).toMatch(/¥1,500$/);
    });
  });

  it('explains the App Store route for a store purchase and offers no web refund or cancellation', async () => {
    await inRolledBackTransaction(async (db) => {
      const { userId, invoker } = await seedAccount(db, null);
      // Test fixture: a store purchase as the mobile IAP ledger records one.
      await db.execute(
        `insert into public.mobile_iap_transactions
           (user_id, platform, product_key, product_id, product_kind, plan_tier, units_granted,
            intended_amount_cents, store_transaction_id, purchase_token_hash, status, environment,
            purchased_at)
         values ($1, 'ios', 'premium_monthly', 'test.fixture.premium', 'subscription', 'premium', 0, 2000,
                 $2, $3, 'active', 'production', now())`,
        [userId, `fixture-${randomUUID()}`, randomUUID().replace(/-/g, '')],
      );
      await db.execute(
        `insert into public.subscriptions (user_id, plan_tier, status, apple_original_transaction_id)
         values ($1, 'premium', 'active', $2)`,
        [userId, `fixture-${randomUUID()}`],
      );
      const eligibility = await invoker.invoke(
        'refund.eligibility',
        {},
        { idempotencyKey: 'edge-store-1' },
      );
      expect(eligibility.findings['payments']).toEqual([
        expect.objectContaining({
          ref: null,
          outcome: 'store_billed',
          refund_route: 'https://reportaproblem.apple.com/',
        }),
      ]);
      const subscription = await invoker.invoke(
        'billing.subscription',
        {},
        { idempotencyKey: 'edge-store-2' },
      );
      expect(subscription.findings).toMatchObject({
        subscription_source: 'apple',
        changeable_here: false,
      });
      const cancel = await invoker.invoke(
        'subscription.cancel_at_period_end',
        {},
        { idempotencyKey: 'edge-store-3' },
      );
      expect(cancel).toMatchObject({ status: 'refused' });
      expect(cancel.proposal).toBeUndefined();
      expect(stripe.refunds).toEqual([]);
    });
  });
});
