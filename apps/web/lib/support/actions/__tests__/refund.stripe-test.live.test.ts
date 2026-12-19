import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import Stripe from 'stripe';
import { afterAll, describe, expect, it, vi } from 'vitest';

type StepUpAuthModule = typeof import('@/lib/server/step-up-auth');

/**
 * A refund through the support assistant against Stripe TEST mode and the local
 * database, end to end: a real test-mode charge, the assistant's tools, the
 * confirmation card, the customer's confirm, the refund Stripe makes, and the
 * refund read back from Stripe and from the database. It writes real test-mode
 * objects and local rows and does not roll back.
 *
 * Refuses to run unless AGI_STRIPE_TEST_SECRET_KEY is a test key, the database is on a
 * loopback host, and AGI_TEST_STRIPE_SUPPORT_REFUND=1. The slow cases (a refund
 * Stripe finishes later, one that fails after succeeding) also need
 * AGI_TEST_STRIPE_SUPPORT_REFUND_SLOW=1; they poll Stripe for minutes.
 */

const databaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
// test/setup.ts pins STRIPE_SECRET_KEY to a placeholder, so the real test-mode key comes in under its own name.
const stripeKey = process.env['AGI_STRIPE_TEST_SECRET_KEY'] ?? '';
function loopback(url: string): boolean {
  try {
    return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
  } catch {
    return false;
  }
}
const live =
  process.env['AGI_TEST_STRIPE_SUPPORT_REFUND'] === '1' &&
  stripeKey.startsWith('sk_test_') &&
  loopback(databaseUrl);
const slow = live && process.env['AGI_TEST_STRIPE_SUPPORT_REFUND_SLOW'] === '1';

const scope = vi.hoisted(() => ({ db: null as DatabaseAdapter | null }));
if (live) process.env['STRIPE_SECRET_KEY'] = stripeKey;
type NeonDbModule = typeof import('@/lib/server/neon-db');

vi.mock('server-only', () => ({}));
// The step-up proof has its own tests; here the CEO's decision runs as if the proof were fresh.
vi.mock('@/lib/server/step-up-auth', async (importOriginal) => ({
  ...(await importOriginal<StepUpAuthModule>()),
  requireStepUp: vi.fn(async () => undefined),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => scope.db,
}));

const database = live ? new PostgresDatabaseAdapter({ connectionString: databaseUrl }) : null;
scope.db = database;
afterAll(async () => {
  await database?.dispose();
});

const { createSupportToolInvoker } = await import('@/lib/support/tools');
const { issueSupportActionToken } = await import('../issue');
const { confirmSupportAction } = await import('../service');
const { refreshRefundRequestFromProvider } = await import('@/lib/services/billing-refund-service');
const { postProviderRefundUpdateIn } = await import('../refund');
const { decideRefundReview } = await import('../refund-review');
const { NextRequest } = await import('next/server');

const stripe = live ? new Stripe(stripeKey) : (null as unknown as Stripe);

interface Scenario {
  userId: string;
  customerId: string;
  chargeId: string;
  conversationId: string;
}

/** A local account, a Stripe test customer billed in Germany, one settled test charge and a conversation. */
async function scenario(testToken: string, amount = 1_500, country = 'DE'): Promise<Scenario> {
  const db = database!;
  const userId = `user_supportrefund_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const customer = await stripe.customers.create({
    description: 'support refund test-mode journey',
    metadata: { qa: 'support-refund', user_id: userId },
  });
  const method = await stripe.paymentMethods.create({
    type: 'card',
    card: { token: testToken },
    billing_details: {
      name: 'QA Test',
      address: { country, postal_code: country === 'DE' ? '10115' : '94080' },
    },
  });
  await stripe.paymentMethods.attach(method.id, { customer: customer.id });
  const intent = await stripe.paymentIntents.create({
    amount,
    currency: 'usd',
    customer: customer.id,
    payment_method: method.id,
    confirm: true,
    automatic_payment_methods: { enabled: true, allow_redirects: 'never' },
    metadata: { qa: 'support-refund' },
  });
  expect(intent.status).toBe('succeeded');
  const chargeId = String(intent.latest_charge);
  await db.execute('insert into public.profiles (id, stripe_customer_id) values ($1, $2)', [
    userId,
    customer.id,
  ]);
  const [conversation] = await db.query<{ id: string }>(
    `insert into public.support_handoff_sessions
       (reference_id, owner_user_id, owner_session_key, surface, status)
     values ($1, $2, $2, 'web-app', 'active') returning id`,
    [`SUP-${randomUUID().slice(0, 8)}`, userId],
  );
  return { userId, customerId: customer.id, chargeId, conversationId: conversation!.id };
}

async function assistantFilesRefund(
  s: Scenario,
  reason: 'statutory_withdrawal' | 'not_as_expected' = 'statutory_withdrawal',
) {
  const invoker = await createSupportToolInvoker({
    db: database!,
    conversationId: s.conversationId,
    viewer: { kind: 'customer', userId: s.userId, sessionKey: s.userId },
  });
  const transactions = await invoker.invoke(
    'billing.transactions',
    {},
    { idempotencyKey: 'tx-read-1' },
  );
  const [payment] = transactions.findings['payments'] as { ref: string }[];
  expect(JSON.stringify(transactions.findings)).not.toContain(s.chargeId);

  const eligibility = await invoker.invoke(
    'refund.eligibility',
    { chargeRef: payment!.ref, reason },
    { idempotencyKey: 'elig-read-1' },
  );
  const card = await invoker.invoke(
    'refund.request',
    { chargeRef: payment!.ref, reason },
    { idempotencyKey: 'refund-card-1' },
  );
  expect(card.status).toBe('succeeded');
  expect(card.proposal?.confirmationToken).toBeUndefined();

  const opened = await issueSupportActionToken({
    db: database!,
    userId: s.userId,
    conversationId: s.conversationId,
    proposalId: card.proposal!.proposalId,
  });
  const confirmed = await confirmSupportAction({
    db: database!,
    userId: s.userId,
    proposalId: opened.proposalId,
    confirmationToken: opened.confirmationToken!,
    surface: 'web',
  });
  return { invoker, payment: payment!, eligibility, card, confirmed };
}

async function requestRow(chargeId: string) {
  const [row] = await database!.query<{
    id: string;
    status: string;
    assessment: string;
    refund_amount_cents: string | null;
    stripe_refund_id: string | null;
    requested_via: string;
    support_session_id: string | null;
    support_ticket_id: string | null;
    provider_refund_status: string | null;
  }>(
    `select id, status, assessment, refund_amount_cents, stripe_refund_id, requested_via,
            support_session_id, support_ticket_id, provider_refund_status
       from public.billing_refund_requests where charge_id = $1`,
    [chargeId],
  );
  return row!;
}

async function refundEvents(conversationId: string) {
  return database!.query<{ state: string; body: string }>(
    `select payload->>'state' as state, body from public.support_handoff_messages
      where session_id = $1 and event_type = 'refund_update' order by seq`,
    [conversationId],
  );
}

async function untilProvider(
  requestId: string,
  accept: (status: string | null) => boolean,
  timeoutMs: number,
) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const reconciled = await refreshRefundRequestFromProvider(database!, requestId);
    if (reconciled && accept(reconciled.link.providerRefundStatus)) return reconciled;
    if (Date.now() > deadline)
      throw new Error('Stripe did not reach the expected refund state in time');
    await new Promise((resolve) => setTimeout(resolve, 10_000));
  }
}

// llm-guardrail-allow: needs AGI_TEST_STRIPE_SUPPORT_REFUND=1, an sk_test_ key in AGI_STRIPE_TEST_SECRET_KEY and a loopback AGI_LIVE_DATABASE_URL; it creates Stripe test-mode charges and refunds, so it never runs by default.
describe.skipIf(!live)('a refund through the support assistant, in Stripe test mode', () => {
  it('assesses, offers a card, refunds on confirm, and the refund reads back from Stripe and the database', async () => {
    const s = await scenario('tok_visa');
    const { eligibility, card, confirmed, invoker, payment } = await assistantFilesRefund(s);

    expect(eligibility.findings['payments']).toEqual([
      expect.objectContaining({ outcome: 'automatic', refund_amount: '$15.00', full: true }),
    ]);
    expect(card.proposal).toMatchObject({ reversible: false });
    expect(card.proposal!.facts).toEqual(
      expect.arrayContaining([
        { label: 'Refund', value: '$15.00 (the whole payment) to the card you paid with' },
      ]),
    );
    expect(confirmed.result).toMatchObject({ kind: 'completed' });

    // Read back from Stripe: one refund, tied to the request, succeeded, for the whole charge.
    const row = await requestRow(s.chargeId);
    const refunds = await stripe.refunds.list({ charge: s.chargeId });
    expect(refunds.data).toHaveLength(1);
    expect(refunds.data[0]).toMatchObject({
      status: 'succeeded',
      amount: 1_500,
      metadata: expect.objectContaining({ refund_request_id: row.id }),
    });
    // Read back from the database.
    expect(row).toMatchObject({
      status: 'refunded',
      assessment: 'statutory_withdrawal',
      stripe_refund_id: refunds.data[0]!.id,
      requested_via: 'support_assistant',
      support_session_id: s.conversationId,
      provider_refund_status: 'succeeded',
    });
    expect(Number(row.refund_amount_cents)).toBe(1_500);
    expect((await refundEvents(s.conversationId)).map((event) => event.state)).toEqual([
      'refunded',
    ]);
    const [run] = await database!.query<{ actor_kind: string; status: string }>(
      `select actor_kind, status from public.support_tool_runs
        where session_id = $1 and tool = 'refund.request' and actor_kind = 'customer'`,
      [s.conversationId],
    );
    expect(run).toEqual({ actor_kind: 'customer', status: 'succeeded' });

    // A second request for the same payment files nothing and refunds nothing.
    const again = await invoker.invoke(
      'refund.request',
      { chargeRef: payment.ref, reason: 'statutory_withdrawal' },
      { idempotencyKey: 'refund-card-2' },
    );
    expect(again).toMatchObject({ status: 'refused' });
    expect((await stripe.refunds.list({ charge: s.chargeId })).data).toHaveLength(1);
  }, 120_000);

  it('files a refund the policy does not settle for review, and the CEO approves it from the desk once', async () => {
    const s = await scenario('tok_visa', 2_500, 'US');
    const { eligibility, card, confirmed } = await assistantFilesRefund(s, 'not_as_expected');
    expect(eligibility.findings['payments']).toEqual([
      expect.objectContaining({ outcome: 'review', refund_amount: null }),
    ]);
    expect(card.proposal!.facts).toEqual(
      expect.arrayContaining([{ label: 'Refund', value: 'Decided by our billing team' }]),
    );
    expect(confirmed.result).toMatchObject({ kind: 'completed' });
    const row = await requestRow(s.chargeId);
    expect(row).toMatchObject({
      status: 'pending',
      assessment: 'needs_review',
      requested_via: 'support_assistant',
      stripe_refund_id: null,
    });
    expect(row.support_ticket_id).not.toBeNull();
    const [ticket] = await database!.query<{ escalation_reason: string; category: string }>(
      'select escalation_reason, category from public.support_tickets where id = $1',
      [row.support_ticket_id],
    );
    expect(ticket).toEqual({ escalation_reason: 'refund_review', category: 'refund' });
    expect((await refundEvents(s.conversationId)).map((event) => event.state)).toEqual([
      'in_review',
    ]);
    expect((await stripe.refunds.list({ charge: s.chargeId })).data).toHaveLength(0);

    // The CEO approves it from the desk: Stripe refunds it once, however often it is submitted.
    const ceoId = `user_supportceo_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
    await database!.execute('insert into public.profiles (id) values ($1)', [ceoId]);
    const decide = () =>
      decideRefundReview(database!, {
        ticketId: row.support_ticket_id!,
        requestId: row.id,
        decision: 'approve',
        amountCents: null,
        note: 'Refunded after review.',
        statutoryOverride: null,
        endPlan: false,
        idempotencyKey: 'review-dialog-1',
        auth: { userId: ceoId, staff: { kind: 'platform_admin' } } as never,
        request: new NextRequest(
          'http://localhost:3200/api/support/staff/refund-reviews/x/decision',
          {
            method: 'POST',
          },
        ),
      });
    const decided = await decide();
    expect(decided).toMatchObject({ outcome: 'refunded', replayed: false });
    expect(await decide()).toMatchObject({ outcome: 'refunded', replayed: true });
    const refunds = await stripe.refunds.list({ charge: s.chargeId });
    expect(refunds.data).toHaveLength(1);
    expect(refunds.data[0]).toMatchObject({
      status: 'succeeded',
      amount: 2_500,
      metadata: expect.objectContaining({ refund_request_id: row.id, operator_user_id: ceoId }),
    });
    expect(await requestRow(s.chargeId)).toMatchObject({
      status: 'refunded',
      stripe_refund_id: refunds.data[0]!.id,
      provider_refund_status: 'succeeded',
    });
    expect((await refundEvents(s.conversationId)).map((event) => event.state)).toEqual([
      'in_review',
      'refunded',
    ]);
    const [caseEvent] = await database!.query<{
      actor_user_id: string;
      detail: { decision: string };
    }>(
      `select actor_user_id, detail from public.support_ticket_events
        where ticket_id = $1 and event_type = 'refund_decided'`,
      [row.support_ticket_id],
    );
    expect(caseEvent).toMatchObject({ actor_user_id: ceoId, detail: { decision: 'refunded' } });
  }, 120_000);

  // llm-guardrail-allow: also needs AGI_TEST_STRIPE_SUPPORT_REFUND_SLOW=1: it waits minutes for Stripe test mode to settle or fail a refund after it succeeded.
  it.skipIf(!slow)(
    'tells the customer a refund is processing and records it when Stripe finishes it later',
    async () => {
      const s = await scenario('tok_pendingRefund');
      await assistantFilesRefund(s);
      const pending = await requestRow(s.chargeId);
      expect(pending).toMatchObject({ status: 'pending', provider_refund_status: 'pending' });
      expect((await refundEvents(s.conversationId)).map((event) => event.state)).toEqual([
        'pending',
      ]);

      // The webhook may be late or lost: the read-back reconciles from Stripe itself.
      const reconciled = await untilProvider(
        pending.id,
        (status) => status === 'succeeded',
        600_000,
      );
      await database!.transaction((tx) => postProviderRefundUpdateIn(tx, reconciled));
      const done = await requestRow(s.chargeId);
      expect(done).toMatchObject({ status: 'refunded', provider_refund_status: 'succeeded' });
      expect((await refundEvents(s.conversationId)).map((event) => event.state)).toEqual([
        'pending',
        'refunded',
      ]);
    },
    720_000,
  );

  // llm-guardrail-allow: also needs AGI_TEST_STRIPE_SUPPORT_REFUND_SLOW=1: it waits minutes for Stripe test mode to settle or fail a refund after it succeeded.
  it.skipIf(!slow)(
    'puts a refund that failed after succeeding back in front of a person',
    async () => {
      const s = await scenario('tok_refundFail');
      await assistantFilesRefund(s);
      const first = await requestRow(s.chargeId);
      expect(first.status).toBe('refunded');

      const reconciled = await untilProvider(first.id, (status) => status === 'failed', 900_000);
      // The refund.failed webhook (stripe listen to the dev server) may reopen the request
      // before this read-back does; either way the outcome below is the same.
      expect(['reopened', 'failed_while_pending']).toContain(reconciled?.change);
      await database!.transaction((tx) => postProviderRefundUpdateIn(tx, reconciled!));
      const after = await requestRow(s.chargeId);
      expect(after).toMatchObject({ status: 'pending', provider_refund_status: 'failed' });
      expect(after.support_ticket_id).not.toBeNull();
      expect((await refundEvents(s.conversationId)).map((event) => event.state)).toEqual([
        'refunded',
        'failed',
      ]);
    },
    1_000_000,
  );
});
